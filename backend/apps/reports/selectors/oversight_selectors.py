from django.db.models import (
    BooleanField,
    Count,
    ExpressionWrapper,
    F,
    Max,
    OuterRef,
    Q,
    QuerySet,
    Subquery,
)
from django.db.models.functions import Coalesce

from apps.accounts.models import User
from apps.audit.models import ActivityLog
from apps.departments.models import Department, DepartmentClosure
from apps.requests.models import DELAY_LEVEL_CHOICES, Request, RequestStatusChange
from shared.constants import ACCOUNT_STATUS_CHOICES, ROLE_DEPT_MANAGER, ROLE_EMPLOYEE
from shared.filters import (
    BooleanColumn,
    ChoiceColumn,
    ColumnFilterSet,
    DateColumn,
    IdColumn,
    NumberColumn,
    SortOnlyColumn,
    TextColumn,
)

# The work register: every request the reader supervises, open or closed, with who did what and when.
WORK_COLUMNS = ColumnFilterSet(
    {
        "reference_number": TextColumn("reference_number"),
        "service": TextColumn("service__name"),
        "department": IdColumn("department_id"),
        "citizen": TextColumn("citizen__full_name"),
        "assigned_to": IdColumn("assigned_to_id"),
        "status": ChoiceColumn("status", Request.STATUS_CHOICES),
        "delay_level": ChoiceColumn("delay_level", [str(value) for value, _ in DELAY_LEVEL_CHOICES]),
        "paused": BooleanColumn("paused"),
        "submitted_at": DateColumn("submitted_at"),
        "taken_at": DateColumn("taken_at"),
        "closed_at": DateColumn("closed_at"),
        # The expected date is shown and sorted, never filtered (the user's decision).
        "due_at": SortOnlyColumn("due_at"),
        "last_action": TextColumn("last_action"),
        "last_action_at": DateColumn("last_action_at"),
        "delay_alert_count": NumberColumn("delay_alert_count"),
    },
    default_ordering=["-submitted_at", "-id"],
)

STAFF_COLUMNS = ColumnFilterSet(
    {
        "full_name": TextColumn("full_name"),
        "role": ChoiceColumn("role", [ROLE_EMPLOYEE, ROLE_DEPT_MANAGER]),
        "department": IdColumn("department_id"),
        "status": ChoiceColumn("status", ACCOUNT_STATUS_CHOICES),
        "open_requests": NumberColumn("open_requests"),
        "overdue_requests": NumberColumn("overdue_requests"),
        "paused_requests": NumberColumn("paused_requests"),
        "completed": NumberColumn("completed"),
        "rejected": NumberColumn("rejected"),
        "actions": NumberColumn("actions"),
        "last_activity_at": DateColumn("last_activity_at"),
    },
    default_ordering=["-overdue_requests", "-open_requests", "full_name"],
)


def _scoped_requests(department_id=None) -> QuerySet[Request]:
    queryset = Request.objects.exclude(status=Request.STATUS_DRAFT)
    return queryset.filter(department_id=department_id) if department_id else queryset


def work_register(*, department_id=None, now) -> QuerySet[Request]:
    """Each request with: when it was taken, the last recorded action on it and by whom, and whether its
    clock is paused. Read from the status history and the activity log, never stored twice."""
    taken = (
        RequestStatusChange.objects.filter(request=OuterRef("pk"), to_status=Request.STATUS_IN_PROGRESS)
        .order_by("created_at", "id")
        .values("created_at")[:1]
    )
    last_log = ActivityLog.objects.filter(entity_type="request", entity_id=OuterRef("pk"))
    last_log = last_log.order_by("-created_at", "-id")
    return (
        _scoped_requests(department_id)
        .select_related("service", "department", "citizen", "assigned_to")
        .annotate(
            taken_at=Subquery(taken),
            last_action=Subquery(last_log.values("action")[:1]),
            last_action_at=Subquery(last_log.values("created_at")[:1]),
            last_actor_name=Subquery(last_log.values("user__full_name")[:1]),
            paused=ExpressionWrapper(Q(sla_paused_at__isnull=False), output_field=BooleanField()),
        )
    )


def staff_workload(*, department_id=None, period, now) -> QuerySet[User]:
    """Every employee and manager in scope with what they hold now and what they finished in the period."""
    open_filter = Q(assigned_requests__status__in=Request.OPEN_STATUSES)
    queryset = User.objects.filter(role__in=[ROLE_EMPLOYEE, ROLE_DEPT_MANAGER])
    if department_id:
        queryset = queryset.filter(department_id=department_id)
    closed_in_period = Q(assigned_requests__closed_at__gte=period.start, assigned_requests__closed_at__lt=period.end)
    last_activity = ActivityLog.objects.filter(user=OuterRef("pk")).order_by("-created_at").values("created_at")[:1]
    actions = (
        ActivityLog.objects.filter(user=OuterRef("pk"), created_at__gte=period.start, created_at__lt=period.end)
        .order_by()
        .values("user")
        .annotate(total=Count("id"))
        .values("total")
    )
    return queryset.select_related("department").annotate(
        open_requests=Count("assigned_requests", filter=open_filter, distinct=True),
        overdue_requests=Count(
            "assigned_requests",
            filter=open_filter & Q(assigned_requests__sla_paused_at__isnull=True, assigned_requests__due_at__lt=now),
            distinct=True,
        ),
        paused_requests=Count(
            "assigned_requests",
            filter=open_filter & Q(assigned_requests__sla_paused_at__isnull=False),
            distinct=True,
        ),
        completed=Count(
            "assigned_requests",
            filter=closed_in_period & Q(assigned_requests__status=Request.STATUS_COMPLETED),
            distinct=True,
        ),
        rejected=Count(
            "assigned_requests",
            filter=closed_in_period & Q(assigned_requests__status=Request.STATUS_REJECTED),
            distinct=True,
        ),
        actions=Coalesce(Subquery(actions), 0),
        last_activity_at=Subquery(last_activity),
    )


def oversight_counts(*, department_id=None, now) -> dict:
    """The supervision summary: where the open work stands right now."""
    open_requests = _scoped_requests(department_id).filter(status__in=Request.OPEN_STATUSES)
    return open_requests.aggregate(
        open=Count("id"),
        unassigned=Count("id", filter=Q(assigned_to__isnull=True)),
        waiting_for_payment=Count("id", filter=Q(due_at__isnull=True)),
        paused=Count("id", filter=Q(sla_paused_at__isnull=False)),
        due_soon=Count("id", filter=Q(delay_level=1)),
        overdue=Count("id", filter=Q(sla_paused_at__isnull=True, due_at__lt=now)),
        escalated=Count("id", filter=Q(delay_level=3)),
        latest_due=Max(F("due_at")),
    )


def closures_in_progress(department_id=None) -> QuerySet[DepartmentClosure]:
    queryset = DepartmentClosure.objects.filter(status=DepartmentClosure.STATUS_SCHEDULED).select_related("department")
    return queryset.filter(department_id=department_id) if department_id else queryset


def departments_in_scope(department_id=None) -> QuerySet[Department]:
    queryset = Department.objects.exclude(status=Department.STATUS_ARCHIVED)
    return queryset.filter(id=department_id) if department_id else queryset


def delay_alerts_since(since, department_id=None) -> int:
    queryset = ActivityLog.objects.filter(action=ActivityLog.ACTION_REQUEST_DELAY_ALERTED, created_at__gte=since)
    return (queryset.filter(department_id=department_id) if department_id else queryset).count()

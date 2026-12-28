"""Read-only indicator queries (FR-KPI-01 – FR-KPI-07).

Every function reads the live tables within a ReportScope: nothing is stored or estimated, and
an average with no data is None ("No data for this period"), never zero.
"""

from collections import defaultdict

from django.conf import settings
from django.db.models import Avg, Count, Max, OuterRef, Q, Subquery, Sum
from django.db.models.functions import TruncDate
from django.utils import timezone

from apps.accounts.models import User
from apps.audit.selectors import staff_of_department
from apps.departments.models import Department
from apps.feedback.models import Complaint, Rating
from apps.payments.models import Payment
from apps.requests.models import Request, RequestStatusChange
from apps.requests.selectors import submitted_requests
from shared.constants import ROLE_EMPLOYEE

SUBMITTED_STATUSES = [s for s, _ in Request.STATUS_CHOICES if s != Request.STATUS_DRAFT]
CLOSED_DECISIONS = [Request.STATUS_COMPLETED, Request.STATUS_REJECTED]


def _avg(values, digits=1):
    values = [v for v in values if v is not None]
    return round(sum(values) / len(values), digits) if values else None


def _round(value, digits=2):
    return round(float(value), digits) if value is not None else None


def _scoped_requests(scope, queryset=None):
    queryset = submitted_requests() if queryset is None else queryset
    if scope.department_id:
        queryset = queryset.filter(department_id=scope.department_id)
    if scope.service_id:
        queryset = queryset.filter(service_id=scope.service_id)
    if scope.employee_id:
        queryset = queryset.filter(assigned_to_id=scope.employee_id)
    return queryset


def _in_period(queryset, field, period):
    return queryset.filter(**{f"{field}__gte": period.start, f"{field}__lt": period.end})


# ---------------------------------------------------------------------- FR-KPI-01
def requests_submitted_in(scope):
    return (
        _in_period(_scoped_requests(scope), "submitted_at", scope.period)
        .select_related("service", "department", "assigned_to")
        .order_by("submitted_at", "id")
    )


def request_counts(scope) -> dict:
    """The requests submitted in the period, by status and by service."""
    queryset = _in_period(_scoped_requests(scope), "submitted_at", scope.period)
    queryset = queryset.order_by()
    counts = dict(queryset.values_list("status").annotate(n=Count("id")))
    by_service = (
        queryset.values("service_id", "service__name", "service__name_en")
        .annotate(
            total=Count("id"),
            completed=Count("id", filter=Q(status=Request.STATUS_COMPLETED)),
            rejected=Count("id", filter=Q(status=Request.STATUS_REJECTED)),
            open=Count("id", filter=Q(status__in=Request.OPEN_STATUSES)),
        )
        .order_by("-total", "service__name")
    )
    return {
        "total": sum(counts.values()),
        "by_status": [{"status": status, "count": counts.get(status, 0)} for status in SUBMITTED_STATUSES],
        "by_service": [
            {
                "service_id": row["service_id"],
                "service_name": row["service__name"],
                "service_name_en": row["service__name_en"],
                "total": row["total"],
                "completed": row["completed"],
                "rejected": row["rejected"],
                "open": row["open"],
            }
            for row in by_service
        ],
    }


# ---------------------------------------------------------------------- FR-KPI-02
def completed_with_times(scope) -> list[dict]:
    """The requests completed in the period, with the moment they were taken (their first
    IN_PROGRESS step) and the hours from then to completion."""
    taken = (
        RequestStatusChange.objects.filter(request=OuterRef("pk"), to_status=Request.STATUS_IN_PROGRESS)
        .order_by("created_at", "id")
        .values("created_at")[:1]
    )
    queryset = (
        _in_period(_scoped_requests(scope).filter(status=Request.STATUS_COMPLETED), "closed_at", scope.period)
        .annotate(started_at=Subquery(taken))
        .select_related("service", "department", "assigned_to")
        .order_by("closed_at", "id")
    )
    rows = []
    for request in queryset:
        hours = None
        if request.started_at and request.closed_at and request.closed_at >= request.started_at:
            hours = round((request.closed_at - request.started_at).total_seconds() / 3600, 1)
        rows.append(
            {
                "request_id": request.id,
                "reference_number": request.reference_number,
                "service_id": request.service_id,
                "service_name": request.service.name,
                "service_name_en": request.service.name_en,
                "department_id": request.department_id,
                "department_name": request.department.name,
                "department_name_en": request.department.name_en,
                "employee_id": request.assigned_to_id,
                "employee_name": request.assigned_to.full_name if request.assigned_to_id else None,
                "started_at": request.started_at,
                "closed_at": request.closed_at,
                "hours": hours,
            }
        )
    return rows


def processing_time(scope, rows=None) -> dict:
    """The average completion time, overall, per service and per employee."""
    rows = completed_with_times(scope) if rows is None else rows
    timed = [row for row in rows if row["hours"] is not None]

    def group(key, name):
        groups = defaultdict(list)
        names, english = {}, {}
        for row in timed:
            groups[row[key]].append(row["hours"])
            names[row[key]] = row[name]
            english[row[key]] = row.get(f"{name}_en")
        result = [
            {key: k, name: names[k], f"{name}_en": english[k] or "", "count": len(v), "avg_hours": _avg(v)}
            for k, v in groups.items()
            if k is not None
        ]
        return sorted(result, key=lambda r: (-r["count"], str(r[name])))

    return {
        "count": len(timed),
        "avg_hours": _avg([row["hours"] for row in timed]),
        "by_service": group("service_id", "service_name"),
        "by_employee": group("employee_id", "employee_name"),
    }


# ---------------------------------------------------------------------- FR-KPI-03
def productivity(scope, processing=None) -> list[dict]:
    """The requests each employee closed (completed or rejected) in the period, the open ones
    they hold now, and their average completion time."""
    processing = processing_time(scope) if processing is None else processing
    closed = (
        _in_period(_scoped_requests(scope).filter(status__in=CLOSED_DECISIONS), "closed_at", scope.period)
        .exclude(assigned_to__isnull=True)
        .order_by()
        .values("assigned_to_id")
        .annotate(
            completed=Count("id", filter=Q(status=Request.STATUS_COMPLETED)),
            rejected=Count("id", filter=Q(status=Request.STATUS_REJECTED)),
        )
    )
    closed = {row["assigned_to_id"]: row for row in closed}
    holding = dict(
        _scoped_requests(scope, Request.objects.filter(status__in=Request.OPEN_STATUSES))
        .exclude(assigned_to__isnull=True)
        .order_by()
        .values_list("assigned_to_id")
        .annotate(n=Count("id"))
    )
    hours = {row["employee_id"]: row["avg_hours"] for row in processing["by_employee"]}

    if scope.department_id:
        people = staff_of_department(scope.department_id).filter(role=ROLE_EMPLOYEE)
    else:
        people = User.objects.filter(role=ROLE_EMPLOYEE)
    ids = set(people.values_list("id", flat=True)) | set(closed) | set(holding)
    if scope.employee_id:
        ids &= {scope.employee_id}
    rows = []
    for user in User.objects.filter(id__in=ids).select_related("department"):
        done = closed.get(user.id, {})
        completed, rejected = done.get("completed", 0), done.get("rejected", 0)
        rows.append(
            {
                "employee_id": user.id,
                "employee_name": user.full_name,
                "department_name": user.department.name if user.department_id else None,
                "department_name_en": user.department.name_en if user.department_id else None,
                "completed": completed,
                "rejected": rejected,
                "processed": completed + rejected,
                "open_now": holding.get(user.id, 0),
                "avg_hours": hours.get(user.id),
            }
        )
    return sorted(rows, key=lambda r: (-r["processed"], r["employee_name"]))


# ---------------------------------------------------------------------- FR-KPI-04
def stalled_requests(scope) -> list[dict]:
    """The open requests past their due date or in one status longer than the limit, the
    longest delay first. The period does not apply: it is the situation now."""
    now = timezone.now()
    limit = settings.STALLED_REQUEST_DAYS
    queryset = (
        _scoped_requests(scope, Request.objects.filter(status__in=Request.OPEN_STATUSES))
        .annotate(last_change=Max("status_changes__created_at"))
        .select_related("service", "department", "assigned_to")
    )
    rows = []
    for request in queryset:
        since = request.last_change or request.submitted_at or request.created_at
        days_in_status = (now - since).days
        days_overdue = (now - request.due_at).days if request.due_at and request.due_at < now else 0
        overdue = request.due_at is not None and request.due_at < now
        if not overdue and days_in_status <= limit:
            continue
        rows.append(
            {
                "request_id": request.id,
                "reference_number": request.reference_number,
                "service_name": request.service.name,
                "service_name_en": request.service.name_en,
                "department_id": request.department_id,
                "department_name": request.department.name,
                "department_name_en": request.department.name_en,
                "status": request.status,
                "status_since": since,
                "days_in_status": days_in_status,
                "due_at": request.due_at,
                "days_overdue": days_overdue,
                "is_overdue": overdue,
                "employee_id": request.assigned_to_id,
                "employee_name": request.assigned_to.full_name if request.assigned_to_id else None,
            }
        )
    return sorted(rows, key=lambda r: (-max(r["days_overdue"], r["days_in_status"]), r["reference_number"]))


# ---------------------------------------------------------------------- FR-KPI-05
def ratings_in_scope(scope):
    queryset = _in_period(Rating.objects.all(), "created_at", scope.period).select_related(
        "request", "service", "employee", "request__department"
    )
    if scope.department_id:
        queryset = queryset.filter(request__department_id=scope.department_id)
    if scope.service_id:
        queryset = queryset.filter(service_id=scope.service_id)
    if scope.employee_id:
        queryset = queryset.filter(employee_id=scope.employee_id)
    return queryset.order_by("-created_at", "-id")


def complaints_in_scope(scope):
    """A manager never counts the complaints against the department's manager (FR-CMP-03)."""
    queryset = _in_period(Complaint.objects.all(), "created_at", scope.period)
    if scope.department_id:
        queryset = queryset.filter(department_id=scope.department_id)
    if scope.service_id:
        queryset = queryset.filter(request__service_id=scope.service_id)
    if scope.employee_id:
        queryset = queryset.filter(subject_user_id=scope.employee_id)
    if not scope.is_admin:
        queryset = queryset.exclude(subject_type=Complaint.SUBJECT_DEPT_MANAGER).exclude(subject_user=scope.actor)
    return queryset


def satisfaction(scope) -> dict:
    """The average ratings and the number of complaints, per service and per employee."""
    # order_by() clears the ordering, which would otherwise join the GROUP BY of the averages.
    ratings = ratings_in_scope(scope).order_by()
    complaints = complaints_in_scope(scope).order_by()
    overall = ratings.aggregate(count=Count("id"), service=Avg("service_score"), employee=Avg("employee_score"))

    services = {}
    rating_rows = ratings.values("service_id", "service__name", "service__name_en").annotate(
        n=Count("id"), avg=Avg("service_score")
    )
    for row in rating_rows:
        services[row["service_id"]] = {
            "service_id": row["service_id"],
            "service_name": row["service__name"],
            "service_name_en": row["service__name_en"],
            "ratings": row["n"],
            "avg_service_score": _round(row["avg"]),
            "complaints": 0,
        }
    complaint_rows = complaints.values(
        "request__service_id", "request__service__name", "request__service__name_en"
    ).annotate(n=Count("id"))
    for row in complaint_rows:
        entry = services.setdefault(
            row["request__service_id"],
            {
                "service_id": row["request__service_id"],
                "service_name": row["request__service__name"],
                "service_name_en": row["request__service__name_en"],
                "ratings": 0,
                "avg_service_score": None,
                "complaints": 0,
            },
        )
        entry["complaints"] = row["n"]

    employees = {}
    for row in ratings.values("employee_id", "employee__full_name").annotate(n=Count("id"), avg=Avg("employee_score")):
        employees[row["employee_id"]] = {
            "employee_id": row["employee_id"],
            "employee_name": row["employee__full_name"],
            "ratings": row["n"],
            "avg_employee_score": _round(row["avg"]),
            "complaints": 0,
        }
    against_employees = complaints.filter(subject_type=Complaint.SUBJECT_EMPLOYEE, subject_user__isnull=False)
    for row in against_employees.values("subject_user_id", "subject_user__full_name").annotate(n=Count("id")):
        entry = employees.setdefault(
            row["subject_user_id"],
            {
                "employee_id": row["subject_user_id"],
                "employee_name": row["subject_user__full_name"],
                "ratings": 0,
                "avg_employee_score": None,
                "complaints": 0,
            },
        )
        entry["complaints"] = row["n"]

    result = {
        "ratings": overall["count"],
        "avg_service_score": _round(overall["service"]),
        "avg_employee_score": _round(overall["employee"]),
        "complaints": complaints.count(),
        "open_complaints": complaints.filter(status__in=Complaint.ACTIVE_STATUSES).count(),
        "complaints_against_managers": complaints.filter(subject_type=Complaint.SUBJECT_DEPT_MANAGER).count()
        if scope.is_admin
        else None,
        "by_service": sorted(services.values(), key=lambda r: (-r["ratings"] - r["complaints"], r["service_name"])),
        "by_employee": sorted(employees.values(), key=lambda r: (-r["ratings"] - r["complaints"], r["employee_name"])),
    }
    return result


# ---------------------------------------------------------------------- FR-KPI-07
def payments_in_scope(scope):
    """Paid (and possibly refunded later) payments whose payment fell in the period."""
    queryset = _in_period(
        Payment.objects.filter(status__in=[Payment.STATUS_SUCCEEDED, Payment.STATUS_REFUNDED]), "paid_at", scope.period
    ).select_related("request", "request__service", "department")
    if scope.department_id:
        queryset = queryset.filter(department_id=scope.department_id)
    if scope.service_id:
        queryset = queryset.filter(request__service_id=scope.service_id)
    return queryset.order_by("paid_at", "id")


def revenue(scope) -> dict:
    """The total paid, the refunded amount and the net, in Syrian pounds (test amounts)."""
    payments = payments_in_scope(scope)
    refunded_q = Q(status=Payment.STATUS_REFUNDED)

    def sums(queryset):
        totals = queryset.aggregate(gross=Sum("amount"), refunded=Sum("amount", filter=refunded_q), n=Count("id"))
        gross, refunded = totals["gross"] or 0, totals["refunded"] or 0
        return {"payments": totals["n"], "gross": gross, "refunded": refunded, "net": gross - refunded}

    def grouped(*fields):
        rows = (
            payments.order_by()
            .values(*fields)
            .annotate(gross=Sum("amount"), refunded=Sum("amount", filter=refunded_q), n=Count("id"))
        )
        for row in rows:
            gross, refunded = row.pop("gross") or 0, row.pop("refunded") or 0
            row.update(payments=row.pop("n"), gross=gross, refunded=refunded, net=gross - refunded)
            yield row

    by_service = [
        {
            "service_id": r["request__service_id"],
            "service_name": r["request__service__name"],
            "service_name_en": r["request__service__name_en"],
            **_money(r),
        }
        for r in grouped("request__service_id", "request__service__name", "request__service__name_en")
    ]
    by_department = [
        {
            "department_id": r["department_id"],
            "department_name": r["department__name"],
            "department_name_en": r["department__name_en"],
            **_money(r),
        }
        for r in grouped("department_id", "department__name", "department__name_en")
    ]
    by_day = [{"day": r["day"], **_money(r)} for r in grouped_by_day(payments, refunded_q)]
    return {
        **sums(payments),
        "currency": "SYP",
        "is_test_mode": True,
        "by_service": sorted(by_service, key=lambda r: -r["net"]),
        "by_department": sorted(by_department, key=lambda r: -r["net"]),
        "by_day": by_day,
    }


def grouped_by_day(payments, refunded_q):
    rows = (
        payments.order_by()
        .annotate(day=TruncDate("paid_at"))
        .values("day")
        .annotate(gross=Sum("amount"), refunded=Sum("amount", filter=refunded_q), n=Count("id"))
        .order_by("day")
    )
    for row in rows:
        gross, refunded = row["gross"] or 0, row["refunded"] or 0
        yield {"day": row["day"], "payments": row["n"], "gross": gross, "refunded": refunded, "net": gross - refunded}


def _money(row):
    return {key: row[key] for key in ("payments", "gross", "refunded", "net")}


# ---------------------------------------------------------------------- FR-KPI-06
def departments_to_compare():
    return Department.objects.exclude(status=Department.STATUS_ARCHIVED).order_by("name")

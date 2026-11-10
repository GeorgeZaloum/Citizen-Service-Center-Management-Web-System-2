from django.db.models import Q, QuerySet

from apps.accounts.models import User
from apps.audit.models import ActivityLog
from shared.constants import ROLE_DEPT_MANAGER, ROLE_EMPLOYEE, ROLE_SYSTEM_ADMIN, STAFF_ROLES

# Every action type the system records, for the filter of the log screens (UC-66, UC-67).
ACTION_TYPES = sorted(value for name, value in vars(ActivityLog).items() if name.startswith("ACTION_"))


def staff_of_department(department_id: int) -> QuerySet[User]:
    """The employees and managers whose work belongs to a department: those in it now, and those
    transferred out whose recorded work stays with it (UC-66 step 4)."""
    worked_here = ActivityLog.objects.filter(department_id=department_id, user__isnull=False).values("user_id")
    return (
        User.objects.filter(role__in=STAFF_ROLES)
        .filter(Q(department_id=department_id) | Q(id__in=worked_here))
        .order_by("full_name", "id")
    )


def logs_visible_to(actor) -> QuerySet[ActivityLog]:
    """FR-LOG-03, FR-LOG-04.

    Department Manager: the operations recorded for the manager's department by its staff,
    without the handling of complaints against the department's manager (FR-CMP-03).
    System Administrator: everything. Nobody else.
    """
    queryset = ActivityLog.objects.select_related("user")
    if actor.role == ROLE_SYSTEM_ADMIN:
        return queryset
    if actor.role != ROLE_DEPT_MANAGER or not actor.department_id:
        return queryset.none()
    from apps.feedback.models import Complaint

    hidden = Complaint.objects.filter(
        Q(subject_type=Complaint.SUBJECT_DEPT_MANAGER) | Q(subject_user=actor), department_id=actor.department_id
    ).values("id")
    return queryset.filter(
        department_id=actor.department_id, user__role__in=[ROLE_EMPLOYEE, ROLE_DEPT_MANAGER]
    ).exclude(entity_type="complaint", entity_id__in=hidden)


def filter_logs(queryset, *, user=None, department=None, action=None, period=None) -> QuerySet[ActivityLog]:
    """Newest first (UC-66, UC-67)."""
    if user:
        queryset = queryset.filter(user_id=user)
    if department:
        queryset = queryset.filter(department_id=department)
    if action:
        queryset = queryset.filter(action=action)
    if period is not None:
        queryset = queryset.filter(created_at__gte=period.start, created_at__lt=period.end)
    return queryset.order_by("-created_at", "-id")

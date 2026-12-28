from django.db.models import Count, Q, QuerySet
from django.utils import timezone

from apps.accounts.models import User
from apps.departments.models import Department, DepartmentClosure, DepartmentNotice
from shared.constants import ACCOUNT_ACTIVE, ROLE_CITIZEN, ROLE_DEPT_MANAGER, ROLE_EMPLOYEE, ROLE_SYSTEM_ADMIN


def scheduled_closures() -> QuerySet[DepartmentClosure]:
    return DepartmentClosure.objects.filter(status=DepartmentClosure.STATUS_SCHEDULED).select_related(
        "department", "staff_destination", "scheduled_by"
    )


def scheduled_closure(department_id: int):
    return scheduled_closures().filter(department_id=department_id).first()


def closure_history(department_id: int) -> QuerySet[DepartmentClosure]:
    return DepartmentClosure.objects.filter(department_id=department_id).select_related(
        "staff_destination", "scheduled_by", "finished_by"
    )


def closure_deadlines() -> dict[int, object]:
    """{department id: deadline} of every closure in progress: the cap of its requests' due dates."""
    return dict(scheduled_closures().values_list("department_id", "deadline"))


def department_staff(department_id: int) -> QuerySet[User]:
    """The active managers and employees of a department."""
    return User.objects.filter(
        department_id=department_id, status=ACCOUNT_ACTIVE, role__in=[ROLE_DEPT_MANAGER, ROLE_EMPLOYEE]
    ).order_by("role", "full_name")


def system_admins() -> QuerySet[User]:
    return User.objects.filter(role=ROLE_SYSTEM_ADMIN, status=ACCOUNT_ACTIVE).order_by("id")


def open_requests_of_department(department_id: int):
    from apps.requests.models import Request

    return (
        Request.objects.filter(department_id=department_id, status__in=Request.OPEN_STATUSES)
        .select_related("citizen", "service", "assigned_to")
        .order_by("due_at", "id")
    )


def open_requests_by_employee(department_id: int) -> list[dict]:
    """The open requests of a department counted by the employee holding them, the busiest first."""
    rows = (
        open_requests_of_department(department_id)
        .values("assigned_to_id", "assigned_to__full_name")
        .annotate(open_requests=Count("id"))
        .order_by("-open_requests")
    )
    return [
        {
            "employee_id": row["assigned_to_id"],
            "employee_name": row["assigned_to__full_name"],
            "open_requests": row["open_requests"],
        }
        for row in rows
    ]


def drafts_of_department(department_id: int):
    from apps.requests.models import Request

    return Request.objects.filter(department_id=department_id, status=Request.STATUS_DRAFT).select_related(
        "citizen", "service"
    )


def citizens_with_drafts(department_id: int) -> QuerySet[User]:
    return User.objects.filter(
        role=ROLE_CITIZEN, requests__department_id=department_id, requests__status="DRAFT"
    ).distinct()


# ---------------------------------------------------------------------- notices
def visible_notice_condition(prefix="", today=None) -> Q:
    """A notice is public while its department is not active, until `show_until` if set."""
    today = today or timezone.localdate()
    return (
        ~Q(**{f"{prefix}status": Department.STATUS_ACTIVE})
        & Q(**{f"{prefix}notice__isnull": False})
        & (Q(**{f"{prefix}notice__show_until__isnull": True}) | Q(**{f"{prefix}notice__show_until__gte": today}))
    )


def notice_of(department_id: int):
    return DepartmentNotice.objects.filter(department_id=department_id).select_related("redirect_department").first()


def visible_notice(department):
    """The public notice of `department`, or None."""
    if department is None or department.status == Department.STATUS_ACTIVE:
        return None
    notice = notice_of(department.id)
    if notice is None or (notice.show_until and notice.show_until < timezone.localdate()):
        return None
    return notice

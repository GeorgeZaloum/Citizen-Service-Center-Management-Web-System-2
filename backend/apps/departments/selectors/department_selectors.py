from django.db.models import Count, Prefetch, Q, QuerySet

from apps.accounts.models import User
from apps.departments.models import Department
from shared.constants import ACCOUNT_ACTIVE, ROLE_DEPT_MANAGER, ROLE_EMPLOYEE
from shared.filters import ChoiceColumn, ColumnFilterSet, DateColumn, NumberColumn, TextColumn


def _with_members(queryset) -> QuerySet[Department]:
    """Adds `employee_count` and `active_managers` to each department."""
    return queryset.annotate(
        employee_count=Count("members", filter=Q(members__role=ROLE_EMPLOYEE, members__status=ACCOUNT_ACTIVE))
    ).prefetch_related(
        Prefetch(
            "members",
            queryset=User.objects.filter(role=ROLE_DEPT_MANAGER, status=ACCOUNT_ACTIVE).order_by("full_name"),
            to_attr="active_managers",
        )
    )


DEPARTMENT_COLUMNS = ColumnFilterSet(
    {
        "name": TextColumn("name"),
        "authority": TextColumn("authority"),
        "status": ChoiceColumn("status", Department.STATUS_CHOICES),
        "employee_count": NumberColumn("employee_count"),
        "featured_order": NumberColumn("featured_order"),
        "created_at": DateColumn("created_at"),
    },
    default_ordering=["name"],
)


def departments_queryset(*, status=None, search=None, include_archived=False) -> QuerySet[Department]:
    """UC-14 list: archived departments are hidden unless asked for explicitly (UC-12)."""
    queryset = _with_members(Department.objects.all())
    if status:
        queryset = queryset.filter(status=status)
    elif not include_archived:
        queryset = queryset.exclude(status=Department.STATUS_ARCHIVED)
    if search:
        queryset = queryset.filter(name__icontains=search)
    return queryset.order_by("name")


def get_department(department_id: int):
    return _with_members(Department.objects.filter(id=department_id)).first()


def featured_departments() -> QuerySet[Department]:
    """The departments on the landing page, in their display order."""
    return Department.objects.filter(featured_order__isnull=False).order_by("featured_order")


def departments_by_ids(department_ids) -> dict[int, Department]:
    return {department.id: department for department in Department.objects.filter(id__in=list(department_ids))}


def department_employees(department_id: int) -> QuerySet[User]:
    return User.objects.filter(department_id=department_id, role=ROLE_EMPLOYEE).order_by("full_name")


def active_department_accounts(department_id: int) -> QuerySet[User]:
    return User.objects.filter(department_id=department_id, status=ACCOUNT_ACTIVE).order_by("full_name")


def get_active_manager(department_id: int, user_id: int):
    return User.objects.filter(
        id=user_id, department_id=department_id, role=ROLE_DEPT_MANAGER, status=ACCOUNT_ACTIVE
    ).first()


def count_services(department_id: int) -> int:
    from apps.services.selectors import count_department_services

    return count_department_services(department_id)


def count_requests(department_id: int) -> int:
    from apps.requests.selectors import count_department_requests

    return count_department_requests(department_id)


def count_open_requests(department_id: int) -> int:
    from apps.requests.selectors import count_open_department_requests

    return count_open_department_requests(department_id)

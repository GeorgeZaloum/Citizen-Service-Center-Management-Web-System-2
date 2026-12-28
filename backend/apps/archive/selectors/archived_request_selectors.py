from django.db.models import Q, QuerySet

from apps.archive.models import ArchivedRequest
from shared.constants import ROLE_DEPT_MANAGER, ROLE_EMPLOYEE, ROLE_SYSTEM_ADMIN
from shared.filters import ColumnFilterSet, DateColumn, TextColumn

# The final status, the closing dates and the department keep their own parameters (FR-ARC-02).
ARCHIVE_COLUMNS = ColumnFilterSet(
    {
        "reference_number": TextColumn("reference_number"),
        "citizen_name": TextColumn("citizen_name"),
        "citizen_national_id": TextColumn("citizen_national_id"),
        "service_name": TextColumn("service_name"),
        "submitted_at": DateColumn("submitted_at"),
        "closed_at": DateColumn("closed_at"),
        "archived_at": DateColumn("archived_at"),
    }
)


def archive_visible_to(actor) -> QuerySet[ArchivedRequest]:
    """FR-ARC-02 within the user's scope: the employee and the Department Manager search their
    own department, the System Administrator every department (FR-USR-08)."""
    queryset = ArchivedRequest.objects.select_related("department", "request__service")
    if actor.role == ROLE_SYSTEM_ADMIN:
        return queryset
    if actor.role in (ROLE_EMPLOYEE, ROLE_DEPT_MANAGER) and actor.department_id:
        return queryset.filter(department_id=actor.department_id)
    return queryset.none()


def filter_archive(
    queryset, *, search=None, status=None, closed_from=None, closed_to=None, department_id=None
) -> QuerySet[ArchivedRequest]:
    """By reference number, citizen name or national ID, service name, closing date, final status."""
    if search:
        queryset = queryset.filter(
            Q(reference_number__icontains=search)
            | Q(citizen_name__icontains=search)
            | Q(citizen_national_id=search)
            | Q(service_name__icontains=search)
        )
    if status:
        queryset = queryset.filter(final_status=status)
    if closed_from:
        queryset = queryset.filter(closed_at__date__gte=closed_from)
    if closed_to:
        queryset = queryset.filter(closed_at__date__lte=closed_to)
    if department_id:
        queryset = queryset.filter(department_id=department_id)
    return queryset.order_by("-closed_at", "-id")


def get_visible_entry(actor, entry_id: int):
    return archive_visible_to(actor).filter(id=entry_id).first()

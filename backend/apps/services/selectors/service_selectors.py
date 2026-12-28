from django.db.models import Count, Prefetch, Q, QuerySet

from apps.departments.models import Department, DepartmentNotice
from apps.departments.selectors import visible_notice_condition
from apps.requests.models import Request
from apps.services.models import RequiredAttachment, Service, ServiceField, ServiceStamp
from shared.constants import ROLE_DEPT_MANAGER, ROLE_SYSTEM_ADMIN
from shared.filters import ChoiceColumn, ColumnFilterSet, DateColumn, NumberColumn, TextColumn

GUIDE = DepartmentNotice.MODE_GUIDE

SERVICE_COLUMNS = ColumnFilterSet(
    {
        "name": TextColumn("name"),
        "description": TextColumn("description"),
        "department_name": TextColumn("department__name"),
        "status": ChoiceColumn("status", Service.STATUS_CHOICES),
        "completion_days": NumberColumn("completion_days"),
        "fee": NumberColumn("fee"),
        "stamp_value": NumberColumn("stamp_value"),
        "current_version": NumberColumn("current_version"),
        "created_at": DateColumn("created_at"),
        "updated_at": DateColumn("updated_at"),
    }
)


def _with_definition(queryset) -> QuerySet[Service]:
    return queryset.select_related("department").prefetch_related(
        Prefetch("fields", queryset=ServiceField.objects.order_by("order", "id")),
        Prefetch("required_attachments", queryset=RequiredAttachment.objects.order_by("order", "id")),
        Prefetch("stamps", queryset=ServiceStamp.objects.select_related("stamp_type")),
    )


def services_visible_to(actor) -> QuerySet[Service]:
    """The services a manager may see (FR-USR-08): the System Administrator sees every
    department (UC-26), a Department Manager only their own; everyone else nothing."""
    queryset = Service.objects.select_related("department").annotate(
        request_count=Count("requests", filter=~Q(requests__status=Request.STATUS_DRAFT), distinct=True),
        open_request_count=Count("requests", filter=Q(requests__status__in=Request.OPEN_STATUSES), distinct=True),
    )
    if actor.role == ROLE_SYSTEM_ADMIN:
        return queryset
    if actor.role == ROLE_DEPT_MANAGER and actor.department_id:
        return queryset.filter(department_id=actor.department_id)
    return queryset.none()


def get_visible_service(actor, service_id: int):
    return _with_definition(services_visible_to(actor).filter(id=service_id)).first()


def filter_services(queryset, *, search=None, status=None, department_id=None) -> QuerySet[Service]:
    if search:
        queryset = queryset.filter(
            Q(name__icontains=search)
            | Q(name_en__icontains=search)
            | Q(description__icontains=search)
            | Q(description_en__icontains=search)
            | Q(department__name__icontains=search)
            | Q(department__name_en__icontains=search)
        )
    if status:
        queryset = queryset.filter(status=status)
    if department_id:
        queryset = queryset.filter(department_id=department_id)
    return queryset.order_by("department__name", "name")


# ---------------------------------------------------------------------- public catalog
def catalog_services(*, search=None, department_id=None, include_guides=False) -> QuerySet[Service]:
    """UC-27: only active services of active departments, never drafts or suspended ones.

    With `include_guides`, also the services of a department that is not active but whose notice keeps
    them visible as a guide (the professor's note 5): a citizen who looks for a familiar procedure finds
    it, cannot apply, and reads where to go instead.
    """
    available = Q(department__status=Department.STATUS_ACTIVE)
    if include_guides:
        available |= visible_notice_condition("department__") & Q(department__notice__catalog_mode=GUIDE)
    queryset = Service.objects.select_related("department", "department__notice__redirect_department").filter(
        available, status=Service.STATUS_ACTIVE
    )
    if search:
        queryset = queryset.filter(
            Q(name__icontains=search)
            | Q(name_en__icontains=search)
            | Q(description__icontains=search)
            | Q(description_en__icontains=search)
        )
    if department_id:
        queryset = queryset.filter(department_id=department_id)
    return queryset.order_by("department__name", "name")


def catalog_departments() -> QuerySet[Department]:
    """The departments shown to visitors (landing page and catalog filter): every active department,
    also one without services yet, with the number of its active services; and every department that is
    not active but has a notice for the citizens to read."""
    return (
        Department.objects.filter(Q(status=Department.STATUS_ACTIVE) | visible_notice_condition())
        .select_related("notice__redirect_department")
        .annotate(service_count=Count("services", filter=Q(services__status=Service.STATUS_ACTIVE)))
        .order_by("name")
    )


def catalog_featured_departments() -> QuerySet[Department]:
    """The departments the System Administrator featured on the landing page (active only), in display order."""
    return (
        catalog_departments()
        .filter(status=Department.STATUS_ACTIVE, featured_order__isnull=False)
        .order_by("featured_order")
    )


def get_catalog_department(department_id: int):
    return catalog_departments().filter(id=department_id).first()


def get_catalog_service(service_id: int):
    """A service a citizen may apply for now."""
    return _with_definition(catalog_services().filter(id=service_id)).first()


def get_catalog_guide_service(service_id: int):
    """A service shown as a guide only, because its department is not active."""
    return _with_definition(
        catalog_services(include_guides=True).exclude(department__status=Department.STATUS_ACTIVE).filter(id=service_id)
    ).first()


def department_of_service(service_id: int):
    service = Service.objects.select_related("department").filter(id=service_id).first()
    return service.department if service else None


def count_department_services(department_id: int) -> int:
    return Service.objects.filter(department_id=department_id).count()

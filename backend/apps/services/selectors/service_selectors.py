from django.db.models import Count, Prefetch, Q, QuerySet

from apps.departments.models import Department
from apps.requests.models import Request
from apps.services.models import RequiredAttachment, Service, ServiceField, ServiceStamp
from shared.constants import ROLE_DEPT_MANAGER, ROLE_SYSTEM_ADMIN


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
            Q(name__icontains=search) | Q(description__icontains=search) | Q(department__name__icontains=search)
        )
    if status:
        queryset = queryset.filter(status=status)
    if department_id:
        queryset = queryset.filter(department_id=department_id)
    return queryset.order_by("department__name", "name")


# ---------------------------------------------------------------------- public catalog
def catalog_services(*, search=None, department_id=None) -> QuerySet[Service]:
    """UC-27: only active services of active departments, never drafts or suspended ones."""
    queryset = Service.objects.select_related("department").filter(
        status=Service.STATUS_ACTIVE, department__status=Department.STATUS_ACTIVE
    )
    if search:
        queryset = queryset.filter(Q(name__icontains=search) | Q(description__icontains=search))
    if department_id:
        queryset = queryset.filter(department_id=department_id)
    return queryset.order_by("department__name", "name")


def catalog_departments() -> QuerySet[Department]:
    """The departments shown to visitors (landing page and catalog filter): every active department,
    also one without services yet, with the number of its active services."""
    return (
        Department.objects.filter(status=Department.STATUS_ACTIVE)
        .annotate(service_count=Count("services", filter=Q(services__status=Service.STATUS_ACTIVE)))
        .order_by("name")
    )


def get_catalog_service(service_id: int):
    return _with_definition(catalog_services().filter(id=service_id)).first()


def count_department_services(department_id: int) -> int:
    return Service.objects.filter(department_id=department_id).count()

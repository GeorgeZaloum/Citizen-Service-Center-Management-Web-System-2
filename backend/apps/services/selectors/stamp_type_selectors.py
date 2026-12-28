from django.db.models import Count, Prefetch, Q, QuerySet

from apps.accounts.models import User
from apps.services.models import Service, ServiceStamp, StampType
from shared.constants import ACCOUNT_ACTIVE, ROLE_DEPT_MANAGER


def stamp_types() -> QuerySet[StampType]:
    """The fiscal stamp kinds a service may require (FR-SRV-04)."""
    return StampType.objects.all()


def active_stamp_types() -> QuerySet[StampType]:
    """The kinds a Department Manager may choose."""
    return stamp_types().filter(is_active=True)


def stamp_types_with_usage() -> QuerySet[StampType]:
    """Every kind with the number of services that require it (all, and those in the catalog)."""
    return StampType.objects.annotate(
        service_count=Count("service_stamps", distinct=True),
        active_service_count=Count(
            "service_stamps", filter=Q(service_stamps__service__status=Service.STATUS_ACTIVE), distinct=True
        ),
    )


def get_stamp_type_with_usage(stamp_id: int):
    return stamp_types_with_usage().filter(id=stamp_id).first()


def services_using_stamp(stamp_id: int) -> QuerySet[Service]:
    """The services that require a kind, each with its stamps and their current prices."""
    return (
        Service.objects.filter(stamps__stamp_type_id=stamp_id)
        .select_related("department")
        .prefetch_related(Prefetch("stamps", queryset=ServiceStamp.objects.select_related("stamp_type")))
        .distinct()
    )


def managers_of_services_using_stamp(stamp_id: int) -> QuerySet[User]:
    """The active managers of the departments whose services require a kind."""
    departments = Service.objects.filter(stamps__stamp_type_id=stamp_id).values("department_id")
    return User.objects.filter(department_id__in=departments, role=ROLE_DEPT_MANAGER, status=ACCOUNT_ACTIVE)

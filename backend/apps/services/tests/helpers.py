import itertools

from apps.services.models import RequiredAttachment, Service, ServiceField, StampType
from apps.services.services import ServiceVersionService

_numbers = itertools.count(1)


def make_stamp(code, price):
    return StampType.objects.create(code=code, name=code, price=price)


def make_service(department, *, status=Service.STATUS_ACTIVE, with_definition=True, **fields):
    """A service with one text field and one PDF attachment; published (version 1) unless a draft."""
    fields.setdefault("name", f"Service {next(_numbers)}")
    fields.setdefault("description", "Issued by the department.")
    fields.setdefault("completion_days", 3)
    service = Service.objects.create(department=department, **fields)
    if with_definition:
        ServiceField.objects.create(service=service, label="Purpose", field_type=ServiceField.TYPE_TEXT, order=1)
        RequiredAttachment.objects.create(
            service=service, name="Lease contract", allowed_types=["PDF"], max_size_mb=5, order=1
        )
    if status != Service.STATUS_DRAFT:
        service.status = Service.STATUS_ACTIVE
        service.save()
        ServiceVersionService.save_new_version(service=service, actor=None)
        if status == Service.STATUS_SUSPENDED:
            service.status = Service.STATUS_SUSPENDED
            service.save()
    return service

from apps.services.models import Service
from apps.services.repositories import ServiceRepository, ServiceVersionRepository


class ServiceVersionService:
    """Freezes the current definition of a published service (FR-SRV-05).

    Called inside the transaction of every change to a published service: requests keep the
    version they were submitted under, new applications use the newest one.
    """

    @staticmethod
    def definition(service: Service) -> dict:
        return {
            "name": service.name,
            "description": service.description,
            "department_id": service.department_id,
            "completion_days": service.completion_days,
            "fee": service.fee,
            "stamp_value": service.stamp_value,
            "stamps": [
                {
                    "code": stamp.stamp_type.code,
                    "name": stamp.stamp_type.name,
                    "price": stamp.stamp_type.price,
                    "quantity": stamp.quantity,
                }
                for stamp in service.stamps.select_related("stamp_type")
            ],
            "fields": [
                {
                    "id": field.id,
                    "label": field.label,
                    "field_type": field.field_type,
                    "is_required": field.is_required,
                    "help_text": field.help_text,
                    "options": field.options,
                }
                for field in service.fields.order_by("order", "id")
            ],
            "required_attachments": [
                {
                    "id": attachment.id,
                    "name": attachment.name,
                    "description": attachment.description,
                    "allowed_types": attachment.allowed_types,
                    "max_size_mb": attachment.max_size_mb,
                    "is_required": attachment.is_required,
                }
                for attachment in service.required_attachments.order_by("order", "id")
            ],
        }

    @staticmethod
    def save_new_version(*, service: Service, actor):
        number = service.current_version + 1
        version = ServiceVersionRepository.create(
            service=service,
            number=number,
            definition=ServiceVersionService.definition(service),
            created_by=actor if actor is not None and actor.is_authenticated else None,
        )
        ServiceRepository.save(service, current_version=number)
        return version

    @staticmethod
    def after_change(*, service: Service, actor):
        """A draft is edited in place; a published service gets a new version."""
        if service.is_published:
            return ServiceVersionService.save_new_version(service=service, actor=actor)
        return None

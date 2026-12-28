from django.db.models import Max

from apps.services.models import ServiceField


class ServiceFieldRepository:
    @staticmethod
    def get(service_id: int, field_id: int) -> ServiceField | None:
        return ServiceField.objects.filter(service_id=service_id, id=field_id).first()

    @staticmethod
    def of(service):
        """The form fields in their display order."""
        return ServiceField.objects.filter(service=service).order_by("order", "id")

    @staticmethod
    def ids_of(service) -> set[int]:
        return set(ServiceField.objects.filter(service=service).values_list("id", flat=True))

    @staticmethod
    def label_taken(service_id: int, label: str, exclude_id=None) -> bool:
        return (
            ServiceField.objects.filter(service_id=service_id, label__iexact=label.strip())
            .exclude(id=exclude_id)
            .exists()
        )

    @staticmethod
    def create(service, **kwargs) -> ServiceField:
        """A new field goes to the end of the form."""
        last = ServiceField.objects.filter(service=service).aggregate(last=Max("order"))["last"]
        return ServiceField.objects.create(service=service, order=(last or 0) + 1, **kwargs)

    @staticmethod
    def save(field: ServiceField, **attrs) -> ServiceField:
        for key, value in attrs.items():
            setattr(field, key, value)
        field.save(update_fields=list(attrs.keys()))
        return field

    @staticmethod
    def set_order(service_id: int, ordered_ids: list[int]) -> None:
        for position, field_id in enumerate(ordered_ids, start=1):
            ServiceField.objects.filter(service_id=service_id, id=field_id).update(order=position)

    @staticmethod
    def delete(field: ServiceField) -> None:
        field.delete()

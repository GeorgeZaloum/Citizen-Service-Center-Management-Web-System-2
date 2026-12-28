from apps.services.models import ServiceStamp, StampType


class ServiceStampRepository:
    @staticmethod
    def replace(service, items: list[tuple[StampType, int]]) -> None:
        """The service's stamps become exactly `items` (stamp kind, quantity)."""
        ServiceStamp.objects.filter(service=service).delete()
        ServiceStamp.objects.bulk_create(
            [ServiceStamp(service=service, stamp_type=stamp, quantity=quantity) for stamp, quantity in items]
        )

    @staticmethod
    def of(service):
        return ServiceStamp.objects.filter(service=service).select_related("stamp_type")

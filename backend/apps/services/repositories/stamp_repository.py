from apps.services.models import ServiceStamp, StampType


class StampTypeRepository:
    @staticmethod
    def all():
        return StampType.objects.all()

    @staticmethod
    def by_ids(ids) -> dict[int, StampType]:
        return {stamp.id: stamp for stamp in StampType.objects.filter(id__in=ids)}

    @staticmethod
    def by_codes(codes) -> dict[str, StampType]:
        return {stamp.code: stamp for stamp in StampType.objects.filter(code__in=codes)}

    @staticmethod
    def upsert(*, code, **values) -> tuple[StampType, bool]:
        return StampType.objects.update_or_create(code=code, defaults=values)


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

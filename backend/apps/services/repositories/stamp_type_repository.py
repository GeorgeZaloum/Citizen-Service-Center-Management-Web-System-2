from django.db.models import Max

from apps.services.models import ServiceStamp, StampType


class StampTypeRepository:
    @staticmethod
    def all():
        return StampType.objects.all()

    @staticmethod
    def get(stamp_id) -> StampType | None:
        return StampType.objects.filter(id=stamp_id).first()

    @staticmethod
    def by_ids(ids) -> dict[int, StampType]:
        return {stamp.id: stamp for stamp in StampType.objects.filter(id__in=ids)}

    @staticmethod
    def by_codes(codes) -> dict[str, StampType]:
        return {stamp.code: stamp for stamp in StampType.objects.filter(code__in=codes)}

    @staticmethod
    def upsert(*, code, **values) -> tuple[StampType, bool]:
        return StampType.objects.update_or_create(code=code, defaults=values)

    @staticmethod
    def create(**values) -> StampType:
        return StampType.objects.create(**values)

    @staticmethod
    def save(stamp: StampType, **attrs) -> StampType:
        for key, value in attrs.items():
            setattr(stamp, key, value)
        stamp.save(update_fields=[*attrs.keys(), "updated_at"])
        return stamp

    @staticmethod
    def delete(stamp: StampType) -> None:
        stamp.delete()

    @staticmethod
    def code_taken(code, exclude_id=None) -> bool:
        return StampType.objects.filter(code__iexact=code).exclude(id=exclude_id).exists()

    @staticmethod
    def name_taken(name, exclude_id=None) -> bool:
        return StampType.objects.filter(name__iexact=name.strip()).exclude(id=exclude_id).exists()

    @staticmethod
    def next_order() -> int:
        return (StampType.objects.aggregate(top=Max("order"))["top"] or 0) + 1

    @staticmethod
    def is_used(stamp: StampType) -> bool:
        return ServiceStamp.objects.filter(stamp_type=stamp).exists()

    @staticmethod
    def store_image(stamp: StampType, *, name: str, content) -> str | None:
        """Saves the new file; returns the name of the replaced file (to delete), if any."""
        old = stamp.image.name if stamp.image else None
        stamp.image.save(name, content, save=False)
        StampTypeRepository.save(stamp, image=stamp.image)
        return old

    @staticmethod
    def clear_image(stamp: StampType) -> str | None:
        old = stamp.image.name if stamp.image else None
        StampTypeRepository.save(stamp, image=None)
        return old

    @staticmethod
    def delete_file(stamp: StampType, name: str) -> None:
        stamp.image.storage.delete(name)

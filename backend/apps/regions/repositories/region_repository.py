from apps.regions.models import Region


class RegionRepository:
    @staticmethod
    def get_by_slug(slug: str) -> Region | None:
        return Region.objects.filter(slug=slug).first()

    @staticmethod
    def upsert(*, slug, **attrs) -> tuple[Region, bool]:
        return Region.objects.update_or_create(slug=slug, defaults=attrs)

from django.db.models import Prefetch, QuerySet

from apps.regions.models import Governorate, Region


def regions_with_governorates() -> QuerySet[Region]:
    """The five regions (tail feathers) in order, each with its governorates in feather order."""
    return Region.objects.order_by("order").prefetch_related(
        Prefetch(
            "governorates", queryset=Governorate.objects.select_related("region").order_by("wing", "feather_order")
        )
    )


def region_by_slug(slug: str) -> Region | None:
    return Region.objects.filter(slug=slug).first()

from django.db.models import QuerySet

from apps.regions.models import Governorate


def governorates_in_feather_order() -> QuerySet[Governorate]:
    """LEFT wing 1 – 7, then RIGHT wing 1 – 7: the reading order of the landing page."""
    return Governorate.objects.select_related("region").order_by("wing", "feather_order")


def get_governorate(slug: str) -> Governorate | None:
    return Governorate.objects.select_related("region", "updated_by").filter(slug=slug).first()


def governorate_on_feather(wing: str, feather_order: int, exclude_id=None) -> Governorate | None:
    return Governorate.objects.filter(wing=wing, feather_order=feather_order).exclude(id=exclude_id).first()


def neighbours(governorate: Governorate) -> tuple[Governorate | None, Governorate | None]:
    """The previous and next governorates in feather order, going round (the last leads back to the first)."""
    sequence = list(Governorate.objects.order_by("wing", "feather_order").only("id", "name", "slug"))
    ids = [item.id for item in sequence]
    if governorate.id not in ids or len(sequence) < 2:
        return None, None
    index = ids.index(governorate.id)
    return sequence[index - 1], sequence[(index + 1) % len(sequence)]

from django.db import transaction

from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.regions.models import Region
from apps.regions.repositories import RegionRepository
from apps.regions.selectors import region_by_slug
from apps.translation.services import TranslationService
from shared.exceptions import ResourceNotFound
from shared.utils import changed_values, snapshot

TEXT_FIELDS = ["description", "description_en"]


class RegionService:
    """The five regions behind the eagle's tail feathers; the System Administrator edits their description."""

    @staticmethod
    def get_or_404(slug: str) -> Region:
        region = region_by_slug(slug)
        if region is None:
            raise ResourceNotFound("Region not found.", code="region_not_found")
        return region

    @staticmethod
    def update(*, actor, region, attrs, ip=None) -> Region:
        before = snapshot(region, TEXT_FIELDS)
        changes = {field: attrs[field].strip() for field in TEXT_FIELDS if field in attrs}
        changes.update(TranslationService.fill(changes, {"description": "description_en"}, before=before)[0])
        old_value, new_value = changed_values(before, {**before, **changes})
        if not new_value:
            return region
        with transaction.atomic():
            RegionRepository.save(region, **changes)
            AuditService.log(
                action=ActivityLog.ACTION_REGION_UPDATED,
                entity_type="region",
                entity_id=region.id,
                actor=actor,
                old_value=old_value,
                new_value=new_value,
                ip=ip,
            )
        return region

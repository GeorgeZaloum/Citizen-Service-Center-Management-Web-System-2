import contextlib

from django.db import transaction

from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.regions.models import Governorate
from apps.regions.repositories import GovernorateRepository
from apps.regions.selectors import get_governorate, governorate_on_feather, region_by_slug
from apps.translation.services import TranslationService
from shared.exceptions import BusinessRuleViolation, ResourceNotFound, ValidationFailed
from shared.utils import changed_values

from .governorate_image_service import GovernorateImageService

TEXT_FIELDS = [
    "name",
    "summary",
    "article",
    "landmarks",
    "image_alt",
    "summary_en",
    "article_en",
    "landmarks_en",
    "image_alt_en",
]
TEXT_PAIRS = {
    "summary": "summary_en",
    "article": "article_en",
    "landmarks": "landmarks_en",
    "image_alt": "image_alt_en",
}
CREDIT_FIELDS = ["image_author", "image_license", "image_source_url", "image_alt"]
MAX_LANDMARKS = 12


class GovernorateService:
    """The governorate pages behind the eagle's wing feathers, edited by the System Administrator."""

    @staticmethod
    def get_or_404(slug: str) -> Governorate:
        governorate = get_governorate(slug)
        if governorate is None:
            raise ResourceNotFound("Governorate not found.", code="governorate_not_found")
        return governorate

    # ------------------------------------------------------------------ text, region, feather
    @staticmethod
    def update(*, actor, governorate, attrs, ip=None):
        """Edit the text, the landmarks, the region or the feather. A feather held by another governorate
        is refused, unless `swap` is true: then the two governorates exchange their feathers."""
        changes = {field: attrs[field] for field in TEXT_FIELDS if field in attrs}
        if "landmarks" in changes:
            changes["landmarks"] = GovernorateService._clean_landmarks(changes["landmarks"])
        if "landmarks_en" in changes:
            changes["landmarks_en"] = GovernorateService._clean_landmarks(changes["landmarks_en"])
        snapshot_before = {field: getattr(governorate, field) for field in TEXT_FIELDS}
        changes.update(TranslationService.fill(changes, TEXT_PAIRS, before=snapshot_before)[0])
        if "region" in attrs:
            region = region_by_slug(attrs["region"])
            if region is None:
                raise ValidationFailed(details={"region": ["Unknown region."]}, code="region_not_found")
            changes["region"] = region
        wing = attrs.get("wing", governorate.wing)
        feather = attrs.get("feather_order", governorate.feather_order)
        holder = None
        if (wing, feather) != (governorate.wing, governorate.feather_order):
            holder = governorate_on_feather(wing, feather, exclude_id=governorate.id)
            if holder is not None and not attrs.get("swap"):
                raise BusinessRuleViolation(
                    f"The feather is already given to {holder.name}. Send swap=true to exchange the two feathers.",
                    code="feather_taken",
                    details={"holder": {"slug": holder.slug, "name": holder.name}},
                )
            changes.update(wing=wing, feather_order=feather)

        before = GovernorateService._snapshot(governorate)
        after = {**before, **{key: GovernorateService._plain(value) for key, value in changes.items()}}
        old_value, new_value = changed_values(before, after)
        if not new_value:
            return governorate
        with transaction.atomic():
            if holder is not None:
                swapped = {"wing": holder.wing, "feather_order": holder.feather_order}
                GovernorateRepository.save(
                    holder, wing=governorate.wing, feather_order=governorate.feather_order, updated_by=actor
                )
                new_value["swapped_with"] = {"slug": holder.slug, **swapped}
            GovernorateRepository.save(governorate, **changes, updated_by=actor)
            AuditService.log(
                action=ActivityLog.ACTION_GOVERNORATE_UPDATED,
                entity_type="governorate",
                entity_id=governorate.id,
                actor=actor,
                old_value=old_value,
                new_value=new_value,
                ip=ip,
            )
        return governorate

    @staticmethod
    def _clean_landmarks(landmarks):
        if len(landmarks) > MAX_LANDMARKS:
            raise ValidationFailed(details={"landmarks": [f"At most {MAX_LANDMARKS} landmarks."]})
        return [{"name": item["name"].strip(), "description": item["description"].strip()} for item in landmarks]

    @staticmethod
    def _snapshot(governorate):
        return {
            **{field: getattr(governorate, field) for field in TEXT_FIELDS},
            "region": governorate.region.slug,
            "wing": governorate.wing,
            "feather_order": governorate.feather_order,
        }

    @staticmethod
    def _plain(value):
        return value.slug if hasattr(value, "slug") else value

    # ------------------------------------------------------------------ hero photo
    @staticmethod
    def set_image(*, actor, governorate, file, credit, ip=None):
        """Replace the hero photo. The credit (author, licence, source) is required with every photo."""
        if problem := GovernorateImageService.problem(file):
            raise ValidationFailed(details={"image": [problem]}, code="invalid_image")
        GovernorateService.store_image(governorate=governorate, file=file, credit=credit, actor=actor)
        AuditService.log(
            action=ActivityLog.ACTION_GOVERNORATE_IMAGE_UPDATED,
            entity_type="governorate",
            entity_id=governorate.id,
            actor=actor,
            new_value={field: credit.get(field, "") for field in CREDIT_FIELDS},
            ip=ip,
        )
        return governorate

    @staticmethod
    def store_image(*, governorate, file, credit, actor=None):
        missing = [field for field in CREDIT_FIELDS[:3] if not (credit.get(field) or "").strip()]
        if missing:
            raise ValidationFailed(
                details={field: ["Required with every photo."] for field in missing}, code="image_credit_required"
            )
        content = GovernorateImageService.prepare(file, governorate.slug)
        values = {field: (credit.get(field) or "").strip() for field in CREDIT_FIELDS}
        with transaction.atomic():
            old = GovernorateRepository.store_image(
                governorate, name=content.name, content=content, credit=values, updated_by=actor
            )
        if old:
            with contextlib.suppress(OSError):
                GovernorateRepository.delete_file(governorate, old)
        return governorate

import shutil
import tempfile
from pathlib import Path

from django.core.files import File
from django.db import transaction

from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.regions.clients import ImageNotAvailable, get_image_library
from apps.regions.repositories import GovernorateRepository, RegionRepository
from apps.translation.services import TranslationService
from shared.exceptions import ValidationFailed

from .governorate_image_service import GovernorateImageService
from .governorate_service import GovernorateService

SEED_FIELDS = ["name", "wing", "feather_order", "summary", "article", "landmarks", "image_alt"]


class GovernorateSeedService:
    """Fills the regions and the governorates (the `seed_governorates` command). Idempotent: an existing
    governorate keeps what the System Administrator wrote, and a photo already taken is not downloaded again.
    With `reset`, the text, the feathers and the photos are taken again from the seed data."""

    @staticmethod
    def seed(*, regions, governorates, reset=False, with_images=True, library=None, log=lambda line: None) -> dict:
        report = {"created": [], "reset": [], "kept": [], "images": [], "images_kept": [], "images_missing": []}
        region_by_key = {}
        with transaction.atomic():
            for item in regions:
                values = {key: item[key] for key in ["name", "description", "order"]}
                values["description_en"] = item.get("description_en", "")
                # Like a governorate, a region keeps the text the System Administrator wrote.
                region = RegionRepository.get_by_slug(item["slug"])
                if region is None or reset:
                    region, _ = RegionRepository.upsert(slug=item["slug"], **values)
                region_by_key[item["slug"]] = region
            for item in governorates:
                values = {field: item[field] for field in SEED_FIELDS}
                values["article"] = "\n\n".join(item["article"])
                values["region"] = region_by_key[item["region"]]
                values.update(GovernorateSeedService.english(item))
                existing = GovernorateRepository.get_by_slug(item["slug"])
                if existing is None:
                    GovernorateRepository.create(slug=item["slug"], **values)
                    report["created"].append(item["slug"])
                elif reset:
                    GovernorateRepository.save(existing, **values)
                    report["reset"].append(item["slug"])
                else:
                    report["kept"].append(item["slug"])
        log(f"regions: {len(regions)}; governorates created {len(report['created'])}, reset {len(report['reset'])}")

        if with_images:
            library = library or get_image_library()
            for item in governorates:
                GovernorateSeedService._seed_image(item, reset, library, report, log)
        AuditService.log(
            action=ActivityLog.ACTION_GOVERNORATES_SEEDED,
            entity_type="governorate",
            new_value={key: value for key, value in report.items() if value},
        )
        return report

    @staticmethod
    def english(item) -> dict:
        """The English of a governorate's texts, from the translation memory (the engine for any new text).
        The article is translated paragraph by paragraph."""
        landmarks = item["landmarks"]
        texts = [item["summary"], item.get("image_alt", ""), *item["article"]]
        texts += [part for landmark in landmarks for part in (landmark["name"], landmark["description"])]
        english = TranslationService.translate(texts) or [""] * len(texts)
        paragraphs = english[2 : 2 + len(item["article"])]
        pairs = english[2 + len(item["article"]) :]
        return {
            "summary_en": english[0],
            "image_alt_en": english[1],
            "article_en": "\n\n".join(paragraphs),
            "landmarks_en": [{"name": pairs[i], "description": pairs[i + 1]} for i in range(0, len(pairs), 2)],
        }

    @staticmethod
    def _seed_image(item, reset, library, report, log):
        governorate = GovernorateRepository.get_by_slug(item["slug"])
        title = item.get("image_title")
        if governorate.image and not reset:
            report["images_kept"].append(item["slug"])
            return
        if not title:
            report["images_missing"].append({"slug": item["slug"], "reason": "No photo chosen."})
            log(f"  {item['slug']}: no photo chosen")
            return
        folder = Path(tempfile.mkdtemp(prefix=f"governorate-{item['slug']}-"))
        try:
            image = library.fetch(title, folder)
            with image.path.open("rb") as handle:
                upload = File(handle, name=image.path.name)
                if problem := GovernorateImageService.problem(upload):
                    raise ImageNotAvailable(f"{title}: {problem}")
                GovernorateService.store_image(
                    governorate=governorate,
                    file=upload,
                    credit={
                        "image_author": image.author,
                        "image_license": image.licence,
                        "image_source_url": image.source_url,
                        "image_alt": item.get("image_alt", ""),
                    },
                )
            report["images"].append(item["slug"])
            log(f"  {item['slug']}: {image.licence}, {image.author}")
        except (ImageNotAvailable, ValidationFailed) as error:
            report["images_missing"].append({"slug": item["slug"], "reason": str(error)})
            log(f"  {item['slug']}: NO PHOTO ({error})")
        finally:
            shutil.rmtree(folder, ignore_errors=True)

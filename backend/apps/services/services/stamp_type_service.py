import contextlib
import re

from django.db import transaction

from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.notifications.models import Notification
from apps.notifications.services import NotificationService
from apps.services.models import StampType
from apps.services.repositories import ServiceRepository, StampTypeRepository
from apps.services.selectors import managers_of_services_using_stamp, services_using_stamp
from apps.translation.services import TranslationService
from shared.exceptions import BusinessRuleViolation, ResourceNotFound, ValidationFailed
from shared.utils import changed_values, snapshot

from .service_version_service import ServiceVersionService
from .stamp_image_service import StampImageService

STAMP_FIELDS = ["code", "name", "name_en", "price", "description", "description_en", "color", "emblem", "is_active"]
EDITABLE_FIELDS = ["name", "name_en", "price", "description", "description_en", "color", "emblem", "order"]
TEXT_PAIRS = {"name": "name_en", "description": "description_en"}
COLOR = re.compile(r"^#[0-9A-Fa-f]{6}$")


class StampTypeService:
    """The stamp kinds, managed by the System Administrator (FR-SRV-04, 2026-12-10).

    There is no published list of the stamps each transaction needs, so the system is the reference:
    the administrator keeps the kinds (photo, prices, names), every Department Manager states how many
    of each kind their services require. A new price reaches every service that uses the kind at once
    (a new version for a published service); requests already submitted keep their frozen price.
    """

    @staticmethod
    def get_or_404(stamp_id):
        stamp = StampTypeRepository.get(stamp_id)
        if stamp is None:
            raise ResourceNotFound("Stamp kind not found.")
        return stamp

    # ------------------------------------------------------------------ create
    @staticmethod
    @transaction.atomic
    def create(*, actor, attrs, ip=None):
        values = StampTypeService._clean(attrs)
        values.update(TranslationService.fill(values, TEXT_PAIRS)[0])
        values["code"] = StampTypeService._code(attrs.get("code"), values.get("name_en") or "")
        values.setdefault("order", StampTypeRepository.next_order())
        stamp = StampTypeRepository.create(**values)
        StampTypeService._log(
            ActivityLog.ACTION_STAMP_TYPE_CREATED, actor, stamp, new=snapshot(stamp, STAMP_FIELDS), ip=ip
        )
        return stamp

    # ------------------------------------------------------------------ update
    @staticmethod
    @transaction.atomic
    def update(*, actor, stamp, attrs, ip=None):
        """Edit a kind. A new price recomputes the stamp value of every service using it."""
        before = snapshot(stamp, EDITABLE_FIELDS)
        changes = StampTypeService._clean(attrs, exclude_id=stamp.id, partial=True)
        changes.update(TranslationService.fill(changes, TEXT_PAIRS, before=before)[0])
        old_value, new_value = changed_values(before, {**before, **changes})
        if not new_value:
            return stamp, 0
        StampTypeRepository.save(stamp, **new_value)
        repriced = StampTypeService._reprice(actor, stamp) if "price" in new_value else 0
        StampTypeService._log(
            ActivityLog.ACTION_STAMP_TYPE_UPDATED,
            actor,
            stamp,
            old=old_value,
            new={**new_value, "services_repriced": repriced},
            ip=ip,
        )
        if repriced:
            StampTypeService._notify_managers(stamp, old_value.get("price"), stamp.price)
        return stamp, repriced

    @staticmethod
    def _reprice(actor, stamp) -> int:
        services = list(services_using_stamp(stamp.id))
        for service in services:
            value = sum(item.quantity * item.stamp_type.price for item in service.stamps.all())
            ServiceRepository.save(service, stamp_value=value)
            ServiceVersionService.after_change(service=service, actor=actor)
        return len(services)

    @staticmethod
    def _notify_managers(stamp, old_price, new_price):
        NotificationService.notify_in_system(
            managers_of_services_using_stamp(stamp.id),
            None,
            Notification.EVENT_STAMP_TYPE_CHANGED,
            f"تغيّر سعر {stamp.name}",
            f"صار سعر {stamp.name} {new_price} ل.س بدلاً من {old_price} ل.س، "
            "وأُعيد حساب قيمة الطوابع في خدمات قسمك التي تستعمله. الطلبات المقدَّمة سابقاً تبقى على سعرها.",
        )

    # ------------------------------------------------------------------ status, delete
    @staticmethod
    @transaction.atomic
    def set_active(*, actor, stamp, is_active, ip=None):
        """A deactivated kind leaves the stamp picker; services using it keep it until their manager
        replaces it, and cannot be published while they hold it."""
        if stamp.is_active == is_active:
            return stamp
        StampTypeRepository.save(stamp, is_active=is_active)
        action = ActivityLog.ACTION_STAMP_TYPE_ACTIVATED if is_active else ActivityLog.ACTION_STAMP_TYPE_DEACTIVATED
        StampTypeService._log(
            action, actor, stamp, old={"is_active": not is_active}, new={"is_active": is_active}, ip=ip
        )
        return stamp

    @staticmethod
    @transaction.atomic
    def delete(*, actor, stamp, ip=None):
        """Only a kind no service has ever required; a used kind is deactivated instead."""
        if StampTypeRepository.is_used(stamp):
            raise BusinessRuleViolation("Services use this stamp kind: deactivate it instead.", code="stamp_in_use")
        image = stamp.image.name if stamp.image else None
        StampTypeService._log(
            ActivityLog.ACTION_STAMP_TYPE_DELETED, actor, stamp, old=snapshot(stamp, STAMP_FIELDS), ip=ip
        )
        StampTypeRepository.delete(stamp)
        if image:
            transaction.on_commit(lambda: StampTypeService._remove_file(image))

    # ------------------------------------------------------------------ photo
    @staticmethod
    def set_image(*, actor, stamp, file, ip=None):
        if problem := StampImageService.problem(file):
            raise ValidationFailed(details={"image": [problem]}, code="invalid_image")
        content = StampImageService.prepare(file, stamp.code)
        with transaction.atomic():
            old = StampTypeRepository.store_image(stamp, name=content.name, content=content)
            StampTypeService._log(ActivityLog.ACTION_STAMP_TYPE_IMAGE_UPDATED, actor, stamp, new={"image": True}, ip=ip)
        if old:
            with contextlib.suppress(OSError):
                StampTypeRepository.delete_file(stamp, old)
        return stamp

    @staticmethod
    def store_seed_image(stamp, file):
        """The installation photos (seed_data), without a log entry."""
        content = StampImageService.prepare(file, stamp.code)
        old = StampTypeRepository.store_image(stamp, name=content.name, content=content)
        if old:
            with contextlib.suppress(OSError):
                StampTypeRepository.delete_file(stamp, old)

    @staticmethod
    def remove_image(*, actor, stamp, ip=None):
        if not stamp.image:
            return stamp
        with transaction.atomic():
            old = StampTypeRepository.clear_image(stamp)
            StampTypeService._log(
                ActivityLog.ACTION_STAMP_TYPE_IMAGE_UPDATED, actor, stamp, new={"image": False}, ip=ip
            )
        if old:
            StampTypeService._remove_file(old)
        return stamp

    @staticmethod
    def _remove_file(name):
        with contextlib.suppress(OSError):
            StampType._meta.get_field("image").storage.delete(name)

    # ------------------------------------------------------------------ helpers
    @staticmethod
    def _clean(attrs, *, exclude_id=None, partial=False) -> dict:
        values = {key: attrs[key] for key in EDITABLE_FIELDS if key in attrs}
        for key in ("name", "name_en", "description", "description_en"):
            if key in values:
                values[key] = (values[key] or "").strip()
        errors = {}
        if "name" in values or not partial:
            name = values.get("name", "")
            if len(name) < 2:
                errors["name"] = ["Enter the stamp's name."]
            elif StampTypeRepository.name_taken(name, exclude_id=exclude_id):
                errors["name"] = ["Another stamp kind has the same name."]
        if not partial and "price" not in values:
            errors["price"] = ["Enter the unit price."]
        if "color" in values and not COLOR.match(values["color"] or ""):
            errors["color"] = ["A colour like #0B5D3B."]
        if errors:
            raise ValidationFailed(details=errors)
        return values

    @staticmethod
    def _code(code, name_en) -> str:
        """The given code, or one made from the English name (FISCAL, MARTYR…), unique."""
        base = re.sub(r"[^A-Z0-9]+", "_", (code or name_en or "STAMP").upper()).strip("_")[:24] or "STAMP"
        base = base.removesuffix("_STAMP") or base
        candidate, number = base, 2
        while StampTypeRepository.code_taken(candidate):
            candidate = f"{base}_{number}"
            number += 1
        return candidate

    @staticmethod
    def _log(action, actor, stamp, *, old=None, new=None, ip=None):
        AuditService.log(
            action=action,
            entity_type="stamp_type",
            entity_id=stamp.id,
            actor=actor,
            old_value=old,
            new_value=new,
            ip=ip,
        )

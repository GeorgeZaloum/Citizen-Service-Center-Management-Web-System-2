from django.db import transaction

from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.center_settings.models import SINGLETON_ID, CenterSettings
from apps.center_settings.repositories import CenterSettingsRepository
from apps.translation.services import TranslationService
from shared.exceptions import ValidationFailed
from shared.utils import changed_values, snapshot

CENTER_FIELDS = [
    "name",
    "name_en",
    "address",
    "address_en",
    "about",
    "about_en",
    "contact_phones",
    "work_start",
    "work_end",
    "weekend_days",
]
TEXT_PAIRS = {"name": "name_en", "address": "address_en", "about": "about_en"}
# A change to these moves the due dates of the open requests.
CALENDAR_FIELDS = {"work_start", "work_end", "weekend_days"}


class CenterSettingsService:
    """UC-19 Configure Center Information (FR-SET-01)."""

    @staticmethod
    def update(*, actor, attrs, ip=None):
        """Save the center information shown on the public pages and the "Forgot password"
        screen, recording the values before and after the change. An English text left out is
        translated when its Arabic changed, or when there is no English yet."""
        if attrs["work_end"] <= attrs["work_start"]:
            raise ValidationFailed(
                "The working hours must end after they start.",
                code="invalid_working_hours",
                details={"work_end": ["The working hours must end after they start."]},
            )
        weekend = sorted(set(attrs.get("weekend_days", [4, 5])))
        if len(weekend) > 3:
            raise ValidationFailed(
                "At most three days off a week.",
                code="invalid_weekend",
                details={"weekend_days": ["At most three days off a week."]},
            )
        attrs = {key: value.strip() if isinstance(value, str) else value for key, value in attrs.items()}
        attrs["weekend_days"] = weekend
        current = CenterSettingsRepository.get()
        translated = {ar: getattr(current, ar) for ar, en in TEXT_PAIRS.items() if current and getattr(current, en)}
        # Outside the transaction: the translation engine may be slow.
        attrs.update(TranslationService.fill(attrs, TEXT_PAIRS, before=translated)[0])
        return CenterSettingsService._save(actor=actor, attrs=attrs, ip=ip)

    @staticmethod
    @transaction.atomic
    def _save(*, actor, attrs, ip):
        current = CenterSettingsRepository.get()
        before = snapshot(current, CENTER_FIELDS) if current else {}
        settings_row = current or CenterSettings()
        for field in CENTER_FIELDS:
            if field in attrs:
                setattr(settings_row, field, attrs[field])

        old_value, new_value = changed_values(before, snapshot(settings_row, CENTER_FIELDS))
        if new_value:
            CenterSettingsRepository.save(settings_row)
            AuditService.log(
                action=ActivityLog.ACTION_CENTER_SETTINGS_UPDATED,
                entity_type="center_settings",
                entity_id=SINGLETON_ID,
                actor=actor,
                old_value=old_value if current else None,
                new_value=new_value,
                ip=ip,
            )
        if CALENDAR_FIELDS & set(new_value or {}):
            # Imported here: requests already depends on this module for the calendar itself.
            from apps.requests.services import RequestDeadlineService

            transaction.on_commit(
                lambda: RequestDeadlineService.recalculate_open(actor=actor, reason="working_hours_changed", ip=ip)
            )
        return settings_row

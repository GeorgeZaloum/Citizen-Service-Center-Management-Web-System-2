from django.db import transaction

from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.center_settings.repositories import CalendarEntryRepository
from apps.center_settings.selectors import get_calendar_entry
from apps.translation.services import TranslationService
from shared.exceptions import ResourceNotFound, ValidationFailed
from shared.utils import snapshot

ENTRY_FIELDS = ["name", "name_en", "entry_type", "start_date", "end_date", "repeats_yearly", "notes"]
MAX_DAYS = 31


class CalendarEntryService:
    """The System Administrator's calendar of official holidays and exceptional working days.

    Every change moves the due dates of the open requests it touches (RequestDeadlineService),
    so a holiday announced late still gives the employees its days.
    """

    @staticmethod
    def get_or_404(entry_id: int):
        entry = get_calendar_entry(entry_id)
        if entry is None:
            raise ResourceNotFound("Calendar entry not found.")
        return entry

    @staticmethod
    def create(*, actor, attrs, ip=None):
        attrs = CalendarEntryService._clean(attrs)
        attrs.update(TranslationService.fill(attrs, {"name": "name_en"})[0])
        with transaction.atomic():
            entry = CalendarEntryRepository.create(created_by=actor, **attrs)
            AuditService.log(
                action=ActivityLog.ACTION_CALENDAR_ENTRY_CREATED,
                entity_type="calendar_entry",
                entity_id=entry.id,
                actor=actor,
                new_value=snapshot(entry, ENTRY_FIELDS),
                ip=ip,
            )
        return entry, CalendarEntryService._reschedule(actor, ip)

    @staticmethod
    def update(*, actor, entry, attrs, ip=None):
        before = snapshot(entry, ENTRY_FIELDS)
        merged = CalendarEntryService._clean({**before, **attrs})
        if "name_en" not in attrs:
            merged.pop("name_en", None)
        merged.update(TranslationService.fill(merged, {"name": "name_en"}, before=before)[0])
        with transaction.atomic():
            CalendarEntryRepository.save(entry, **merged)
            AuditService.log(
                action=ActivityLog.ACTION_CALENDAR_ENTRY_UPDATED,
                entity_type="calendar_entry",
                entity_id=entry.id,
                actor=actor,
                old_value=before,
                new_value=snapshot(entry, ENTRY_FIELDS),
                ip=ip,
            )
        return entry, CalendarEntryService._reschedule(actor, ip)

    @staticmethod
    def delete(*, actor, entry, ip=None) -> int:
        with transaction.atomic():
            AuditService.log(
                action=ActivityLog.ACTION_CALENDAR_ENTRY_DELETED,
                entity_type="calendar_entry",
                entity_id=entry.id,
                actor=actor,
                old_value=snapshot(entry, ENTRY_FIELDS),
                ip=ip,
            )
            CalendarEntryRepository.delete(entry)
        return CalendarEntryService._reschedule(actor, ip)

    @staticmethod
    def _clean(attrs) -> dict:
        errors = {}
        name = (attrs.get("name") or "").strip()
        if len(name) < 2:
            errors["name"] = ["Enter the name of the holiday or occasion."]
        start, end = attrs["start_date"], attrs.get("end_date") or attrs["start_date"]
        if end < start:
            errors["end_date"] = ["The last day comes before the first day."]
        elif (end - start).days + 1 > MAX_DAYS:
            errors["end_date"] = [f"An entry covers at most {MAX_DAYS} days; add another entry for more."]
        elif attrs.get("repeats_yearly") and end.year != start.year:
            errors["repeats_yearly"] = ["A yearly entry must start and end in the same year."]
        if errors:
            raise ValidationFailed(details=errors)
        return {
            "name": name,
            "entry_type": attrs["entry_type"],
            "start_date": start,
            "end_date": end,
            "repeats_yearly": bool(attrs.get("repeats_yearly")),
            "notes": (attrs.get("notes") or "").strip(),
            **({"name_en": attrs["name_en"].strip()} if attrs.get("name_en") else {}),
        }

    @staticmethod
    def _reschedule(actor, ip) -> int:
        # Imported here: requests already depends on this module for the calendar itself.
        from apps.requests.services import RequestDeadlineService

        return RequestDeadlineService.recalculate_open(actor=actor, reason="calendar_changed", ip=ip)

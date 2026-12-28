import calendar
from datetime import date

from django.utils import timezone

from apps.center_settings.models import CalendarEntry
from apps.center_settings.selectors import calendar_overrides, current_center_settings, entries_by_day
from shared.utils import WorkSchedule

DAY_WORKING = "WORKING"
DAY_WEEKEND = "WEEKEND"
DAY_HOLIDAY = "HOLIDAY"
DAY_EXTRA_WORKDAY = "EXTRA_WORKDAY"


class WorkingCalendarService:
    """The center's working calendar: what every duration, due date and appointment is measured against.

    Built from the working hours and weekly days off (center settings) and the calendar entries
    (official holidays, feasts, exceptional working days), all of them set by the System Administrator.
    """

    @staticmethod
    def next_working_day(after=None):
        """The first working day after `after` (today by default): weekends and holidays skipped."""
        from datetime import timedelta

        from django.utils import timezone

        schedule = WorkingCalendarService.schedule()
        day = (after or timezone.localdate()) + timedelta(days=1)
        for _ in range(60):
            if schedule.is_working_day(day):
                return day
            day += timedelta(days=1)
        return day

    @staticmethod
    def schedule() -> WorkSchedule:
        center = current_center_settings()
        return WorkSchedule(
            work_start=center.work_start,
            work_end=center.work_end,
            weekend=center.weekend_days,
            overrides_for_year=calendar_overrides,
        )

    @staticmethod
    def expected_completion(*, days: int, start=None) -> dict:
        """When a service of `days` working days would be due if it started at `start` (now by default)."""
        schedule = WorkingCalendarService.schedule()
        start = start or timezone.now()
        due = schedule.add_working_days(start, days)
        return {
            "start": start,
            "working_days": days,
            "due_at": due,
            "calendar_days": (timezone.localtime(due).date() - timezone.localtime(start).date()).days,
            "daily_working_minutes": schedule.daily_minutes,
        }

    @staticmethod
    def month(year: int, month: int) -> dict:
        """Every day of the month with its kind and the names of its entries (the calendar screen)."""
        schedule = WorkingCalendarService.schedule()
        first = date(year, month, 1)
        last = date(year, month, calendar.monthrange(year, month)[1])
        entries = entries_by_day(first, last)
        days = []
        for number in range(1, last.day + 1):
            day = date(year, month, number)
            day_entries = entries.get(day, [])
            days.append(
                {
                    "date": day,
                    "weekday": day.weekday(),
                    "kind": WorkingCalendarService._kind(schedule, day, day_entries),
                    "entries": [
                        {"id": entry.id, "name": entry.name, "name_en": entry.name_en, "entry_type": entry.entry_type}
                        for entry in day_entries
                    ],
                }
            )
        return {
            "year": year,
            "month": month,
            "work_start": schedule.work_start,
            "work_end": schedule.work_end,
            "weekend_days": sorted(schedule.weekend),
            "working_days": sum(1 for day in days if day["kind"] in (DAY_WORKING, DAY_EXTRA_WORKDAY)),
            "days": days,
        }

    @staticmethod
    def _kind(schedule, day, day_entries):
        working = schedule.is_working_day(day)
        if any(entry.entry_type == CalendarEntry.TYPE_WORKDAY for entry in day_entries) and working:
            return DAY_EXTRA_WORKDAY if day.weekday() in schedule.weekend else DAY_WORKING
        if not working:
            return DAY_HOLIDAY if day_entries else DAY_WEEKEND
        return DAY_WORKING

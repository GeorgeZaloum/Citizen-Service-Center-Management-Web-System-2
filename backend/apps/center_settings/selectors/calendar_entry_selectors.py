from datetime import date, timedelta

from django.db.models import Q, QuerySet

from apps.center_settings.models import CalendarEntry
from shared.filters import BooleanColumn, ChoiceColumn, ColumnFilterSet, DateColumn, TextColumn

CALENDAR_ENTRY_COLUMNS = ColumnFilterSet(
    {
        "name": TextColumn("name", "notes"),
        "entry_type": ChoiceColumn("entry_type", CalendarEntry.TYPE_CHOICES),
        "start_date": DateColumn("start_date", is_datetime=False),
        "end_date": DateColumn("end_date", is_datetime=False),
        "repeats_yearly": BooleanColumn("repeats_yearly"),
        "created_at": DateColumn("created_at"),
    },
    default_ordering=["start_date", "id"],
)


def calendar_entries() -> QuerySet[CalendarEntry]:
    return CalendarEntry.objects.select_related("created_by")


def get_calendar_entry(entry_id: int):
    return calendar_entries().filter(id=entry_id).first()


def _entries_of_year(year: int) -> QuerySet[CalendarEntry]:
    """The dated entries that touch `year`, and every entry that comes back each year."""
    first, last = date(year, 1, 1), date(year, 12, 31)
    return CalendarEntry.objects.filter(Q(repeats_yearly=True) | Q(start_date__lte=last, end_date__gte=first))


def _days_in_year(entry: CalendarEntry, year: int):
    """The days of `entry` that fall in `year` (a yearly entry is moved to that year)."""
    start, end = entry.start_date, entry.end_date
    if entry.repeats_yearly:
        try:
            shift = year - start.year
            start, end = start.replace(year=start.year + shift), end.replace(year=end.year + shift)
        except ValueError:  # 29 February in a common year
            return
    day = max(start, date(year, 1, 1))
    while day <= min(end, date(year, 12, 31)):
        yield day
        day += timedelta(days=1)


def calendar_overrides(year: int) -> dict[date, bool]:
    """{day: is_working} for WorkSchedule. An exceptional working day wins over a holiday on the same day,
    because it is the more specific decision (a compensation day inside a long holiday)."""
    overrides: dict[date, bool] = {}
    for entry in _entries_of_year(year):
        for day in _days_in_year(entry, year):
            if entry.entry_type == CalendarEntry.TYPE_WORKDAY:
                overrides[day] = True
            else:
                overrides.setdefault(day, False)
    return overrides


def entries_by_day(first: date, last: date) -> dict[date, list[CalendarEntry]]:
    """The entries of each day from `first` to `last` (a month on screen)."""
    result: dict[date, list[CalendarEntry]] = {}
    for year in range(first.year, last.year + 1):
        for entry in _entries_of_year(year):
            for day in _days_in_year(entry, year):
                if first <= day <= last:
                    result.setdefault(day, []).append(entry)
    return result

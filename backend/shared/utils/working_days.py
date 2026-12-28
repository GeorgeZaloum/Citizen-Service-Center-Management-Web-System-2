from datetime import date, datetime, time, timedelta

from django.utils import timezone

# The center works Sunday to Thursday unless the System Administrator says otherwise
# (Python: Monday is 0, Friday 4, Saturday 5).
DEFAULT_WEEKEND = frozenset({4, 5})


class CalendarExhausted(Exception):
    """No working time was found within MAX_SCAN_DAYS: the calendar declares (almost) every day a holiday."""


class WorkSchedule:
    """Working-time arithmetic over the center's calendar: weekly days off, official holidays,
    exceptional working days and daily working hours.

    A service that "takes 10 days" takes 10 *working* days, that is 10 x the minutes of one
    working day, and the clock runs only inside the working hours of a working day. So a
    request submitted at 14:00 on a Thursday before a two-day Eid starts counting at 08:00 on
    the next working day, and one submitted after hours starts the next working morning.

    `overrides_for_year(year)` returns {date: is_working}: False for a holiday, True for an
    exceptional working day (a compensation day on a weekend). It is read once per year.
    Pure arithmetic: no database access here, so it is tested on its own.
    """

    MAX_SCAN_DAYS = 3660

    def __init__(self, *, work_start: time, work_end: time, weekend=DEFAULT_WEEKEND, overrides_for_year=None, tz=None):
        if work_end <= work_start:
            raise ValueError("The working hours must end after they start.")
        self.work_start = work_start
        self.work_end = work_end
        self.weekend = frozenset(weekend)
        self._overrides_for_year = overrides_for_year or (lambda year: {})
        self._years: dict[int, dict[date, bool]] = {}
        self.tz = tz or timezone.get_current_timezone()

    # ------------------------------------------------------------------ days
    @property
    def daily_minutes(self) -> int:
        start = datetime.combine(date.min, self.work_start)
        end = datetime.combine(date.min, self.work_end)
        return int((end - start).total_seconds() // 60)

    def override(self, day: date):
        if day.year not in self._years:
            self._years[day.year] = self._overrides_for_year(day.year)
        return self._years[day.year].get(day)

    def is_working_day(self, day: date) -> bool:
        explicit = self.override(day)
        if explicit is not None:
            return explicit
        return day.weekday() not in self.weekend

    def window(self, day: date) -> tuple[datetime, datetime]:
        """The working hours of `day`, as aware datetimes in the center's time zone."""
        return (
            datetime.combine(day, self.work_start, tzinfo=self.tz),
            datetime.combine(day, self.work_end, tzinfo=self.tz),
        )

    def next_working_day(self, day: date, *, include_today=False) -> date:
        current = day if include_today else day + timedelta(days=1)
        for _ in range(self.MAX_SCAN_DAYS):
            if self.is_working_day(current):
                return current
            current += timedelta(days=1)
        raise CalendarExhausted()

    def end_of_working_day(self, day: date) -> datetime:
        """The closing time of `day` if it is a working day, else of the next working day."""
        return self.window(self.next_working_day(day, include_today=True))[1]

    def is_working_time(self, moment: datetime) -> bool:
        local = moment.astimezone(self.tz)
        opens, closes = self.window(local.date())
        return self.is_working_day(local.date()) and opens <= local <= closes

    # ------------------------------------------------------------------ time
    def add_working_minutes(self, start: datetime, minutes: int) -> datetime:
        """The moment at which `minutes` of working time have passed since `start`."""
        if minutes <= 0:
            return start
        moment = start.astimezone(self.tz)
        remaining = float(minutes)
        day = moment.date()
        for _ in range(self.MAX_SCAN_DAYS):
            if self.is_working_day(day):
                opens, closes = self.window(day)
                cursor = max(moment, opens)
                if cursor < closes:
                    available = (closes - cursor).total_seconds() / 60
                    if remaining <= available:
                        return cursor + timedelta(minutes=remaining)
                    remaining -= available
            day += timedelta(days=1)
            moment = datetime.combine(day, time.min, tzinfo=self.tz)
        raise CalendarExhausted()

    def add_working_days(self, start: datetime, days: int) -> datetime:
        return self.add_working_minutes(start, days * self.daily_minutes)

    def working_minutes_between(self, start: datetime, end: datetime) -> int:
        """Working minutes from `start` to `end`; negative when `end` comes first."""
        if end < start:
            return -self.working_minutes_between(end, start)
        start, end = start.astimezone(self.tz), end.astimezone(self.tz)
        total = 0.0
        day = start.date()
        while day <= end.date():
            if self.is_working_day(day):
                opens, closes = self.window(day)
                overlap = (min(closes, end) - max(opens, start)).total_seconds()
                if overlap > 0:
                    total += overlap / 60
            day += timedelta(days=1)
        return int(total)


def _arabic_count(number: int, one: str, two: str, few: str, many: str) -> str:
    if number == 1:
        return one
    if number == 2:
        return two
    if 3 <= number % 100 <= 10:
        return f"{number} {few}"
    return f"{number} {many}"


def format_working_duration(minutes: int, daily_minutes: int) -> str:
    """Working time in words, the way the alerts say it: "يوما عمل و3 ساعات"."""
    minutes = max(int(minutes), 0)
    days, rest = divmod(minutes, daily_minutes) if daily_minutes else (0, minutes)
    hours, mins = divmod(rest, 60)
    parts = []
    if days:
        parts.append(_arabic_count(days, "يوم عمل", "يوما عمل", "أيام عمل", "يوم عمل"))
    if hours:
        parts.append(_arabic_count(hours, "ساعة", "ساعتان", "ساعات", "ساعة"))
    if mins and not days:
        parts.append(_arabic_count(mins, "دقيقة", "دقيقتان", "دقائق", "دقيقة"))
    return " و".join(parts) if parts else "أقل من دقيقة"


def format_working_duration_en(minutes: int, daily_minutes: int) -> str:
    """The same duration for the English interface: "2 working days, 3 hours"."""
    minutes = max(int(minutes), 0)
    days, rest = divmod(minutes, daily_minutes) if daily_minutes else (0, minutes)
    hours, mins = divmod(rest, 60)
    parts = [(days, "working day"), (hours, "hour"), (0 if days else mins, "minute")]
    words = [f"{count} {unit}{'' if count == 1 else 's'}" for count, unit in parts if count]
    return ", ".join(words) if words else "less than a minute"

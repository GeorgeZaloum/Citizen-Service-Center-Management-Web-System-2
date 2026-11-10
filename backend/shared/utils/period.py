from dataclasses import dataclass
from datetime import date, datetime, time, timedelta

from django.utils import timezone

from shared.exceptions import ValidationFailed


@dataclass(frozen=True)
class Period:
    """A whole-day period [start, end) in the server's time zone, chosen by the user."""

    date_from: date
    date_to: date

    @property
    def start(self) -> datetime:
        return timezone.make_aware(datetime.combine(self.date_from, time.min))

    @property
    def end(self) -> datetime:
        return timezone.make_aware(datetime.combine(self.date_to + timedelta(days=1), time.min))

    def as_dict(self) -> dict:
        return {"date_from": self.date_from, "date_to": self.date_to}


def parse_period(date_from=None, date_to=None, *, default_days=30, required=True) -> Period | None:
    """The period of an indicator, a report or a log page (UC-60 4a, UC-66 4a).

    Without dates: the last `default_days` days up to today, or None when the period is
    optional. The end may not precede the start, and neither may be in the future.
    """
    today = timezone.localdate()
    if date_from is None and date_to is None and not required:
        return None
    date_to = date_to or today
    date_from = date_from or (date_to - timedelta(days=default_days - 1))
    errors = []
    if date_from > date_to:
        errors.append("The end of the period precedes its start.")
    if date_to > today or date_from > today:
        errors.append("The period cannot include a date in the future.")
    if errors:
        raise ValidationFailed("The period is invalid.", code="invalid_period", details={"period": errors})
    return Period(date_from, date_to)

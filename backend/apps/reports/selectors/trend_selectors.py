"""The indicators over time (the line charts of UC-60, UC-62 and UC-63).

The period of the scope is cut into days, weeks or months; every point is calculated from the
live tables with the same definitions as kpi_selectors, so a chart never disagrees with a card.
"""

from datetime import date, timedelta

from django.utils import timezone

from apps.payments.models import Payment
from apps.requests.models import Request

from .kpi_selectors import (
    _avg,
    _in_period,
    _round,
    _scoped_requests,
    complaints_in_scope,
    completed_with_times,
    payments_in_scope,
    ratings_in_scope,
)

INTERVALS = ("day", "week", "month")
COUNTS = ("submitted", "completed", "rejected", "gross", "refunded", "net", "payments", "ratings", "complaints")


def pick_interval(period, interval=None) -> str:
    """The requested interval, or one that keeps the chart readable (at most ~60 points)."""
    if interval in INTERVALS:
        return interval
    days = (period.date_to - period.date_from).days + 1
    if days <= 45:
        return "day"
    if days <= 270:
        return "week"
    return "month"


def _bucket(day: date, interval: str) -> date:
    if interval == "week":  # weeks start on Saturday, the first working day in Syria
        return day - timedelta(days=(day.weekday() - 5) % 7)
    if interval == "month":
        return day.replace(day=1)
    return day


def _buckets(period, interval: str) -> list[date]:
    keys, day = [], _bucket(period.date_from, interval)
    while day <= period.date_to:
        keys.append(day)
        if interval == "day":
            day += timedelta(days=1)
        elif interval == "week":
            day += timedelta(days=7)
        else:
            day = (day.replace(day=28) + timedelta(days=4)).replace(day=1)
    return keys


def _local_day(moment) -> date:
    return timezone.localtime(moment).date()


def trends(scope, interval=None) -> dict:
    interval = pick_interval(scope.period, interval)
    keys = _buckets(scope.period, interval)
    points = {key: {**dict.fromkeys(COUNTS, 0), "_scores": [], "_hours": []} for key in keys}

    def at(moment):
        return points.get(_bucket(_local_day(moment), interval))

    submitted = _in_period(_scoped_requests(scope), "submitted_at", scope.period).order_by()
    for moment in submitted.values_list("submitted_at", flat=True):
        if (point := at(moment)) is not None:
            point["submitted"] += 1

    rejected = _in_period(
        _scoped_requests(scope).filter(status=Request.STATUS_REJECTED), "closed_at", scope.period
    ).order_by()
    for moment in rejected.values_list("closed_at", flat=True):
        if (point := at(moment)) is not None:
            point["rejected"] += 1

    for row in completed_with_times(scope):
        if (point := at(row["closed_at"])) is not None:
            point["completed"] += 1
            if row["hours"] is not None:
                point["_hours"].append(row["hours"])

    if not scope.employee_id:  # payments belong to a request, not to the employee who handled it
        for amount, state, paid_at in payments_in_scope(scope).values_list("amount", "status", "paid_at"):
            if (point := at(paid_at)) is not None:
                point["payments"] += 1
                point["gross"] += amount
                if state == Payment.STATUS_REFUNDED:
                    point["refunded"] += amount
                point["net"] = point["gross"] - point["refunded"]

    for created_at, score in ratings_in_scope(scope).values_list("created_at", "service_score"):
        if (point := at(created_at)) is not None:
            point["ratings"] += 1
            point["_scores"].append(score)

    for created_at in complaints_in_scope(scope).values_list("created_at", flat=True):
        if (point := at(created_at)) is not None:
            point["complaints"] += 1

    series, all_scores, all_hours = [], [], []
    for key in keys:
        point = points[key]
        scores, hours = point.pop("_scores"), point.pop("_hours")
        all_scores += scores
        all_hours += hours
        series.append(
            {
                "start": key,
                **point,
                "avg_service_score": _round(sum(scores) / len(scores)) if scores else None,
                "avg_hours": _avg(hours),
            }
        )
    totals = {
        **{name: sum(point[name] for point in series) for name in COUNTS},
        "avg_service_score": _round(sum(all_scores) / len(all_scores)) if all_scores else None,
        "avg_hours": _avg(all_hours),
    }
    return {"interval": interval, "points": series, "totals": totals}

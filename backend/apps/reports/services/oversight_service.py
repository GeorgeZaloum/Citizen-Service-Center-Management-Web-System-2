from datetime import timedelta

from django.utils import timezone

from apps.center_settings.services import WorkingCalendarService
from apps.reports import selectors
from shared.constants import ROLE_SYSTEM_ADMIN
from shared.utils import format_working_duration, format_working_duration_en


class OversightService:
    """The supervision board (the professor's note 2): every piece of work, done or in progress, visible
    to the System Administrator (the whole center or one department) and to the Department Manager (their
    department), with who holds it, since when, its last recorded action and how late it is in working time.

    Read-only: it is computed from the requests, their status history and the activity log, so it can
    never disagree with them.
    """

    @staticmethod
    def summary(scope) -> dict:
        now = timezone.now()
        department_id = scope.department_id
        counts = selectors.oversight_counts(department_id=department_id, now=now)
        latest_due = counts.pop("latest_due")
        start_of_day = timezone.localtime(now).replace(hour=0, minute=0, second=0, microsecond=0)
        summary = {
            **counts,
            "latest_due_at": latest_due,
            "delay_alerts_today": selectors.delay_alerts_since(start_of_day, department_id),
            "delay_alerts_week": selectors.delay_alerts_since(now - timedelta(days=7), department_id),
            "closures": [
                {
                    "department_id": closure.department_id,
                    "department_name": closure.department.name,
                    "department_name_en": closure.department.name_en,
                    "deadline": closure.deadline,
                }
                for closure in selectors.closures_in_progress(department_id)
            ],
        }
        if scope.actor.role == ROLE_SYSTEM_ADMIN:
            from apps.archive.selectors import last_archive

            archive = last_archive()
            summary["last_monthly_archive"] = (
                {"period": archive.label, "status": archive.status, "finished_at": archive.finished_at}
                if archive
                else None
            )
        return summary

    @staticmethod
    def work(scope):
        return selectors.work_register(department_id=scope.department_id, now=timezone.now())

    @staticmethod
    def staff(scope):
        return selectors.staff_workload(department_id=scope.department_id, period=scope.period, now=timezone.now())

    @staticmethod
    def measure(rows) -> list[dict]:
        """Working-time figures of one page of the register: time spent since it was taken (or submitted),
        time left before the due date, or how late it is."""
        schedule = WorkingCalendarService.schedule()
        now = timezone.now()
        measured = []
        for row in rows:
            start = row.taken_at or row.submitted_at
            end = row.closed_at or now
            spent = schedule.working_minutes_between(start, end) if start else 0
            late = left = 0
            if row.is_open and row.due_at and row.sla_paused_at is None:
                if row.due_at < now:
                    late = schedule.working_minutes_between(row.due_at, now)
                else:
                    left = schedule.working_minutes_between(now, row.due_at)
            measured.append(
                {
                    "spent_working_minutes": spent,
                    "spent": format_working_duration(spent, schedule.daily_minutes),
                    "spent_en": format_working_duration_en(spent, schedule.daily_minutes),
                    "late_working_minutes": late,
                    "late": format_working_duration(late, schedule.daily_minutes) if late else "",
                    "late_en": format_working_duration_en(late, schedule.daily_minutes) if late else "",
                    "left_working_minutes": left,
                }
            )
        return measured

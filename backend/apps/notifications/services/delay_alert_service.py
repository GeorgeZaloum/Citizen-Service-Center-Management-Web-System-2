from django.db import transaction
from django.utils import timezone

from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.center_settings.services import WorkingCalendarService
from apps.notifications.models import STATUS_NAMES, Notification
from apps.notifications.selectors import current_delay_policy, department_managers, responsible_employee, staff_to_alert
from apps.requests.models import DELAY_DUE_SOON, DELAY_ESCALATED, DELAY_OVERDUE
from apps.requests.repositories import RequestRepository
from apps.requests.selectors import delay_candidates
from shared.utils import format_working_duration

from .notification_service import NotificationService

LEVEL_EVENTS = {
    DELAY_DUE_SOON: Notification.EVENT_REQUEST_DUE_SOON,
    DELAY_OVERDUE: Notification.EVENT_REQUEST_OVERDUE,
    DELAY_ESCALATED: Notification.EVENT_REQUEST_ESCALATED,
}


class DelayAlertService:
    """The delay alert ladder (FR-NTF-04, widened by the professor's note 3), run on a schedule.

    1. Due soon   - the due date is within `due_soon_hours` working hours: the responsible employee
                    (the department's managers when nobody has taken the request).
    2. Overdue    - past the due date: the employee and the department's managers.
    3. Escalated  - late by `escalate_after_hours` working hours or more: the System Administrators
                    as well, so the supervision reaches the top.
    While a request stays late the employee and the managers are reminded every `repeat_every_hours`
    working hours. Lateness is working time only: a weekend or a holiday adds nothing. A request that
    waits for the citizen's documents, or for the fee, has no running clock and is never alerted.
    Every alert is written to the activity log, so the supervision itself leaves a trace.
    """

    @staticmethod
    def run(now=None) -> int:
        now = now or timezone.now()
        schedule = WorkingCalendarService.schedule()
        policy = current_delay_policy()
        horizon = schedule.add_working_minutes(now, policy.due_soon_hours * 60) if policy.due_soon_hours else now
        alerted = 0
        for request in delay_candidates(horizon):
            alerted += DelayAlertService._consider(request, now, schedule, policy)
        return alerted

    @staticmethod
    def target_level(late_minutes: int, policy) -> int:
        if late_minutes <= 0:
            return DELAY_DUE_SOON
        if late_minutes >= policy.escalate_after_hours * 60:
            return DELAY_ESCALATED
        return DELAY_OVERDUE

    @staticmethod
    def _consider(request, now, schedule, policy) -> int:
        late = schedule.working_minutes_between(request.due_at, now) if request.due_at < now else 0
        level = DelayAlertService.target_level(late, policy)
        if level == DELAY_DUE_SOON and not policy.due_soon_hours:
            return 0
        if level > request.delay_level:
            DelayAlertService._alert(request, level, now, late, schedule, reminder=False)
            return 1
        reminder_due = (
            request.delay_level >= DELAY_OVERDUE
            and policy.repeat_every_hours
            and request.delay_alerted_at is not None
            and schedule.working_minutes_between(request.delay_alerted_at, now) >= policy.repeat_every_hours * 60
        )
        if reminder_due:
            DelayAlertService._alert(request, request.delay_level, now, late, schedule, reminder=True)
            return 1
        return 0

    @staticmethod
    def recipients(request, level, *, reminder=False):
        if level == DELAY_DUE_SOON:
            employee = responsible_employee(request)
            return [employee] if employee else department_managers(request.department_id)
        return staff_to_alert(request, with_admins=level == DELAY_ESCALATED and not reminder)

    @staticmethod
    @transaction.atomic
    def _alert(request, level, now, late, schedule, *, reminder):
        changes = {"delay_level": level, "delay_alerted_at": now, "delay_alert_count": request.delay_alert_count + 1}
        if level >= DELAY_OVERDUE and request.overdue_alerted_at is None:
            changes["overdue_alerted_at"] = now
        RequestRepository.save(request, **changes)
        people = DelayAlertService.recipients(request, level, reminder=reminder)
        remaining = schedule.working_minutes_between(now, request.due_at) if request.due_at > now else 0
        employee = responsible_employee(request)
        context = {
            "reference_number": request.reference_number,
            "service_name": request.service.name,
            "department_name": request.department.name,
            "status": STATUS_NAMES.get(request.status, request.status),
            "due_date": timezone.localtime(request.due_at).strftime("%Y-%m-%d %H:%M"),
            "employee_name": employee.full_name if employee else "لم يُستلم بعد",
            "late_by": format_working_duration(late, schedule.daily_minutes),
            "remaining": format_working_duration(remaining, schedule.daily_minutes),
        }
        NotificationService.notify_people(people, LEVEL_EVENTS[level], context, request=request)
        AuditService.log(
            action=ActivityLog.ACTION_REQUEST_DELAY_ALERTED,
            entity_type="request",
            entity_id=request.id,
            department_id=request.department_id,
            new_value={
                "level": level,
                "reminder": reminder,
                "late_working_minutes": late,
                "recipients": [person.id for person in people],
            },
        )

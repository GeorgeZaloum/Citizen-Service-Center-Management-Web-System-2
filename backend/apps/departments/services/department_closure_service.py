from django.db import transaction
from django.utils import timezone

from apps.accounts.services import UserService
from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.center_settings.services import WorkingCalendarService
from apps.departments.models import Department, DepartmentClosure
from apps.departments.repositories import DepartmentClosureRepository, DepartmentRepository
from apps.departments.selectors import (
    citizens_with_drafts,
    count_requests,
    department_staff,
    open_requests_by_employee,
    open_requests_of_department,
    scheduled_closure,
    scheduled_closures,
    system_admins,
    visible_notice,
)
from apps.notifications.models import Notification
from apps.notifications.services import NotificationService
from shared.constants import ACCOUNT_DISABLED, ROLE_DEPT_MANAGER
from shared.exceptions import BusinessRuleViolation, ResourceNotFound, ValidationFailed
from shared.utils import format_working_duration

from .department_notice_service import DepartmentNoticeService
from .featured_department_service import FeaturedDepartmentService

MIN_WORKING_DAYS = 1
# Reminders when this many working days or fewer are left: 3 days, then 1 day.
REMINDER_STEPS = (3, 1)


class DepartmentClosureService:
    """Closing a department with a deadline for its open requests (the professor's note 4).

    ACTIVE | SUSPENDED --schedule--> CLOSING --last open request closed--> ARCHIVED
    CLOSING --cancel--> the status it had before.

    While CLOSING the department takes no applications; its staff keep working, every open request's
    due date is capped at the deadline (so the delay ladder chases it), and the staff and the citizens
    with a request in progress are told and then reminded. A notice for the citizens is required, so
    whoever looks for the department's services later finds where to go.
    """

    # ------------------------------------------------------------------ preview
    @staticmethod
    def preview(department) -> dict:
        """What closing the department would involve, to choose a deadline that is fair."""
        schedule = WorkingCalendarService.schedule()
        now = timezone.now()
        open_requests = list(open_requests_of_department(department.id))
        latest_due = max((request.due_at for request in open_requests if request.due_at), default=None)
        suggested = schedule.end_of_working_day(
            schedule.add_working_days(max(latest_due or now, now), MIN_WORKING_DAYS).date()
        )
        return {
            "open_requests": len(open_requests),
            "by_status": {
                status: sum(1 for request in open_requests if request.status == status)
                for status in sorted({request.status for request in open_requests})
            },
            "by_employee": open_requests_by_employee(department.id),
            "citizens_affected": len({request.citizen_id for request in open_requests}),
            "drafts": citizens_with_drafts(department.id).count(),
            "staff": department_staff(department.id).count(),
            "latest_due_at": latest_due,
            "suggested_deadline": suggested,
        }

    # ------------------------------------------------------------------ schedule
    @staticmethod
    def schedule(*, actor, department, deadline_date, reason, notice, staff_destination_id=None, ip=None):
        if department.status not in (Department.STATUS_ACTIVE, Department.STATUS_SUSPENDED):
            raise BusinessRuleViolation(
                "Only an active or suspended department can be closed.", code="department_not_closable"
            )
        if scheduled_closure(department.id):
            raise BusinessRuleViolation("A closure is already scheduled.", code="closure_already_scheduled")
        deadline = DepartmentClosureService._deadline(deadline_date)
        destination = DepartmentClosureService._destination(department, staff_destination_id)
        reason = DepartmentClosureService._reason(reason)
        with transaction.atomic():
            closure = DepartmentClosureRepository.create(
                department=department,
                reason=reason,
                deadline=deadline,
                previous_status=department.status,
                staff_destination=destination,
                scheduled_by=actor,
            )
            DepartmentRepository.save(department, status=Department.STATUS_CLOSING)
            FeaturedDepartmentService.unfeature(department=department, actor=actor, ip=ip)
            DepartmentNoticeService.save(actor=actor, department=department, attrs=notice, ip=ip)
            DepartmentClosureService._log(ActivityLog.ACTION_DEPARTMENT_CLOSURE_SCHEDULED, closure, actor, ip)
            DepartmentClosureService._reschedule_requests(department, actor, ip)
            DepartmentClosureService._announce(closure, actor)
        return closure

    @staticmethod
    def update(*, actor, department, deadline_date=None, reason=None, ip=None):
        """Move the deadline (everyone is told again) or correct the reason."""
        closure = DepartmentClosureService.get_scheduled_or_404(department)
        changes = {}
        if reason is not None:
            changes["reason"] = DepartmentClosureService._reason(reason)
        if deadline_date is not None:
            deadline = DepartmentClosureService._deadline(deadline_date)
            if deadline != closure.deadline:
                changes.update(deadline=deadline, reminders_sent=0, overdue_alerted_at=None)
        if not changes:
            return closure
        old_deadline = closure.deadline
        with transaction.atomic():
            DepartmentClosureRepository.save(closure, **changes)
            DepartmentClosureService._log(
                ActivityLog.ACTION_DEPARTMENT_CLOSURE_UPDATED, closure, actor, ip, extra={"old_deadline": old_deadline}
            )
            if "deadline" in changes:
                DepartmentClosureService._reschedule_requests(department, actor, ip)
                DepartmentClosureService._announce(closure, actor)
        return closure

    @staticmethod
    def cancel(*, actor, department, ip=None):
        closure = DepartmentClosureService.get_scheduled_or_404(department)
        with transaction.atomic():
            DepartmentClosureRepository.save(
                closure, status=DepartmentClosure.STATUS_CANCELLED, finished_at=timezone.now(), finished_by=actor
            )
            DepartmentRepository.save(department, status=closure.previous_status)
            DepartmentClosureService._log(ActivityLog.ACTION_DEPARTMENT_CLOSURE_CANCELLED, closure, actor, ip)
            DepartmentClosureService._reschedule_requests(department, actor, ip)
            NotificationService.notify_people(
                department_staff(department.id),
                Notification.EVENT_CLOSURE_CANCELLED,
                {"department_name": department.name},
            )
        return closure

    # ------------------------------------------------------------------ completion
    @staticmethod
    def complete(*, closure, actor=None, ip=None):
        """The last open request is closed: the department is archived, its staff move to the chosen
        department (or are deactivated), and the System Administrators are told."""
        department = closure.department
        if open_requests_of_department(department.id).exists():
            raise BusinessRuleViolation("The department still has open requests.", code="department_has_open_requests")
        on_behalf = actor or closure.scheduled_by
        staff = list(department_staff(department.id))
        with transaction.atomic():
            for member in staff:
                DepartmentClosureService._release_member(on_behalf, member, closure, ip)
            DepartmentRepository.save(department, status=Department.STATUS_ARCHIVED)
            FeaturedDepartmentService.unfeature(department=department, actor=actor, ip=ip)
            DepartmentClosureRepository.save(
                closure, status=DepartmentClosure.STATUS_COMPLETED, finished_at=timezone.now(), finished_by=actor
            )
            DepartmentClosureService._log(
                ActivityLog.ACTION_DEPARTMENT_CLOSURE_COMPLETED,
                closure,
                actor,
                ip,
                extra={
                    "staff_moved_to": closure.staff_destination_id,
                    "staff": [member.id for member in staff],
                    "had_requests": bool(count_requests(department.id)),
                },
            )
            notice = visible_notice(department)
            NotificationService.notify_people(
                list(system_admins()) + staff,
                Notification.EVENT_DEPARTMENT_CLOSED,
                {"department_name": department.name, "message": notice.message if notice else ""},
            )
        return closure

    @staticmethod
    def _release_member(actor, member, closure, ip):
        if closure.staff_destination_id:
            UserService.transfer(actor=actor, user_id=member.id, department_id=closure.staff_destination_id, ip=ip)
        elif member.role == ROLE_DEPT_MANAGER:
            from apps.departments.services.department_service import DepartmentService

            DepartmentService._deactivate_manager(member)
        else:
            UserService.set_status(
                actor=actor, user_id=member.id, status=ACCOUNT_DISABLED, reason="Department closed.", ip=ip
            )

    # ------------------------------------------------------------------ scheduled run
    @staticmethod
    def run(now=None) -> dict:
        """Called by run_scheduled_jobs: completes the closures with no open request left, sends the
        reminders as the deadline nears, and alerts the System Administrators once a deadline passes
        with requests still open."""
        now = now or timezone.now()
        schedule = WorkingCalendarService.schedule()
        result = {"completed": 0, "reminded": 0, "overdue": 0}
        for closure in scheduled_closures():
            open_requests = open_requests_of_department(closure.department_id)
            if not open_requests.exists():
                DepartmentClosureService.complete(closure=closure)
                result["completed"] += 1
                continue
            if now >= closure.deadline:
                if closure.overdue_alerted_at is None:
                    DepartmentClosureService._alert_overdue(closure, open_requests.count(), now)
                    result["overdue"] += 1
                continue
            left = schedule.working_minutes_between(now, closure.deadline)
            step = DepartmentClosureService._reminder_step(left, schedule.daily_minutes, closure.reminders_sent)
            if step:
                DepartmentClosureService._remind(closure, open_requests, left, schedule, now)
                result["reminded"] += 1
        return result

    @staticmethod
    def _reminder_step(left_minutes, daily_minutes, sent):
        for index, days in enumerate(REMINDER_STEPS):
            if sent <= index and left_minutes <= days * daily_minutes:
                return days
        return None

    @staticmethod
    @transaction.atomic
    def _remind(closure, open_requests, left, schedule, now):
        department = closure.department
        remaining = format_working_duration(left, schedule.daily_minutes)
        count = open_requests.count()
        DepartmentClosureRepository.save(closure, reminders_sent=closure.reminders_sent + 1, last_reminder_at=now)
        context = {
            "department_name": department.name,
            "deadline": DepartmentClosureService._when(closure.deadline),
            "remaining": remaining,
            "open_requests": count,
        }
        NotificationService.notify_people(department_staff(department.id), Notification.EVENT_CLOSURE_REMINDER, context)
        for request in open_requests:
            NotificationService.notify_people(
                [request.citizen],
                Notification.EVENT_CLOSURE_REMINDER,
                {**context, "open_requests": request.reference_number},
                request=request,
            )
        DepartmentClosureService._log(
            ActivityLog.ACTION_DEPARTMENT_CLOSURE_REMINDED, closure, None, None, extra={"open_requests": count}
        )

    @staticmethod
    @transaction.atomic
    def _alert_overdue(closure, count, now):
        DepartmentClosureRepository.save(closure, overdue_alerted_at=now)
        department = closure.department
        NotificationService.notify_people(
            list(system_admins()) + list(department_staff(department.id).filter(role=ROLE_DEPT_MANAGER)),
            Notification.EVENT_CLOSURE_REMINDER,
            {
                "department_name": department.name,
                "deadline": DepartmentClosureService._when(closure.deadline),
                "remaining": "لا شيء: انتهت المهلة",
                "open_requests": count,
            },
        )
        DepartmentClosureService._log(
            ActivityLog.ACTION_DEPARTMENT_CLOSURE_REMINDED,
            closure,
            None,
            None,
            extra={"open_requests": count, "deadline_passed": True},
        )

    # ------------------------------------------------------------------ the staff's banner
    @staticmethod
    def of_member(member) -> dict | None:
        """The closure of an employee's or a manager's department, with the time and the requests left."""
        closure = scheduled_closure(member.department_id) if member.department_id else None
        if closure is None:
            return None
        schedule = WorkingCalendarService.schedule()
        left = max(schedule.working_minutes_between(timezone.now(), closure.deadline), 0)
        holders = [request.assigned_to_id for request in open_requests_of_department(closure.department_id)]
        destination = closure.staff_destination
        return {
            "department_id": closure.department_id,
            "department_name": closure.department.name,
            "deadline": closure.deadline,
            "reason": closure.reason,
            "remaining": format_working_duration(left, schedule.daily_minutes),
            "remaining_working_minutes": left,
            "open_requests": len(holders),
            "my_open_requests": holders.count(member.id),
            "staff_destination": {"id": destination.id, "name": destination.name} if destination else None,
        }

    # ------------------------------------------------------------------ helpers
    @staticmethod
    def get_scheduled_or_404(department):
        closure = scheduled_closure(department.id)
        if closure is None:
            raise ResourceNotFound("No closure is scheduled for this department.", code="closure_not_found")
        return closure

    @staticmethod
    def _deadline(deadline_date):
        """The end of the working day chosen (or the next working day), at least one working day away."""
        schedule = WorkingCalendarService.schedule()
        deadline = schedule.end_of_working_day(deadline_date)
        earliest = schedule.add_working_days(timezone.now(), MIN_WORKING_DAYS)
        if deadline < earliest:
            raise ValidationFailed(
                "Leave at least one working day for the open requests.",
                code="closure_deadline_too_soon",
                details={"deadline": ["Leave at least one working day for the open requests."]},
            )
        return deadline

    @staticmethod
    def _destination(department, destination_id):
        if destination_id is None:
            return None
        destination = DepartmentRepository.get_by_id(destination_id)
        if destination is None or destination.status != Department.STATUS_ACTIVE or destination.id == department.id:
            raise ValidationFailed(details={"staff_destination_id": ["Choose another active department."]})
        return destination

    @staticmethod
    def _reason(reason):
        reason = (reason or "").strip()
        if not 10 <= len(reason) <= 1000:
            raise ValidationFailed(details={"reason": ["Between 10 and 1000 characters."]})
        return reason

    @staticmethod
    def _reschedule_requests(department, actor, ip):
        from apps.requests.services import RequestDeadlineService

        RequestDeadlineService.recalculate_open(
            actor=actor, reason="department_closure", department_id=department.id, ip=ip
        )

    @staticmethod
    def _announce(closure, actor):
        """Staff by email and in the system; each citizen with an open request about that request;
        citizens with a draft in the department, in the system."""
        department = closure.department
        notice = visible_notice(department)
        message = notice.message if notice else ""
        redirect = f"القسم الجديد: {notice.redirect_department.name}" if notice and notice.redirect_department else ""
        deadline = DepartmentClosureService._when(closure.deadline)
        open_requests = list(open_requests_of_department(department.id))
        NotificationService.notify_people(
            department_staff(department.id),
            Notification.EVENT_DEPARTMENT_CLOSING_STAFF,
            {
                "department_name": department.name,
                "deadline": deadline,
                "open_requests": len(open_requests),
                "message": closure.reason,
            },
        )
        for request in open_requests:
            NotificationService.notify_people(
                [request.citizen],
                Notification.EVENT_DEPARTMENT_CLOSING,
                {
                    "reference_number": request.reference_number,
                    "service_name": request.service.name,
                    "department_name": department.name,
                    "deadline": deadline,
                    "message": message,
                    "redirect": redirect,
                },
                request=request,
                name_key="citizen_name",
            )
        NotificationService.notify_people(
            citizens_with_drafts(department.id),
            Notification.EVENT_DEPARTMENT_CLOSING,
            {
                "reference_number": "(مسودة)",
                "service_name": "",
                "department_name": department.name,
                "deadline": deadline,
                "message": message,
                "redirect": redirect,
            },
            email=False,
            name_key="citizen_name",
        )

    @staticmethod
    def _when(moment):
        return timezone.localtime(moment).strftime("%Y-%m-%d %H:%M")

    @staticmethod
    def _log(action, closure, actor, ip, extra=None):
        AuditService.log(
            action=action,
            entity_type="department",
            entity_id=closure.department_id,
            actor=actor,
            department_id=closure.department_id,
            new_value={
                "closure_id": closure.id,
                "deadline": closure.deadline,
                "status": closure.status,
                "staff_destination_id": closure.staff_destination_id,
                **(extra or {}),
            },
            ip=ip,
        )

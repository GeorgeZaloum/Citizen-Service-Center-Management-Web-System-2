from django.db import transaction
from django.utils import timezone

from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.center_settings.services import WorkingCalendarService
from apps.departments.selectors import closure_deadlines
from apps.payments.selectors import payment_settled_at
from apps.requests.models import DELAY_NONE, Request
from apps.requests.repositories import RequestRepository
from apps.requests.selectors import get_open_request_for_deadline, open_requests_for_deadlines


class RequestDeadlineService:
    """The due date of a request, measured in the center's working time (the professor's note on accuracy).

    due = clock start + (completion days of the version x minutes of a working day) + paused working time

    - The clock starts at submission, or at the confirmed payment for a paid service: before the fee is
      paid the department cannot work on it (FR-PAY-03), so the time is not the employee's.
    - Only working time counts: weekends, official holidays and the hours outside the working day are
      skipped, and an exceptional working day counts.
    - While the request waits for the citizen's documents the clock stops; the waiting working time is
      added back when the documents arrive.
    - A department being closed caps every due date at its closure deadline.
    The date is computed again whenever its inputs change (submission, payment, pause and resume,
    a calendar or working-hours change, a closure), so it is always derived and never edited by hand.
    """

    @staticmethod
    def compute(request, *, schedule=None, now=None, caps=None):
        """(due_at, paused_at) for an open request; due_at is None while a paid service is unpaid."""
        schedule = schedule or WorkingCalendarService.schedule()
        now = now or timezone.now()
        start = payment_settled_at(request)
        if start is None:
            return None, None
        days = request.service_version.definition.get("completion_days", 0)
        paused, paused_at = RequestDeadlineService._paused_minutes(request, schedule, start, now)
        due = schedule.add_working_minutes(start, days * schedule.daily_minutes + paused)
        caps = closure_deadlines() if caps is None else caps
        cap = caps.get(request.department_id)
        if cap is not None and due > cap:
            due = cap
        return due, paused_at

    @staticmethod
    def _paused_minutes(request, schedule, start, now):
        """Working minutes spent waiting for the citizen's documents after the clock started,
        and the moment the current wait began (None when not waiting)."""
        total, waiting_since = 0, None
        changes = sorted(request.status_changes.all(), key=lambda change: (change.created_at, change.id))
        for change in changes:
            if change.to_status == Request.STATUS_AWAITING_DOCUMENTS:
                waiting_since = change.created_at
            elif change.from_status == Request.STATUS_AWAITING_DOCUMENTS and waiting_since is not None:
                total += schedule.working_minutes_between(max(waiting_since, start), max(change.created_at, start))
                waiting_since = None
        if waiting_since is not None:
            # Still waiting: the due date is frozen at the start of the wait and moves on resume.
            return total, waiting_since
        return total, None

    @staticmethod
    def refresh(request, *, schedule=None, caps=None) -> bool:
        """Store the due date of one request again; True when it changed. A request whose new due date
        is in the future again leaves the delay ladder."""
        if not request.is_open:
            return False
        due, paused_at = RequestDeadlineService.compute(request, schedule=schedule, caps=caps)
        changes = {}
        if due != request.due_at:
            changes["due_at"] = due
        if paused_at != request.sla_paused_at:
            changes["sla_paused_at"] = paused_at
        if request.delay_level != DELAY_NONE and (due is None or due > timezone.now() or paused_at is not None):
            changes.update(delay_level=DELAY_NONE, delay_alerted_at=None, overdue_alerted_at=None)
        if changes:
            RequestRepository.save(request, **changes)
        return "due_at" in changes

    @staticmethod
    def refresh_one(request_id: int) -> bool:
        request = get_open_request_for_deadline(request_id)
        return RequestDeadlineService.refresh(request) if request else False

    @staticmethod
    @transaction.atomic
    def recalculate_open(*, actor=None, reason="", department_id=None, ip=None) -> int:
        """Every open request (of one department, or all) is measured again; returns how many moved."""
        schedule = WorkingCalendarService.schedule()
        caps = closure_deadlines()
        moved = 0
        for request in open_requests_for_deadlines(department_id=department_id):
            moved += RequestDeadlineService.refresh(request, schedule=schedule, caps=caps)
        if moved:
            AuditService.log(
                action=ActivityLog.ACTION_REQUEST_DEADLINES_RECALCULATED,
                entity_type="request",
                actor=actor,
                department_id=department_id,
                new_value={"reason": reason, "requests_moved": moved},
                ip=ip,
            )
        return moved

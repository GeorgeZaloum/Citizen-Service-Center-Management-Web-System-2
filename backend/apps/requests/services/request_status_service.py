from datetime import datetime

from apps.audit.services import AuditService
from apps.requests.models import Request
from apps.requests.repositories import RequestRepository, RequestStatusChangeRepository


class RequestStatusService:
    """The request status machine (FR-PRC-05), shared by the citizen's and the employee's services.

    DRAFT -> NEW (submitted, FR-REQ-04)
    NEW -> IN_PROGRESS (taken, Sprint 4) | CANCELLED (by the citizen, FR-REQ-09)
    IN_PROGRESS -> AWAITING_DOCUMENTS (UC-30) | REJECTED (UC-31) | COMPLETED (UC-32)
    AWAITING_DOCUMENTS -> IN_PROGRESS (documents provided, FR-REQ-08) | REJECTED (UC-31)
    COMPLETED, REJECTED and CANCELLED are final. Any other transition is refused.
    """

    ALLOWED_TRANSITIONS = {
        Request.STATUS_DRAFT: {Request.STATUS_NEW},
        Request.STATUS_NEW: {Request.STATUS_IN_PROGRESS, Request.STATUS_CANCELLED},
        Request.STATUS_IN_PROGRESS: {
            Request.STATUS_AWAITING_DOCUMENTS,
            Request.STATUS_REJECTED,
            Request.STATUS_COMPLETED,
        },
        Request.STATUS_AWAITING_DOCUMENTS: {Request.STATUS_IN_PROGRESS, Request.STATUS_REJECTED},
        Request.STATUS_COMPLETED: set(),
        Request.STATUS_REJECTED: set(),
        Request.STATUS_CANCELLED: set(),
    }

    @staticmethod
    def can_move(request, to_status) -> bool:
        return to_status in RequestStatusService.ALLOWED_TRANSITIONS[request.status]

    @staticmethod
    def move(actor, request, to_status, action, note, ip, extra=None):
        """Change the status, add the step to the request's history and record it, in the caller's transaction."""
        from_status = request.status
        RequestRepository.save(request, status=to_status)
        RequestStatusChangeRepository.create(
            request=request, from_status=from_status, to_status=to_status, changed_by=actor, note=note
        )
        AuditService.log(
            action=action,
            entity_type="request",
            entity_id=request.id,
            actor=actor,
            department_id=request.department_id,
            old_value={"status": from_status},
            new_value={"status": to_status, **({k: _plain(v) for k, v in (extra or {}).items()})},
            ip=ip,
        )
        if Request.STATUS_AWAITING_DOCUMENTS in (from_status, to_status) and to_status in Request.OPEN_STATUSES:
            # The clock stops while the citizen owes documents and resumes when they arrive.
            from .request_deadline_service import RequestDeadlineService

            RequestDeadlineService.refresh_one(request.id)
            request.refresh_from_db(fields=["due_at", "sla_paused_at", "delay_level"])


def _plain(value):
    return value.isoformat() if isinstance(value, datetime) else value

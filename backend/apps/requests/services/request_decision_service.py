from django.db import transaction
from django.utils import timezone

from apps.archive.services import ArchiveService
from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.center_settings.repositories import CenterSettingsRepository
from apps.center_settings.services import WorkingCalendarService
from apps.notifications.models import Notification
from apps.notifications.services import NotificationService
from apps.payments.selectors import is_payment_settled
from apps.payments.services import PaymentService
from apps.requests.models import Request
from apps.requests.repositories import DocumentRequestRepository, RequestRepository
from shared.constants import ROLE_EMPLOYEE
from shared.exceptions import InvalidStateTransition, ValidationFailed
from shared.validators import pdf_problem

from .request_status_service import RequestStatusService

MIN_REJECTION_REASON = 10

DECISION_REQUEST_DOCUMENTS = "REQUEST_DOCUMENTS"
DECISION_REJECT = "REJECT"
DECISION_COMPLETE = "COMPLETE"


class RequestDecisionService:
    """The employee's decisions on a request (UC-30 – UC-32), within RequestStatusService's machine.

    Processing a request of a paid service waits for its confirmed payment (FR-PAY-03): until
    then the employee may only reject it. A rejection refunds a paid fee (FR-PAY-06), and a
    completed or rejected request enters the archive (FR-ARC-01).
    """

    DECISION_TARGETS = {
        DECISION_REQUEST_DOCUMENTS: Request.STATUS_AWAITING_DOCUMENTS,
        DECISION_REJECT: Request.STATUS_REJECTED,
        DECISION_COMPLETE: Request.STATUS_COMPLETED,
    }

    # Decisions that process the request, and so need its fees paid first (FR-PAY-03).
    PROCESSING_DECISIONS = {DECISION_REQUEST_DOCUMENTS, DECISION_COMPLETE}

    @staticmethod
    def allowed_decisions(request, actor):
        """The decisions the screen may offer: only to the employee the request is assigned to."""
        if actor.role != ROLE_EMPLOYEE or request.assigned_to_id != actor.id:
            return []
        paid = is_payment_settled(request)
        return [
            decision
            for decision, target in RequestDecisionService.DECISION_TARGETS.items()
            if RequestStatusService.can_move(request, target)
            and (paid or decision not in RequestDecisionService.PROCESSING_DECISIONS)
        ]

    # ------------------------------------------------------------------ UC-30
    @staticmethod
    def request_documents(*, actor, request, items, reason, ip=None):
        RequestDecisionService._ensure_allowed(actor, request, DECISION_REQUEST_DOCUMENTS, ip)
        return RequestDecisionService._request_documents(actor, request, items, reason.strip(), ip)

    @staticmethod
    @transaction.atomic
    def _request_documents(actor, request, items, reason, ip):
        DocumentRequestRepository.create(request=request, items=items, reason=reason, requested_by=actor)
        RequestStatusService.move(
            actor,
            request,
            Request.STATUS_AWAITING_DOCUMENTS,
            ActivityLog.ACTION_REQUEST_DOCUMENTS_REQUESTED,
            reason,
            ip,
            extra={"items": items},
        )
        NotificationService.notify_citizen(Notification.EVENT_DOCUMENTS_REQUESTED, request, reason=reason)
        return request

    # ------------------------------------------------------------------ UC-31
    @staticmethod
    def reject(*, actor, request, reason, ip=None):
        reason = reason.strip()
        if len(reason) < MIN_REJECTION_REASON:
            raise ValidationFailed(
                details={
                    "reason": [f"A clear rejection reason of at least {MIN_REJECTION_REASON} characters is required."]
                }
            )
        RequestDecisionService._ensure_allowed(actor, request, DECISION_REJECT, ip)
        return RequestDecisionService._close(
            actor,
            request,
            Request.STATUS_REJECTED,
            ActivityLog.ACTION_REQUEST_REJECTED,
            reason,
            ip,
            attrs={"rejection_reason": reason},
            event=Notification.EVENT_REQUEST_REJECTED,
        )

    # ------------------------------------------------------------------ UC-32
    @staticmethod
    def complete(*, actor, request, result_document=None, appointment_at=None, appointment_notes="", ip=None):
        """Completed with the resulting PDF document or with an appointment to collect it."""
        attrs = RequestDecisionService._completion_attrs(result_document, appointment_at, appointment_notes)
        RequestDecisionService._ensure_allowed(actor, request, DECISION_COMPLETE, ip)
        return RequestDecisionService._close(
            actor,
            request,
            Request.STATUS_COMPLETED,
            ActivityLog.ACTION_REQUEST_COMPLETED,
            "",
            ip,
            attrs=attrs,
            result_document=result_document,
            event=Notification.EVENT_REQUEST_COMPLETED,
        )

    @staticmethod
    def _completion_attrs(result_document, appointment_at, appointment_notes):
        if (result_document is None) == (appointment_at is None):
            raise ValidationFailed(
                "Attach the resulting document or set a collection appointment.",
                code="completion_option_required",
                details={"result_document": ["Attach the resulting document or set a collection appointment."]},
            )
        if result_document is not None:
            if problem := pdf_problem(result_document):
                raise ValidationFailed(details={"result_document": [problem]})
            return {}
        RequestDecisionService._check_appointment(appointment_at)
        return {"appointment_at": appointment_at, "appointment_notes": appointment_notes.strip()}

    @staticmethod
    def _check_appointment(appointment_at):
        """UC-32 4b: in the future, inside the working hours (UC-19), on a working day of the calendar."""
        local = timezone.localtime(appointment_at)
        center = CenterSettingsRepository.get()
        errors = []
        if appointment_at <= timezone.now():
            errors.append("The appointment must be in the future.")
        if center and not (center.work_start <= local.time() <= center.work_end):
            errors.append(
                f"The appointment must be within the working hours "
                f"({center.work_start:%H:%M} – {center.work_end:%H:%M})."
            )
        if not WorkingCalendarService.schedule().is_working_day(local.date()):
            # The professor's note: a collection appointment never falls on a weekend or an official holiday.
            errors.append("The appointment falls on a weekly day off or an official holiday.")
        if errors:
            raise ValidationFailed(code="invalid_appointment", details={"appointment_at": errors})

    # ------------------------------------------------------------------ shared
    @staticmethod
    def _ensure_allowed(actor, request, decision, ip):
        """UC-30 4b, UC-31 4b, UC-32 4c, FR-PAY-03: refused outside the transaction, so the attempt
        stays recorded."""
        target = RequestDecisionService.DECISION_TARGETS[decision]
        if decision in RequestDecisionService.allowed_decisions(request, actor):
            return
        AuditService.log(
            action=ActivityLog.ACTION_REQUEST_DECISION_REFUSED,
            entity_type="request",
            entity_id=request.id,
            actor=actor,
            department_id=request.department_id,
            new_value={"decision": decision, "status": request.status, "assigned_to": request.assigned_to_id},
            ip=ip,
        )
        if request.assigned_to_id != actor.id:
            raise InvalidStateTransition(
                "The request is not assigned to you.",
                code="request_not_assigned",
                details={"current_status": request.status},
            )
        if RequestStatusService.can_move(request, target):
            raise InvalidStateTransition(
                "The fees of this request have not been paid yet.",
                code="payment_not_confirmed",
                details={"current_status": request.status},
            )
        raise InvalidStateTransition(
            f"A request in the {request.status} status cannot move to {target}.",
            details={"current_status": request.status, "to_status": target},
        )

    @staticmethod
    @transaction.atomic
    def _close(actor, request, to_status, action, note, ip, *, attrs, event, result_document=None):
        """Rejected and completed requests become read-only (final statuses) and enter the archive."""
        if to_status == Request.STATUS_REJECTED:
            PaymentService.settle_closed_request(actor=actor, request=request, reason="request rejected", ip=ip)
        extra = dict(attrs)
        if result_document is not None:
            RequestRepository.store_result_document(request, result_document)
            extra["result_document"] = True
        RequestRepository.save(request, closed_at=timezone.now(), **attrs)
        RequestStatusService.move(actor, request, to_status, action, note, ip, extra=extra)
        ArchiveService.archive_request(request=request, actor=actor)
        NotificationService.notify_citizen(event, request, reason=note)
        return request

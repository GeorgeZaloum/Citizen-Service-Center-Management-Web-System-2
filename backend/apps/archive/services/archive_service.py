from apps.archive.repositories import ArchivedRequestRepository
from apps.archive.selectors import get_visible_entry
from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.payments.selectors import amount_due, payment_state, payments_of
from apps.requests.repositories import DocumentRequestRepository
from apps.requests.selectors import form_answers
from shared.exceptions import ResourceNotFound


class ArchiveService:
    """The electronic archive of closed requests (FR-ARC-01 – FR-ARC-03)."""

    @staticmethod
    def archive_request(*, request, actor=None):
        """Called in the transaction that completes or rejects a request, after the decision is saved."""
        entry = ArchivedRequestRepository.create(
            request=request,
            department_id=request.department_id,
            reference_number=request.reference_number,
            citizen_name=request.citizen.full_name,
            citizen_national_id=request.citizen.national_id or "",
            service_name=request.service.name,
            final_status=request.status,
            record=ArchiveService.record(request),
            submitted_at=request.submitted_at,
            closed_at=request.closed_at,
        )
        AuditService.log(
            action=ActivityLog.ACTION_REQUEST_ARCHIVED,
            entity_type="request",
            entity_id=request.id,
            actor=actor,
            department_id=request.department_id,
            new_value={"archive_id": entry.id, "final_status": entry.final_status},
        )
        return entry

    @staticmethod
    def record(request) -> dict:
        """The request as it was when it closed: answers, files, documents asked for, decision, payment."""
        decided_by = request.assigned_to
        return {
            "service_version": request.service_version.number,
            "form_answers": [
                {key: answer[key] for key in ("label", "field_type", "value")} for answer in form_answers(request)
            ],
            "attachments": [
                {"id": attachment.id, "name": attachment.name, "uploaded_at": attachment.uploaded_at}
                for attachment in request.attachments.all()
            ],
            "document_requests": [
                {
                    "items": document_request.items,
                    "reason": document_request.reason,
                    "created_at": document_request.created_at,
                    "fulfilled_at": document_request.fulfilled_at,
                }
                for document_request in DocumentRequestRepository.of(request.id)
            ],
            "decision": {
                "rejection_reason": request.rejection_reason,
                "has_result_document": bool(request.result_document),
                "appointment_at": request.appointment_at,
                "appointment_notes": request.appointment_notes,
                "decided_by": {"id": decided_by.id, "full_name": decided_by.full_name} if decided_by else None,
            },
            "payment": {
                "amount": amount_due(request),
                "state": payment_state(request, payments_of(request.id)),
            },
        }

    @staticmethod
    def get_visible_or_404(*, actor, entry_id, ip=None):
        """An entry of another department looks like "not found" and the attempt is recorded."""
        entry = get_visible_entry(actor, entry_id)
        if entry is not None:
            return entry
        if ArchivedRequestRepository.get_by_id(entry_id) is not None:
            AuditService.log_unauthorized(
                actor=actor, entity_type="archived_request", entity_id=entry_id, reason="archive outside scope", ip=ip
            )
        raise ResourceNotFound("Archived request not found.")

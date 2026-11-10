from django.db import transaction

from apps.accounts.repositories import IdentityDocumentRepository
from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.requests.models import InternalNote, Request
from apps.requests.repositories import InternalNoteRepository, RequestAttachmentRepository, RequestRepository
from apps.requests.selectors import get_visible_request
from apps.services.repositories import ServiceVersionRepository
from shared.exceptions import ResourceNotFound, ValidationFailed

from .request_submission_service import RequestSubmissionService

FILE_ATTACHMENT = "attachment"
FILE_ID_CARD = "identity_document"
FILE_RESULT = "result_document"


class RequestService:
    """Opening a request and its files (UC-29, FR-ARC-03) and internal notes (UC-33).

    The decisions that change the status are in RequestDecisionService, the citizen's side in
    RequestSubmissionService.
    """

    # ------------------------------------------------------------------ scope
    @staticmethod
    def get_visible_or_404(*, actor, request_id, ip=None):
        """A request of another department looks like "not found" and the attempt is
        recorded (UC-29 2a)."""
        request = get_visible_request(actor, request_id)
        if request is not None:
            return request
        if RequestRepository.get_by_id(request_id) is not None:
            AuditService.log_unauthorized(
                actor=actor, entity_type="request", entity_id=request_id, reason="request outside scope", ip=ip
            )
        raise ResourceNotFound("Request not found.")

    # ------------------------------------------------------------------ creation (sample data)
    @staticmethod
    @transaction.atomic
    def create_request(*, citizen, service, form_data, submitted_at=None):
        """A submitted request on the current version of a published service, without the citizen's
        checks: sample data for the seed commands and the tests. Citizens use RequestSubmissionService."""
        version = ServiceVersionRepository.get(service.id, service.current_version)
        if version is None:
            raise ValidationFailed("The service has not been published.", code="service_not_published")
        request = RequestRepository.create(
            citizen=citizen,
            service=service,
            service_version=version,
            department_id=service.department_id,
            status=Request.STATUS_DRAFT,
            form_data=form_data,
        )
        return RequestSubmissionService.register_submission(actor=citizen, request=request, submitted_at=submitted_at)

    # ------------------------------------------------------------------ files
    @staticmethod
    def open_file(*, actor, request, kind, key, ip=None):
        """An attachment, a side of the applicant's ID card (FR-VER-02) or the resulting
        document, for staff. The caller already sees the request; every access is recorded."""
        file_field, name = RequestService.file_of(request, kind, key)
        AuditService.log(
            action=ActivityLog.ACTION_REQUEST_FILE_VIEWED,
            entity_type="request",
            entity_id=request.id,
            actor=actor,
            department_id=request.department_id,
            new_value={"file": kind, "key": key},
            ip=ip,
        )
        return file_field, name

    @staticmethod
    def file_of(request, kind, key):
        """The stored file and the download name; its owner opens it through get_own_or_404 (FR-ARC-03)."""
        if kind == FILE_ATTACHMENT:
            attachment = RequestAttachmentRepository.get(request.id, key)
            if attachment is not None:
                return attachment.file_path, f"attachment-{attachment.id}"
        elif kind == FILE_ID_CARD:
            document = IdentityDocumentRepository.get(user_id=request.citizen_id, side=key)
            if document is not None:
                return document.file_path, f"id-card-{key.lower()}"
        elif kind == FILE_RESULT and request.result_document:
            return request.result_document, f"{request.reference_number}-result"
        raise ResourceNotFound("File not found.")

    # ------------------------------------------------------------------ UC-33
    @staticmethod
    @transaction.atomic
    def add_note(*, actor, request, text, ip=None):
        """Visible to the department's staff and the System Administrator only; final once saved."""
        text = text.strip()
        if not text or len(text) > InternalNote.MAX_LENGTH:
            raise ValidationFailed(
                details={"text": [f"The note must contain 1 to {InternalNote.MAX_LENGTH} characters."]}
            )
        note = InternalNoteRepository.create(request=request, author=actor, text=text)
        AuditService.log(
            action=ActivityLog.ACTION_REQUEST_NOTE_ADDED,
            entity_type="request",
            entity_id=request.id,
            actor=actor,
            department_id=request.department_id,
            new_value={"note_id": note.id},
            ip=ip,
        )
        return note

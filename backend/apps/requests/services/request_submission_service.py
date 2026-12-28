from django.db import transaction
from django.utils import timezone

from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.departments.models import Department
from apps.departments.selectors import visible_notice
from apps.notifications.models import Notification
from apps.notifications.services import NotificationService
from apps.payments.selectors import is_payment_settled
from apps.payments.services import PaymentService
from apps.requests.models import Request
from apps.requests.repositories import (
    DocumentRequestRepository,
    RequestAttachmentRepository,
    RequestRepository,
)
from apps.requests.selectors import get_citizen_request
from apps.services.models import Service
from apps.services.repositories import ServiceVersionRepository
from apps.services.selectors import get_catalog_service
from shared.exceptions import BusinessRuleViolation, InvalidStateTransition, ResourceNotFound, ValidationFailed
from shared.validators import attachment_problem

from .request_deadline_service import RequestDeadlineService
from .request_form_service import RequestFormService
from .request_status_service import RequestStatusService

ACTION_EDIT = "EDIT"
ACTION_SUBMIT = "SUBMIT"
ACTION_DELETE = "DELETE"
ACTION_PAY = "PAY"
ACTION_CANCEL = "CANCEL"
ACTION_PROVIDE_DOCUMENTS = "PROVIDE_DOCUMENTS"
ACTION_RATE = "RATE"
ACTION_COMPLAIN = "COMPLAIN"

# The additional documents an employee asks for (UC-30) have no definition of their own:
# the widest limits of the service builder apply (FR-SRV-03).
ADDITIONAL_DOCUMENT_TYPES = ["PDF", "JPG", "PNG"]
ADDITIONAL_DOCUMENT_MAX_MB = 10


class RequestSubmissionService:
    """The citizen's side of a request (FR-REQ-01 – FR-REQ-09).

    The citizen fills the form and uploads the documents into a draft (FR-REQ-06), reviews it
    (FR-REQ-03) and submits it: it then gets its reference number (FR-REQ-04) and reaches the
    department that owns the service (FR-REQ-05).
    """

    # ------------------------------------------------------------------ scope
    @staticmethod
    def get_own_or_404(*, citizen, request_id, ip=None):
        """Another citizen's request looks like "not found" and the attempt is recorded."""
        request = get_citizen_request(citizen, request_id)
        if request is not None:
            return request
        if RequestRepository.get_by_id(request_id) is not None:
            AuditService.log_unauthorized(
                actor=citizen, entity_type="request", entity_id=request_id, reason="request of another citizen", ip=ip
            )
        raise ResourceNotFound("Request not found.")

    @staticmethod
    def allowed_actions(request):
        """What the citizen's screen may offer now."""
        if request.status == Request.STATUS_DRAFT:
            return [ACTION_EDIT, ACTION_SUBMIT, ACTION_DELETE]
        actions = []
        if request.is_open and not is_payment_settled(request):
            actions.append(ACTION_PAY)
        if RequestStatusService.can_move(request, Request.STATUS_CANCELLED):
            actions.append(ACTION_CANCEL)
        if request.status == Request.STATUS_AWAITING_DOCUMENTS:
            actions.append(ACTION_PROVIDE_DOCUMENTS)
        # Sprint 5: a completed request is rated once (FR-FBK-01, 02); any submitted request may be complained about.
        if request.status == Request.STATUS_COMPLETED and not hasattr(request, "rating"):
            actions.append(ACTION_RATE)
        actions.append(ACTION_COMPLAIN)
        return actions

    # ------------------------------------------------------------------ FR-REQ-06 drafts
    @staticmethod
    @transaction.atomic
    def create_draft(*, citizen, service_id, form_data, ip=None):
        """A draft on the newest version of a service open for applications (UC-28 Apply)."""
        service = get_catalog_service(service_id)
        if service is None:
            raise ResourceNotFound("The service is not available for applications.", code="service_unavailable")
        version = ServiceVersionRepository.get(service.id, service.current_version)
        request = RequestRepository.create(
            citizen=citizen,
            service=service,
            service_version=version,
            department_id=service.department_id,
            status=Request.STATUS_DRAFT,
            form_data=RequestFormService.clean(version.definition, form_data, complete=False),
        )
        AuditService.log(
            action=ActivityLog.ACTION_REQUEST_DRAFT_CREATED,
            entity_type="request",
            entity_id=request.id,
            actor=citizen,
            department_id=request.department_id,
            new_value={"service_id": service.id, "version": version.number},
            ip=ip,
        )
        return request

    @staticmethod
    def update_draft(*, request, form_data):
        """The answers given replace the saved ones; an empty answer removes it. Nothing is required yet."""
        RequestSubmissionService._ensure_draft(request)
        merged = {**request.form_data, **form_data}
        cleaned = RequestFormService.clean(request.service_version.definition, merged, complete=False)
        return RequestRepository.save(request, form_data=cleaned)

    @staticmethod
    @transaction.atomic
    def delete_draft(*, citizen, request, ip=None):
        RequestSubmissionService._ensure_draft(request)
        for attachment in request.attachments.all():
            RequestAttachmentRepository.delete(attachment)
        AuditService.log(
            action=ActivityLog.ACTION_REQUEST_DRAFT_DELETED,
            entity_type="request",
            entity_id=request.id,
            actor=citizen,
            department_id=request.department_id,
            old_value={"service_id": request.service_id},
            ip=ip,
        )
        RequestRepository.delete(request)

    # ------------------------------------------------------------------ FR-REQ-02 uploads
    @staticmethod
    def upload_attachment(*, request, requirement_id, file):
        """The document answering one required attachment, checked by content and size; a new upload replaces it."""
        RequestSubmissionService._ensure_draft(request)
        requirement = _requirement(request.service_version.definition, requirement_id)
        if requirement is None:
            raise ValidationFailed(
                "The service does not ask for this document.",
                code="unknown_requirement",
                details={"requirement_id": ["The service does not ask for this document."]},
            )
        if problem := attachment_problem(file, requirement["allowed_types"], requirement["max_size_mb"]):
            raise ValidationFailed(problem, code="invalid_attachment", details={"file": [problem]})
        return RequestSubmissionService._replace(
            RequestAttachmentRepository.for_requirement(request.id, requirement_id),
            request=request,
            name=requirement["name"],
            file_path=file,
            requirement_id=requirement_id,
        )

    @staticmethod
    def remove_attachment(*, request, attachment_id):
        RequestSubmissionService._ensure_draft(request)
        attachment = RequestAttachmentRepository.get(request.id, attachment_id)
        if attachment is None:
            raise ResourceNotFound("File not found.")
        RequestAttachmentRepository.delete(attachment)

    @staticmethod
    @transaction.atomic
    def _replace(previous, **attrs):
        if previous is not None:
            RequestAttachmentRepository.delete(previous)
        return RequestAttachmentRepository.create(**attrs)

    # ------------------------------------------------------------------ FR-REQ-03 review
    @staticmethod
    def missing_items(request):
        """What still stops the draft from being submitted: required answers and documents."""
        definition = request.service_version.definition
        uploaded = {attachment.requirement_id for attachment in request.attachments.all()}
        return {
            "fields": RequestFormService.missing_fields(definition, request.form_data),
            "attachments": [
                item["id"]
                for item in definition.get("required_attachments", [])
                if item["is_required"] and item["id"] not in uploaded
            ],
        }

    # ------------------------------------------------------------------ FR-REQ-04, FR-REQ-05 submission
    @staticmethod
    def submit(*, citizen, request, ip=None):
        RequestSubmissionService._ensure_draft(request)
        service = request.service
        if service.status != Service.STATUS_ACTIVE or service.department.status != Department.STATUS_ACTIVE:
            notice = visible_notice(service.department)
            raise BusinessRuleViolation(
                "The service is not available for applications at the moment.",
                code="service_unavailable",
                details={"notice": {"title": notice.title, "message": notice.message}} if notice else None,
            )
        if service.current_version != request.service_version.number:
            RequestSubmissionService._rebase(request, service)
            raise BusinessRuleViolation(
                "The service changed since the draft was saved. Review the request and submit it again.",
                code="service_version_changed",
            )
        RequestSubmissionService._ensure_complete(request)
        submitted = RequestSubmissionService.register_submission(actor=citizen, request=request, ip=ip)
        NotificationService.notify_citizen(Notification.EVENT_REQUEST_SUBMITTED, submitted)
        return submitted

    @staticmethod
    @transaction.atomic
    def register_submission(*, actor, request, submitted_at=None, ip=None):
        """The draft becomes a NEW request with its reference number, in the department that owns the service."""
        submitted_at = submitted_at or timezone.now()
        definition = request.service_version.definition
        RequestRepository.save(
            request,
            submitted_at=submitted_at,
            department_id=request.service.department_id,
        )
        RequestRepository.assign_reference_number(request)
        RequestStatusService.move(
            actor,
            request,
            Request.STATUS_NEW,
            ActivityLog.ACTION_REQUEST_CREATED,
            "",
            ip,
            extra={
                "reference_number": request.reference_number,
                "service_id": request.service_id,
                "version": request.service_version.number,
                "amount_due": definition.get("fee", 0) + definition.get("stamp_value", 0),
            },
        )
        # The due date in working time of the center's calendar (counted from payment for a paid service).
        RequestDeadlineService.refresh_one(request.id)
        request.refresh_from_db(fields=["due_at", "sla_paused_at"])
        return request

    @staticmethod
    def _ensure_complete(request):
        """Every required answer valid and every required document uploaded, reported together."""
        errors = {}
        try:
            RequestFormService.clean(request.service_version.definition, request.form_data, complete=True)
        except ValidationFailed as error:
            errors.update(error.details)
        missing = RequestSubmissionService.missing_items(request)["attachments"]
        if missing:
            errors["attachments"] = {str(item): ["This document is required."] for item in missing}
        if errors:
            raise ValidationFailed("The request is not complete.", code="request_incomplete", details=errors)

    @staticmethod
    @transaction.atomic
    def _rebase(request, service):
        """Move the draft to the newest version: answers and documents that no longer fit are dropped."""
        version = ServiceVersionRepository.get(service.id, service.current_version)
        definition = version.definition
        form_data = RequestFormService.valid_answers(definition, request.form_data)
        for attachment in request.attachments.all():
            requirement = _requirement(definition, attachment.requirement_id)
            if requirement is None or _stored_file_problem(attachment, requirement):
                RequestAttachmentRepository.delete(attachment)
        RequestRepository.save(request, service_version=version, form_data=form_data)

    # ------------------------------------------------------------------ FR-REQ-09 cancellation
    @staticmethod
    def cancel(*, citizen, request, reason="", ip=None):
        """Before processing starts only; an open payment page is closed and a paid fee refunded."""
        return RequestSubmissionService._cancel(citizen, request.id, reason.strip(), ip)

    @staticmethod
    @transaction.atomic
    def _cancel(citizen, request_id, reason, ip):
        """Locked, so an employee taking the request at this moment cannot be overtaken (UC-39 4a)."""
        request = RequestRepository.lock(request_id)
        if not RequestStatusService.can_move(request, Request.STATUS_CANCELLED):
            raise InvalidStateTransition(
                "Only a request whose processing has not started can be cancelled.",
                code="request_not_cancellable",
                details={"current_status": request.status},
            )
        PaymentService.settle_closed_request(actor=citizen, request=request, reason="request cancelled", ip=ip)
        RequestRepository.save(request, closed_at=timezone.now())
        RequestStatusService.move(
            citizen, request, Request.STATUS_CANCELLED, ActivityLog.ACTION_REQUEST_CANCELLED, reason, ip
        )
        NotificationService.notify_citizen(Notification.EVENT_REQUEST_CANCELLED, request, reason=reason)
        return request

    # ------------------------------------------------------------------ FR-REQ-08 missing documents
    @staticmethod
    def upload_requested_document(*, request, document_request_id, item_index, file):
        """One of the documents the employee asked for (UC-30), on the same request; a new upload replaces it."""
        document_request = RequestSubmissionService._open_document_request(request, document_request_id)
        if item_index >= len(document_request.items):
            raise ValidationFailed(details={"item_index": ["The employee did not ask for this document."]})
        if problem := attachment_problem(file, ADDITIONAL_DOCUMENT_TYPES, ADDITIONAL_DOCUMENT_MAX_MB):
            raise ValidationFailed(problem, code="invalid_attachment", details={"file": [problem]})
        return RequestSubmissionService._replace(
            RequestAttachmentRepository.for_item(document_request.id, item_index),
            request=request,
            name=document_request.items[item_index]["name"],
            file_path=file,
            document_request=document_request,
            item_index=item_index,
        )

    @staticmethod
    def provide_documents(*, citizen, request, document_request_id, ip=None):
        """When every document asked for is uploaded, the request goes back to the employee (IN_PROGRESS)."""
        document_request = RequestSubmissionService._open_document_request(request, document_request_id)
        uploaded = {file.item_index for file in document_request.files.all()}
        missing = [index for index in range(len(document_request.items)) if index not in uploaded]
        if missing:
            raise ValidationFailed(
                "Upload every document the employee asked for.",
                code="missing_documents",
                details={"items": {str(index): ["Upload this document."] for index in missing}},
            )
        return RequestSubmissionService._provide(citizen, request, document_request, ip)

    @staticmethod
    @transaction.atomic
    def _provide(citizen, request, document_request, ip):
        DocumentRequestRepository.save(document_request, fulfilled_at=timezone.now())
        RequestStatusService.move(
            citizen,
            request,
            Request.STATUS_IN_PROGRESS,
            ActivityLog.ACTION_REQUEST_DOCUMENTS_PROVIDED,
            "",
            ip,
            extra={"document_request_id": document_request.id},
        )
        return request

    @staticmethod
    def _open_document_request(request, document_request_id):
        if request.status != Request.STATUS_AWAITING_DOCUMENTS:
            raise InvalidStateTransition(
                "No documents are being awaited for this request.",
                code="documents_not_requested",
                details={"current_status": request.status},
            )
        document_request = DocumentRequestRepository.get(request.id, document_request_id)
        if document_request is None:
            raise ResourceNotFound("Document request not found.")
        if document_request.fulfilled_at is not None:
            raise BusinessRuleViolation("These documents were already provided.", code="documents_already_provided")
        return document_request

    # ------------------------------------------------------------------ shared
    @staticmethod
    def _ensure_draft(request):
        if request.status != Request.STATUS_DRAFT:
            raise InvalidStateTransition(
                "A submitted request cannot be changed.",
                code="request_not_draft",
                details={"current_status": request.status},
            )


def _requirement(definition, requirement_id):
    return next((item for item in definition.get("required_attachments", []) if item["id"] == requirement_id), None)


def _stored_file_problem(attachment, requirement):
    with attachment.file_path.open("rb") as stored:
        return attachment_problem(stored, requirement["allowed_types"], requirement["max_size_mb"])

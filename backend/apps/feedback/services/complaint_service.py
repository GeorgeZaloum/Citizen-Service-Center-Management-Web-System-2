from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.feedback.models import Complaint
from apps.feedback.repositories import ComplaintRepository
from apps.feedback.selectors import (
    active_complaint,
    can_handle,
    citizen_complaints,
    complaint_subjects,
    complaints_visible_to,
    department_managers,
    system_admins,
)
from apps.notifications.models import Notification
from apps.notifications.services import NotificationService, TemplateService
from apps.requests.models import Request
from apps.requests.services import RequestSubmissionService
from shared.exceptions import BusinessRuleViolation, PermissionDeniedDomain, ResourceNotFound, ValidationFailed


class ComplaintService:
    """Complaints (FR-CMP-01 – FR-CMP-06, UC-56 – UC-59).

    The scope is checked before any change and outside the transaction, so a rejected attempt
    stays in the activity log.
    """

    # ------------------------------------------------------------------ UC-56 the citizen
    @staticmethod
    def own_submitted_request(*, citizen, request_id, ip=None):
        """UC-56 2a: a draft or another citizen's request looks like "not found" and is recorded."""
        request = RequestSubmissionService.get_own_or_404(citizen=citizen, request_id=request_id, ip=ip)
        if request.status == Request.STATUS_DRAFT:
            AuditService.log_unauthorized(
                actor=citizen, entity_type="request", entity_id=request.id, reason="complaint on a draft", ip=ip
            )
            raise ResourceNotFound("Request not found.")
        return request

    @staticmethod
    def options(*, citizen, request_id, ip=None) -> dict:
        """UC-56 step 2: the subjects available for this request and any complaint still being handled."""
        request = ComplaintService.own_submitted_request(citizen=citizen, request_id=request_id, ip=ip)
        available = complaint_subjects(request)
        subjects = []
        for subject_type, _label in Complaint.SUBJECT_CHOICES:
            active = active_complaint(request.id, subject_type)
            subjects.append(
                {
                    "subject_type": subject_type,
                    "available": subject_type in available and active is None,
                    "active_complaint": active,
                }
            )
        return {"request": request, "subjects": subjects}

    @staticmethod
    def submit(*, citizen, request_id, subject_type, text, ip=None) -> Complaint:
        request = ComplaintService.own_submitted_request(citizen=citizen, request_id=request_id, ip=ip)
        text = (text or "").strip()
        subjects = complaint_subjects(request)
        errors = {}
        if not subject_type:
            errors["subject_type"] = ["This field is required."]
        elif subject_type not in subjects:
            errors["subject_type"] = ["This subject is not available for this request."]
        if not Complaint.TEXT_MIN <= len(text) <= Complaint.TEXT_MAX:
            errors["text"] = [f"The complaint must contain {Complaint.TEXT_MIN} to {Complaint.TEXT_MAX} characters."]
        if errors:
            raise ValidationFailed(code="invalid_complaint", details=errors)
        ComplaintService._ensure_none_active(request.id, subject_type)
        route = subjects[subject_type]
        try:
            with transaction.atomic():
                complaint = ComplaintRepository.create(
                    request=request,
                    citizen=citizen,
                    department_id=request.department_id,
                    subject_type=subject_type,
                    subject_user=route["subject_user"],
                    routed_to=route["routed_to"],
                    text=text,
                )
                AuditService.log(
                    action=ActivityLog.ACTION_COMPLAINT_SUBMITTED,
                    entity_type="complaint",
                    entity_id=complaint.id,
                    actor=citizen,
                    department_id=request.department_id,
                    new_value={
                        "number": complaint.number,
                        "request": request.reference_number,
                        "subject_type": subject_type,
                        "routed_to": complaint.routed_to,
                    },
                    ip=ip,
                )
                ComplaintService._notify_handlers(complaint)
        except IntegrityError:
            # Submitted twice at the same moment (UC-56 4b).
            ComplaintService._ensure_none_active(request.id, subject_type)
            raise
        return complaint

    @staticmethod
    def _ensure_none_active(request_id, subject_type):
        """UC-56 4b."""
        active = active_complaint(request_id, subject_type)
        if active is not None:
            raise BusinessRuleViolation(
                "A complaint on this request for the same subject is still being handled.",
                code="complaint_already_open",
                details={"complaint_id": active.id, "number": active.number, "status": active.status},
            )

    @staticmethod
    def _notify_handlers(complaint):
        """The handlers learn of it inside the system; the person complained about never does."""
        if complaint.routed_to == Complaint.LEVEL_DEPT_MANAGER:
            handlers = department_managers(complaint.department_id).exclude(id=complaint.subject_user_id)
        else:
            handlers = system_admins()
        NotificationService.notify_in_system(
            list(handlers),
            complaint.request,
            Notification.EVENT_COMPLAINT_RECEIVED,
            f"شكوى جديدة {complaint.number}",
            f"وصلت شكوى جديدة على الطلب {complaint.request.reference_number} بانتظار المراجعة.",
        )

    # ------------------------------------------------------------------ UC-57 the citizen's complaints
    @staticmethod
    def get_own_or_404(*, citizen, complaint_id, ip=None) -> Complaint:
        complaint = citizen_complaints(citizen).filter(id=complaint_id).first()
        if complaint is not None:
            return complaint
        ComplaintService._record_if_exists(citizen, complaint_id, "complaint of another citizen", ip)
        raise ResourceNotFound("Complaint not found.")

    # ------------------------------------------------------------------ UC-58, UC-59 the managers
    @staticmethod
    def get_visible_or_404(*, actor, complaint_id, ip=None) -> Complaint:
        """UC-58 2a: the subject of a complaint, or a manager of another department, gets "not found"."""
        complaint = complaints_visible_to(actor).filter(id=complaint_id).first()
        if complaint is not None:
            return complaint
        ComplaintService._record_if_exists(actor, complaint_id, "complaint outside scope", ip)
        raise ResourceNotFound("Complaint not found.")

    @staticmethod
    def open(*, actor, complaint_id, ip=None) -> Complaint:
        """UC-58 step 2: the handler opening an OPEN complaint moves it to IN_REVIEW.

        The System Administrator viewing a complaint routed to a Department Manager changes
        nothing (UC-59).
        """
        complaint = ComplaintService.get_visible_or_404(actor=actor, complaint_id=complaint_id, ip=ip)
        if complaint.status != Complaint.STATUS_OPEN or not can_handle(actor, complaint):
            return complaint
        with transaction.atomic():
            locked = ComplaintRepository.lock(complaint.id)
            if locked.status == Complaint.STATUS_OPEN:
                ComplaintRepository.save(locked, status=Complaint.STATUS_IN_REVIEW)
                AuditService.log(
                    action=ActivityLog.ACTION_COMPLAINT_REVIEW_STARTED,
                    entity_type="complaint",
                    entity_id=complaint.id,
                    actor=actor,
                    department_id=complaint.department_id,
                    old_value={"status": Complaint.STATUS_OPEN},
                    new_value={"status": Complaint.STATUS_IN_REVIEW},
                    ip=ip,
                )
        return ComplaintService.get_visible_or_404(actor=actor, complaint_id=complaint_id, ip=ip)

    @staticmethod
    def close(*, actor, complaint_id, action, ip=None) -> Complaint:
        complaint = ComplaintService.get_visible_or_404(actor=actor, complaint_id=complaint_id, ip=ip)
        if not can_handle(actor, complaint):
            AuditService.log_unauthorized(
                actor=actor,
                entity_type="complaint",
                entity_id=complaint.id,
                reason="complaint routed to another level",
                ip=ip,
            )
            raise PermissionDeniedDomain(
                "Only the level the complaint is routed to records the action.", code="complaint_view_only"
            )
        action = (action or "").strip()
        if not Complaint.ACTION_MIN <= len(action) <= Complaint.ACTION_MAX:
            raise ValidationFailed(
                code="invalid_complaint_action",
                details={
                    "action": [
                        f"The action taken must contain {Complaint.ACTION_MIN} to {Complaint.ACTION_MAX} characters."
                    ]
                },
            )
        with transaction.atomic():
            locked = ComplaintRepository.lock(complaint.id)
            if locked.is_closed:
                # UC-58 4b: another manager of the department closed it in the meantime.
                raise BusinessRuleViolation(
                    "The complaint is already closed.",
                    code="complaint_already_closed",
                    details={"action_taken": locked.action_taken, "closed_at": locked.closed_at},
                )
            before = locked.status
            ComplaintRepository.save(
                locked,
                status=Complaint.STATUS_CLOSED,
                action_taken=action,
                handled_by=actor,
                closed_at=timezone.now(),
            )
            AuditService.log(
                action=ActivityLog.ACTION_COMPLAINT_CLOSED,
                entity_type="complaint",
                entity_id=complaint.id,
                actor=actor,
                department_id=complaint.department_id,
                old_value={"status": before},
                new_value={"status": Complaint.STATUS_CLOSED, "action_taken": action},
                ip=ip,
            )
            transaction.on_commit(lambda: ComplaintService._notify_citizen(complaint.id), robust=True)
        return ComplaintService.get_visible_or_404(actor=actor, complaint_id=complaint_id, ip=ip)

    @staticmethod
    def _notify_citizen(complaint_id):
        """FR-CMP-05: by email and inside the system; a failed email does not reopen it (UC-51 rule)."""
        complaint = ComplaintRepository.get_by_id(complaint_id)
        request = complaint.request
        subject, body = TemplateService.render(
            Notification.EVENT_COMPLAINT_CLOSED,
            {
                "citizen_name": complaint.citizen.full_name,
                "complaint_number": complaint.number,
                "reference_number": request.reference_number,
                "service_name": request.service.name,
                "action": complaint.action_taken,
            },
        )
        NotificationService.deliver(complaint.citizen, request, Notification.EVENT_COMPLAINT_CLOSED, subject, body)

    @staticmethod
    def _record_if_exists(actor, complaint_id, reason, ip):
        if ComplaintRepository.get_by_id(complaint_id) is not None:
            AuditService.log_unauthorized(
                actor=actor, entity_type="complaint", entity_id=complaint_id, reason=reason, ip=ip
            )

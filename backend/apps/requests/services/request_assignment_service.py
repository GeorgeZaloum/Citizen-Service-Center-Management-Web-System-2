from django.db import transaction

from apps.accounts.repositories import UserRepository
from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.notifications.models import Notification
from apps.notifications.services import NotificationService
from apps.payments.selectors import is_payment_settled
from apps.requests.models import Request
from apps.requests.repositories import RequestRepository
from apps.requests.selectors import assignable_employees, open_requests_of
from shared.constants import ACCOUNT_ACTIVE, ROLE_DEPT_MANAGER, ROLE_EMPLOYEE
from shared.exceptions import BusinessRuleViolation, InvalidStateTransition, ResourceNotFound, ValidationFailed

from .request_service import RequestService
from .request_status_service import RequestStatusService

ACTION_TAKE = "TAKE"
ACTION_REASSIGN = "REASSIGN"


class RequestAssignmentService:
    """Who holds a request (UC-45, UC-47): taking it in one locked transaction, so two employees
    cannot both hold it, moving it within the department, and releasing it when its employee
    leaves. Refusals are recorded after the transaction, so the entry stays."""

    @staticmethod
    def allowed_actions(request, actor) -> list[str]:
        if not request.is_open:
            return []
        settled = is_payment_settled(request)
        if actor.role == ROLE_EMPLOYEE and request.assigned_to_id is None and settled:
            return [ACTION_TAKE]
        if actor.role == ROLE_DEPT_MANAGER and (settled or request.status != Request.STATUS_NEW):
            return [ACTION_REASSIGN]
        return []

    # ------------------------------------------------------------------ UC-45
    @staticmethod
    def take(*, actor, request_id, ip=None):
        RequestService.get_visible_or_404(actor=actor, request_id=request_id, ip=ip)
        with transaction.atomic():
            request = RequestRepository.lock(request_id)
            problem = RequestAssignmentService._take_problem(request)
            if problem is None:
                RequestAssignmentService._hold(
                    actor, request, ActivityLog.ACTION_REQUEST_TAKEN, ip, {"assigned_to": actor.id}
                )
        if problem is not None:
            RequestAssignmentService._refuse_take(actor, request, problem, ip)
        return request

    @staticmethod
    def _take_problem(request):
        if not request.is_open:
            return InvalidStateTransition(
                "The request is no longer open.", code="request_not_open", details={"current_status": request.status}
            )
        if request.assigned_to_id is not None:
            return BusinessRuleViolation(
                "The request is already assigned to another employee.", code="request_already_assigned"
            )
        if not is_payment_settled(request):
            return BusinessRuleViolation(
                "The fees of this request have not been paid yet.", code="payment_not_confirmed"
            )
        return None

    @staticmethod
    def _refuse_take(actor, request, problem, ip):
        if problem.code == "payment_not_confirmed":
            AuditService.log(
                action=ActivityLog.ACTION_REQUEST_TAKE_REFUSED,
                entity_type="request",
                entity_id=request.id,
                actor=actor,
                department_id=request.department_id,
                new_value={"reason": problem.code},
                ip=ip,
            )
        raise problem

    @staticmethod
    def _hold(actor, request, action, ip, extra, note=""):
        """A new request moves to In Progress and its citizen is told; an open one keeps its status."""
        RequestRepository.save(request, assigned_to=extra.get("assigned_to_user", actor))
        values = {key: value for key, value in extra.items() if key != "assigned_to_user"}
        if request.status == Request.STATUS_NEW:
            RequestStatusService.move(actor, request, Request.STATUS_IN_PROGRESS, action, note, ip, extra=values)
            NotificationService.notify_citizen(Notification.EVENT_REQUEST_TAKEN, request)
        else:
            AuditService.log(
                action=action,
                entity_type="request",
                entity_id=request.id,
                actor=actor,
                department_id=request.department_id,
                new_value=values,
                ip=ip,
            )

    # ------------------------------------------------------------------ UC-47
    @staticmethod
    def employees_for(*, actor, request_id, ip=None):
        request = RequestService.get_visible_or_404(actor=actor, request_id=request_id, ip=ip)
        return request, assignable_employees(request)

    @staticmethod
    def reassign(*, actor, request_id, employee_id, reason, ip=None):
        RequestService.get_visible_or_404(actor=actor, request_id=request_id, ip=ip)
        reason = reason.strip()
        if not reason:
            raise ValidationFailed(details={"reason": ["The reason for reassigning is required."]})
        with transaction.atomic():
            request = RequestRepository.lock(request_id)
            employee = UserRepository.get_by_id(employee_id)
            problem = RequestAssignmentService._reassign_problem(actor, request, employee)
            if problem is None:
                RequestAssignmentService._move_to(actor, request, employee, reason, ip)
        if problem is not None:
            if problem.code == "not_found":
                AuditService.log_unauthorized(
                    actor=actor,
                    entity_type="request",
                    entity_id=request.id,
                    reason="reassign to an employee outside the department",
                    ip=ip,
                )
            raise problem
        return request

    @staticmethod
    def _reassign_problem(actor, request, employee):
        valid = (
            employee is not None
            and employee.role == ROLE_EMPLOYEE
            and employee.status == ACCOUNT_ACTIVE
            and employee.department_id == request.department_id
        )
        if not valid:
            return ResourceNotFound("Employee not found in the department.")
        if not request.is_open:
            return InvalidStateTransition(
                "The request is no longer open.", code="request_not_open", details={"current_status": request.status}
            )
        if request.assigned_to_id == employee.id:
            return ValidationFailed(details={"employee_id": ["The request is already assigned to this employee."]})
        if request.status == Request.STATUS_NEW and not is_payment_settled(request):
            return BusinessRuleViolation(
                "The fees of this request have not been paid yet.", code="payment_not_confirmed"
            )
        return None

    @staticmethod
    def _move_to(actor, request, employee, reason, ip):
        previous = request.assigned_to
        extra = {
            "assigned_to_user": employee,
            "assigned_to": employee.id,
            "previous": previous.id if previous else None,
            "reason": reason,
        }
        RequestAssignmentService._hold(actor, request, ActivityLog.ACTION_REQUEST_REASSIGNED, ip, extra)
        people = [employee, *([previous] if previous else [])]
        NotificationService.notify_in_system(
            people,
            request,
            Notification.EVENT_REQUEST_REASSIGNED,
            f"إعادة إسناد الطلب {request.reference_number}",
            f"أُعيد إسناد الطلب {request.reference_number} إلى {employee.full_name}.\nالسبب: {reason}",
        )

    # ------------------------------------------------------------------ UC-16, UC-17
    @staticmethod
    def release_open_requests(*, actor, employee, department_id, ip=None) -> int:
        """Called in the transaction that deactivates or transfers an employee: the requests go
        back to the department's unassigned list and keep their status."""
        released = 0
        for request in open_requests_of(employee, department_id):
            RequestRepository.save(request, assigned_to=None)
            AuditService.log(
                action=ActivityLog.ACTION_REQUEST_RELEASED,
                entity_type="request",
                entity_id=request.id,
                actor=actor,
                department_id=request.department_id,
                old_value={"assigned_to": employee.id},
                new_value={"assigned_to": None},
                ip=ip,
            )
            released += 1
        return released

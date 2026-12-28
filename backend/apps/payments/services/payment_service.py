from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.payments.clients import EVENT_FAILED, EVENT_IGNORED, EVENT_PAID, get_payment_gateway
from apps.payments.models import Payment
from apps.payments.repositories import PaymentRepository
from apps.payments.selectors import STATE_NOT_REQUIRED, STATE_PAID, amount_due, get_citizen_payment, payment_state
from shared.exceptions import BusinessRuleViolation, InvalidStateTransition, ResourceNotFound, ValidationFailed


class PaymentService:
    """Paying the fees of a request through the PaymentGateway (FR-PAY-01 – FR-PAY-06).

    A payment is accepted only from a gateway notification whose signature is verified
    (FR-PAY-02); the citizen returning from the payment page proves nothing.
    """

    # ------------------------------------------------------------------ FR-PAY-01
    @staticmethod
    def start_checkout(*, actor, request, ip=None) -> Payment:
        """The payment page of a submitted request, reused while it is open."""
        PaymentService._ensure_payable(request)
        pending = PaymentRepository.pending_for(request.id)
        if pending is not None:
            if pending.checkout_expires_at and pending.checkout_expires_at > timezone.now():
                return pending
            PaymentService._fail(pending, "The payment page expired.")
        return PaymentService._open_checkout(actor, request, ip)

    @staticmethod
    def _ensure_payable(request):
        if request.status not in request.OPEN_STATUSES:
            raise InvalidStateTransition(
                "Only a submitted request that is still open can be paid.",
                code="request_not_payable",
                details={"current_status": request.status},
            )
        state = payment_state(request)
        if state == STATE_NOT_REQUIRED:
            raise BusinessRuleViolation("The service is free.", code="payment_not_required")
        if state == STATE_PAID:
            raise BusinessRuleViolation("The fees of this request are already paid.", code="already_paid")

    @staticmethod
    @transaction.atomic
    def _open_checkout(actor, request, ip):
        """The row is written first so its id travels to the gateway; a gateway failure rolls it back."""
        gateway = get_payment_gateway()
        payment = PaymentRepository.create(
            request=request,
            department_id=request.department_id,
            citizen=request.citizen,
            amount=amount_due(request),
            gateway=gateway.name,
        )
        return_url = f"{settings.FRONTEND_BASE_URL}/citizen/requests/{request.id}"
        session = gateway.create_checkout(
            payment=payment,
            description=f"{request.service.name} – {request.reference_number}",
            success_url=f"{return_url}?payment=success",
            cancel_url=f"{return_url}?payment=cancelled",
        )
        PaymentRepository.save(
            payment,
            checkout_session_id=session.session_id,
            checkout_url=session.url,
            checkout_expires_at=session.expires_at,
        )
        PaymentService._log(ActivityLog.ACTION_PAYMENT_STARTED, payment, actor=actor, ip=ip)
        return payment

    # ------------------------------------------------------------------ FR-PAY-02
    @staticmethod
    def handle_notification(*, payload, signature, ip=None):
        """A forged notification is refused and recorded; an unknown or irrelevant one is ignored."""
        gateway = get_payment_gateway()
        try:
            event = gateway.parse_event(payload=payload, signature=signature)
        except ValidationFailed:
            AuditService.log(
                action=ActivityLog.ACTION_PAYMENT_WEBHOOK_REJECTED,
                entity_type="payment",
                new_value={"reason": "invalid signature"},
                ip=ip,
            )
            raise
        if event.kind == EVENT_IGNORED:
            return None
        return PaymentService._apply(event, gateway)

    @staticmethod
    @transaction.atomic
    def _apply(event, gateway):
        payment = PaymentRepository.lock_by_session(event.session_id)
        if payment is None:
            return None
        if event.kind == EVENT_FAILED:
            if payment.status == Payment.STATUS_PENDING:
                PaymentService._fail(payment, event.reason)
            return payment
        if event.kind == EVENT_PAID and payment.status in (Payment.STATUS_PENDING, Payment.STATUS_FAILED):
            PaymentService._succeed(payment, event.gateway_payment_id, gateway)
        return payment

    @staticmethod
    def _succeed(payment, gateway_payment_id, gateway):
        """A payment for a request that is no longer open, or already paid, is returned at once."""
        request = payment.request
        already_paid = PaymentRepository.succeeded_for(request.id) is not None
        now = timezone.now()
        PaymentRepository.save(payment, gateway_payment_id=gateway_payment_id, paid_at=now, failure_reason="")
        PaymentRepository.assign_receipt_number(payment)
        if already_paid or not request.is_open:
            PaymentService._return(payment, gateway, "The request was no longer awaiting this payment.")
            return
        PaymentRepository.save(payment, status=Payment.STATUS_SUCCEEDED)
        PaymentService._log(ActivityLog.ACTION_PAYMENT_SUCCEEDED, payment)
        # The due date starts counting now that the department may work on the request (FR-PAY-03).
        # Imported here: requests already depends on payments.
        from apps.requests.services import RequestDeadlineService

        RequestDeadlineService.refresh_one(request.id)

    @staticmethod
    def _fail(payment, reason):
        PaymentRepository.save(payment, status=Payment.STATUS_FAILED, failure_reason=reason)
        PaymentService._log(ActivityLog.ACTION_PAYMENT_FAILED, payment, extra={"reason": reason})

    # ------------------------------------------------------------------ FR-PAY-06
    @staticmethod
    def settle_closed_request(*, actor, request, reason, ip=None):
        """Called inside the transaction that rejects or cancels a request: an open payment page
        is closed and a succeeded payment is refunded. A gateway failure rolls the whole change back."""
        gateway = get_payment_gateway()
        pending = PaymentRepository.pending_for(request.id)
        if pending is not None:
            gateway.cancel_checkout(payment=pending)
            PaymentService._fail(pending, "The request was closed before the payment.")
        paid = PaymentRepository.succeeded_for(request.id)
        if paid is not None:
            PaymentService._return(paid, gateway, reason, actor=actor, ip=ip)
        return paid

    @staticmethod
    def _return(payment, gateway, reason, actor=None, ip=None):
        # A payment the gateway never handled (gateway "demo" of seed_demo_requests) moved no money:
        # it is marked refunded here, without a call that the gateway would refuse.
        refund_id = gateway.refund(payment=payment) if payment.gateway == gateway.name else ""
        PaymentRepository.save(payment, status=Payment.STATUS_REFUNDED, refund_id=refund_id, refunded_at=timezone.now())
        PaymentService._log(ActivityLog.ACTION_PAYMENT_REFUNDED, payment, actor=actor, ip=ip, extra={"reason": reason})

    # ------------------------------------------------------------------ FR-PAY-05
    @staticmethod
    def get_own_or_404(*, citizen, payment_id, ip=None):
        """Another citizen's payment looks like "not found" and the attempt is recorded."""
        payment = get_citizen_payment(citizen, payment_id)
        if payment is not None:
            return payment
        if PaymentRepository.get_by_id(payment_id) is not None:
            AuditService.log_unauthorized(
                actor=citizen, entity_type="payment", entity_id=payment_id, reason="payment of another citizen", ip=ip
            )
        raise ResourceNotFound("Payment not found.")

    @staticmethod
    def receipt(payment) -> dict:
        """The electronic receipt of a payment the gateway confirmed, itemized from the service version."""
        if payment.receipt_number is None:
            raise BusinessRuleViolation("There is no receipt for a payment that did not succeed.", code="no_receipt")
        definition = payment.request.service_version.definition
        return {
            "receipt_number": payment.receipt_number,
            "reference_number": payment.request.reference_number,
            "service_name": payment.request.service.name,
            "department_name": payment.department.name,
            "fee": definition.get("fee", 0),
            "stamps": definition.get("stamps", []),
            "amount": payment.amount,
            "currency": payment.currency,
            "gateway": payment.gateway,
            "paid_at": payment.paid_at,
            "status": payment.status,
            "refunded_at": payment.refunded_at,
        }

    @staticmethod
    def _log(action, payment, *, actor=None, ip=None, extra=None):
        AuditService.log(
            action=action,
            entity_type="payment",
            entity_id=payment.id,
            actor=actor,
            department_id=payment.department_id,
            new_value={
                "request_id": payment.request_id,
                "amount": payment.amount,
                "status": payment.status,
                **(extra or {}),
            },
            ip=ip,
        )

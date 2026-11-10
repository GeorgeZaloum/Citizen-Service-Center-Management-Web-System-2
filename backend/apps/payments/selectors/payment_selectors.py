from django.utils import timezone

from apps.payments.models import Payment

STATE_NOT_REQUIRED = "NOT_REQUIRED"
STATE_UNPAID = "UNPAID"
STATE_PENDING = "PENDING"
STATE_PAID = "PAID"
STATE_REFUNDED = "REFUNDED"

PAYMENT_STATE_CHOICES = [
    (STATE_NOT_REQUIRED, "Free service"),
    (STATE_UNPAID, "Not paid"),
    (STATE_PENDING, "Payment page open"),
    (STATE_PAID, "Paid"),
    (STATE_REFUNDED, "Refunded"),
]


def amount_due(request) -> int:
    """Fee + stamps of the service version the request belongs to, in new Syrian pounds."""
    definition = request.service_version.definition
    return definition.get("fee", 0) + definition.get("stamp_value", 0)


def payment_state(request, payments=None) -> str:
    """Read from `request.payments` (a prefetched list costs no query) unless `payments` is given."""
    if amount_due(request) == 0:
        return STATE_NOT_REQUIRED
    payments = request.payments.all() if payments is None else payments
    statuses = {payment.status for payment in payments if not _expired(payment)}
    if Payment.STATUS_SUCCEEDED in statuses:
        return STATE_PAID
    if Payment.STATUS_PENDING in statuses:
        return STATE_PENDING
    if Payment.STATUS_REFUNDED in statuses:
        return STATE_REFUNDED
    return STATE_UNPAID


def is_payment_settled(request) -> bool:
    """FR-PAY-03: a free service, or a paid one whose payment the gateway confirmed."""
    return payment_state(request) in (STATE_NOT_REQUIRED, STATE_PAID)


def payments_of(request_id: int):
    """Read from the database, never from a prefetched list that a change may have outdated."""
    return Payment.objects.filter(request_id=request_id)


def get_citizen_payment(citizen, payment_id: int):
    return (
        Payment.objects.select_related("request__service_version", "request__service", "department")
        .filter(citizen=citizen, id=payment_id)
        .first()
    )


def _expired(payment) -> bool:
    return (
        payment.status == Payment.STATUS_PENDING
        and payment.checkout_expires_at is not None
        and payment.checkout_expires_at <= timezone.now()
    )

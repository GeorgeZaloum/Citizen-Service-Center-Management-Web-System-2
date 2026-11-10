from apps.payments.models import Payment


class PaymentRepository:
    @staticmethod
    def create(**kwargs) -> Payment:
        return Payment.objects.create(**kwargs)

    @staticmethod
    def get_by_id(payment_id: int) -> Payment | None:
        return Payment.objects.filter(id=payment_id).first()

    @staticmethod
    def lock_by_session(session_id: str) -> Payment | None:
        """Locked until the transaction ends, so two deliveries of one notification never both apply."""
        return (
            Payment.objects.select_for_update().select_related("request").filter(checkout_session_id=session_id).first()
        )

    @staticmethod
    def pending_for(request_id: int) -> Payment | None:
        return Payment.objects.filter(request_id=request_id, status=Payment.STATUS_PENDING).first()

    @staticmethod
    def succeeded_for(request_id: int) -> Payment | None:
        return Payment.objects.filter(request_id=request_id, status=Payment.STATUS_SUCCEEDED).first()

    @staticmethod
    def assign_receipt_number(payment: Payment) -> Payment:
        """RCPT-<year>-<6-digit id> (FR-PAY-05)."""
        payment.receipt_number = f"RCPT-{payment.paid_at:%Y}-{payment.id:06d}"
        payment.save(update_fields=["receipt_number"])
        return payment

    @staticmethod
    def save(payment: Payment, **attrs) -> Payment:
        for key, value in attrs.items():
            setattr(payment, key, value)
        payment.save(update_fields=list(attrs.keys()))
        return payment

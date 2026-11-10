from django.db import models
from django.db.models import Q


class Payment(models.Model):
    """One attempt to pay the fees of a request (ERD `payments`, FR-PAY-04).

    The amount is the total cost (fee + stamps) of the service version the request belongs to,
    in new Syrian pounds. A request has at most one PENDING and one SUCCEEDED payment; a failed
    or expired attempt stays recorded and a new one may follow.
    """

    STATUS_PENDING = "PENDING"
    STATUS_SUCCEEDED = "SUCCEEDED"
    STATUS_FAILED = "FAILED"
    STATUS_REFUNDED = "REFUNDED"

    STATUS_CHOICES = [
        (STATUS_PENDING, "Pending"),
        (STATUS_SUCCEEDED, "Succeeded"),
        (STATUS_FAILED, "Failed"),
        (STATUS_REFUNDED, "Refunded"),
    ]

    request = models.ForeignKey("requests.Request", on_delete=models.PROTECT, related_name="payments")
    department = models.ForeignKey("departments.Department", on_delete=models.PROTECT, related_name="payments")
    citizen = models.ForeignKey("accounts.User", on_delete=models.PROTECT, related_name="payments")
    amount = models.PositiveIntegerField(help_text="New Syrian pounds.")
    currency = models.CharField(max_length=3, default="SYP")
    gateway = models.CharField(max_length=30)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_PENDING)
    checkout_session_id = models.CharField(max_length=255, unique=True, null=True, blank=True)
    checkout_url = models.URLField(max_length=1000, blank=True, default="")
    checkout_expires_at = models.DateTimeField(null=True, blank=True)
    gateway_payment_id = models.CharField(max_length=255, blank=True, default="")
    refund_id = models.CharField(max_length=255, blank=True, default="")
    receipt_number = models.CharField(max_length=30, unique=True, null=True, blank=True)
    failure_reason = models.CharField(max_length=300, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    paid_at = models.DateTimeField(null=True, blank=True)
    refunded_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "payments"
        ordering = ["-created_at", "-id"]
        constraints = [
            models.UniqueConstraint(
                fields=["request"], condition=Q(status="PENDING"), name="payments_one_pending_per_request"
            ),
            models.UniqueConstraint(
                fields=["request"], condition=Q(status="SUCCEEDED"), name="payments_one_success_per_request"
            ),
        ]

    def __str__(self):
        return f"Payment<{self.request_id}:{self.status}>"

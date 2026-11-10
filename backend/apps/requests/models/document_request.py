from django.core.serializers.json import DjangoJSONEncoder
from django.db import models


class DocumentRequest(models.Model):
    """The additional documents an employee asked for (UC-30), shown to the citizen.

    `items` is a list of {name, description}. `fulfilled_at` is set when the citizen uploads
    them on the same request (FR-REQ-08, Sprint 3).
    """

    request = models.ForeignKey("requests.Request", on_delete=models.CASCADE, related_name="document_requests")
    items = models.JSONField(encoder=DjangoJSONEncoder)
    reason = models.TextField()
    requested_by = models.ForeignKey("accounts.User", on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)
    fulfilled_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "document_requests"
        ordering = ["-created_at", "-id"]

    def __str__(self):
        return f"DocumentRequest<{self.request_id}>"

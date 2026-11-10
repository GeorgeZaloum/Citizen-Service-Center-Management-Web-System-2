from django.db import models


class RequestStatusChange(models.Model):
    """One step of a request's timeline (FR-PRC-05; shown to the citizen in Sprint 4, FR-TRK-02)."""

    request = models.ForeignKey("requests.Request", on_delete=models.CASCADE, related_name="status_changes")
    from_status = models.CharField(max_length=20, null=True, blank=True)
    to_status = models.CharField(max_length=20)
    changed_by = models.ForeignKey("accounts.User", on_delete=models.PROTECT, null=True, blank=True, related_name="+")
    note = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "request_status_history"
        ordering = ["created_at", "id"]

    def __str__(self):
        return f"{self.request_id}: {self.from_status} -> {self.to_status}"

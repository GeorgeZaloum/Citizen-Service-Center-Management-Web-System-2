from django.db import models

from .notification import Notification


class NotificationTemplate(models.Model):
    """The edited text of an event's email (FR-SET-02). An event without a row uses its default text."""

    event = models.CharField(max_length=30, choices=Notification.EVENT_CHOICES, unique=True)
    subject = models.CharField(max_length=200)
    body = models.TextField()
    updated_by = models.ForeignKey("accounts.User", on_delete=models.PROTECT, null=True, blank=True, related_name="+")
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "notification_templates"
        ordering = ["event"]

    def __str__(self):
        return self.event

from django.db import models


class Notification(models.Model):
    """A notification inside the user's account (FR-NTF-03), with the result of its email if it has one."""

    EVENT_REQUEST_SUBMITTED = "REQUEST_SUBMITTED"
    EVENT_REQUEST_TAKEN = "REQUEST_TAKEN"
    EVENT_DOCUMENTS_REQUESTED = "DOCUMENTS_REQUESTED"
    EVENT_REQUEST_COMPLETED = "REQUEST_COMPLETED"
    EVENT_REQUEST_REJECTED = "REQUEST_REJECTED"
    EVENT_REQUEST_CANCELLED = "REQUEST_CANCELLED"
    EVENT_REQUEST_REASSIGNED = "REQUEST_REASSIGNED"
    EVENT_REQUEST_OVERDUE = "REQUEST_OVERDUE"
    EVENT_COMPLAINT_RECEIVED = "COMPLAINT_RECEIVED"
    EVENT_COMPLAINT_CLOSED = "COMPLAINT_CLOSED"
    # Professor's additions (2026-12-07).
    EVENT_REQUEST_DUE_SOON = "REQUEST_DUE_SOON"
    EVENT_REQUEST_ESCALATED = "REQUEST_ESCALATED"
    EVENT_DEPARTMENT_CLOSING = "DEPARTMENT_CLOSING"
    EVENT_DEPARTMENT_CLOSING_STAFF = "DEPARTMENT_CLOSING_STAFF"
    EVENT_CLOSURE_REMINDER = "DEPARTMENT_CLOSURE_REMINDER"
    EVENT_CLOSURE_CANCELLED = "DEPARTMENT_CLOSURE_CANCELLED"
    EVENT_DEPARTMENT_CLOSED = "DEPARTMENT_CLOSED"
    EVENT_MONTHLY_ARCHIVE_DONE = "MONTHLY_ARCHIVE_DONE"
    EVENT_MONTHLY_ARCHIVE_FAILED = "MONTHLY_ARCHIVE_FAILED"
    EVENT_STAMP_TYPE_CHANGED = "STAMP_TYPE_CHANGED"

    EVENT_CHOICES = [
        (EVENT_REQUEST_SUBMITTED, "Request submitted"),
        (EVENT_REQUEST_TAKEN, "Request taken"),
        (EVENT_DOCUMENTS_REQUESTED, "Documents requested"),
        (EVENT_REQUEST_COMPLETED, "Request completed"),
        (EVENT_REQUEST_REJECTED, "Request rejected"),
        (EVENT_REQUEST_CANCELLED, "Request cancelled"),
        (EVENT_REQUEST_REASSIGNED, "Request reassigned"),
        (EVENT_REQUEST_OVERDUE, "Request overdue"),
        (EVENT_COMPLAINT_RECEIVED, "Complaint received"),
        (EVENT_COMPLAINT_CLOSED, "Complaint closed"),
        (EVENT_REQUEST_DUE_SOON, "Request due soon"),
        (EVENT_REQUEST_ESCALATED, "Overdue request escalated"),
        (EVENT_DEPARTMENT_CLOSING, "Department closing (citizen)"),
        (EVENT_DEPARTMENT_CLOSING_STAFF, "Department closing (staff)"),
        (EVENT_CLOSURE_REMINDER, "Department closure reminder"),
        (EVENT_CLOSURE_CANCELLED, "Department closure cancelled"),
        (EVENT_DEPARTMENT_CLOSED, "Department closed"),
        (EVENT_MONTHLY_ARCHIVE_DONE, "Monthly archive completed"),
        (EVENT_MONTHLY_ARCHIVE_FAILED, "Monthly archive failed"),
        (EVENT_STAMP_TYPE_CHANGED, "Stamp price changed"),
    ]

    EMAIL_NOT_SENT = "NOT_SENT"
    EMAIL_SENT = "SENT"
    EMAIL_FAILED = "FAILED"

    EMAIL_STATUS_CHOICES = [(EMAIL_NOT_SENT, "Not sent"), (EMAIL_SENT, "Sent"), (EMAIL_FAILED, "Failed")]

    user = models.ForeignKey("accounts.User", on_delete=models.CASCADE, related_name="notifications")
    request = models.ForeignKey(
        "requests.Request", on_delete=models.CASCADE, null=True, blank=True, related_name="notifications"
    )
    event = models.CharField(max_length=30, choices=EVENT_CHOICES)
    title = models.CharField(max_length=200)
    body = models.TextField()
    email_status = models.CharField(max_length=10, choices=EMAIL_STATUS_CHOICES, default=EMAIL_NOT_SENT)
    email_error = models.CharField(max_length=300, blank=True, default="")
    read_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "notifications"
        ordering = ["-created_at", "-id"]
        indexes = [models.Index(fields=["user", "read_at"], name="notifications_user_read_idx")]

    def __str__(self):
        return f"{self.event} to {self.user_id}"

    @property
    def is_read(self):
        return self.read_at is not None

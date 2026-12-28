import uuid
from pathlib import PurePath

from django.core.serializers.json import DjangoJSONEncoder
from django.db import models
from django.utils import timezone


def result_document_path(request, filename):
    """Random file name under the request's folder; the original name is never kept."""
    return f"request_results/{request.id}/{uuid.uuid4().hex}{PurePath(filename).suffix.lower()}"


DELAY_NONE = 0
DELAY_DUE_SOON = 1
DELAY_OVERDUE = 2
DELAY_ESCALATED = 3
DELAY_LEVEL_CHOICES = [
    (DELAY_NONE, "On time"),
    (DELAY_DUE_SOON, "Due soon"),
    (DELAY_OVERDUE, "Overdue"),
    (DELAY_ESCALATED, "Escalated to the System Administrator"),
]


class Request(models.Model):
    """A citizen's application for a service (ERD `requests`).

    It keeps the service version it was submitted under (FR-SRV-05) and belongs to the
    department that owns the service (FR-REQ-05). A DRAFT is the citizen's private working
    copy (FR-REQ-06): it has no reference number and no member of staff sees it. Status
    transitions: RequestStatusService.
    """

    STATUS_DRAFT = "DRAFT"
    STATUS_NEW = "NEW"
    STATUS_IN_PROGRESS = "IN_PROGRESS"
    STATUS_AWAITING_DOCUMENTS = "AWAITING_DOCUMENTS"
    STATUS_COMPLETED = "COMPLETED"
    STATUS_REJECTED = "REJECTED"
    STATUS_CANCELLED = "CANCELLED"

    STATUS_CHOICES = [
        (STATUS_DRAFT, "Draft"),
        (STATUS_NEW, "New"),
        (STATUS_IN_PROGRESS, "In Progress"),
        (STATUS_AWAITING_DOCUMENTS, "Awaiting Documents"),
        (STATUS_COMPLETED, "Completed"),
        (STATUS_REJECTED, "Rejected"),
        (STATUS_CANCELLED, "Cancelled"),
    ]
    OPEN_STATUSES = [STATUS_NEW, STATUS_IN_PROGRESS, STATUS_AWAITING_DOCUMENTS]
    FINAL_STATUSES = [STATUS_COMPLETED, STATUS_REJECTED, STATUS_CANCELLED]

    # Given on submission (FR-REQ-04); a draft has none.
    reference_number = models.CharField(max_length=30, unique=True, null=True, blank=True)
    citizen = models.ForeignKey("accounts.User", on_delete=models.PROTECT, related_name="requests")
    service = models.ForeignKey("services.Service", on_delete=models.PROTECT, related_name="requests")
    service_version = models.ForeignKey("services.ServiceVersion", on_delete=models.PROTECT, related_name="requests")
    department = models.ForeignKey("departments.Department", on_delete=models.PROTECT, related_name="requests")
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_NEW)
    assigned_to = models.ForeignKey(
        "accounts.User", on_delete=models.PROTECT, null=True, blank=True, related_name="assigned_requests"
    )
    form_data = models.JSONField(default=dict, encoder=DjangoJSONEncoder)
    rejection_reason = models.TextField(blank=True, default="")
    result_document = models.FileField(upload_to=result_document_path, max_length=255, null=True, blank=True)
    appointment_at = models.DateTimeField(null=True, blank=True)
    appointment_notes = models.CharField(max_length=300, blank=True, default="")
    created_at = models.DateTimeField(default=timezone.now, editable=False)
    updated_at = models.DateTimeField(auto_now=True)
    submitted_at = models.DateTimeField(null=True, blank=True)
    closed_at = models.DateTimeField(null=True, blank=True)
    # The completion time of the version, in working time of the center's calendar, counted from
    # submission (or from payment for a paid service) and paused while the citizen owes documents.
    # Capped by the deadline of a department closure. RequestDeadlineService keeps it.
    due_at = models.DateTimeField(null=True, blank=True)
    overdue_alerted_at = models.DateTimeField(null=True, blank=True)
    # Set while the request waits for the citizen's documents: the clock does not run.
    sla_paused_at = models.DateTimeField(null=True, blank=True)
    # The delay alert ladder (DelayAlertService): the last level sent, when, and how many alerts.
    delay_level = models.PositiveSmallIntegerField(choices=DELAY_LEVEL_CHOICES, default=DELAY_NONE)
    delay_alerted_at = models.DateTimeField(null=True, blank=True)
    delay_alert_count = models.PositiveSmallIntegerField(default=0)

    class Meta:
        db_table = "requests"
        ordering = ["submitted_at", "id"]

    def __str__(self):
        return self.reference_number or f"Draft {self.id}"

    @property
    def is_open(self):
        return self.status in self.OPEN_STATUSES

    @property
    def is_overdue(self):
        return self.is_open and self.sla_paused_at is None and self.due_at is not None and self.due_at < timezone.now()

    @property
    def is_paused(self):
        return self.sla_paused_at is not None

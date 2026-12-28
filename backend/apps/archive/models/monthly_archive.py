from django.core.serializers.json import DjangoJSONEncoder
from django.db import models


def package_path(archive, filename):
    return f"monthly_archives/{archive.period:%Y}/{filename}"


class MonthlyArchive(models.Model):
    """The archive package of one calendar month (ERD `monthly_archives`; the professor's note 1).

    One compressed package per month holds everything that happened in it (requests and their history,
    the closed-request archive, payments, notifications, ratings, complaints, the activity log) and the
    state of the reference data at the end of the month (departments, services, staff, calendar). Its
    manifest lists every file with its SHA-256 and the SHA-256 of the previous month's package, so the
    packages form a chain: changing or removing any of them breaks the verification of the next.
    A completed package is never rewritten.
    """

    STATUS_RUNNING = "RUNNING"
    STATUS_COMPLETED = "COMPLETED"
    STATUS_FAILED = "FAILED"
    STATUS_CHOICES = [(STATUS_RUNNING, "Running"), (STATUS_COMPLETED, "Completed"), (STATUS_FAILED, "Failed")]

    TRIGGER_SCHEDULED = "SCHEDULED"
    TRIGGER_MANUAL = "MANUAL"
    TRIGGER_CHOICES = [(TRIGGER_SCHEDULED, "Scheduled (rest window)"), (TRIGGER_MANUAL, "Started by the administrator")]

    period = models.DateField(unique=True, help_text="The first day of the archived month.")
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default=STATUS_RUNNING)
    trigger = models.CharField(max_length=10, choices=TRIGGER_CHOICES, default=TRIGGER_SCHEDULED)
    started_by = models.ForeignKey("accounts.User", on_delete=models.PROTECT, null=True, blank=True, related_name="+")
    started_at = models.DateTimeField()
    finished_at = models.DateTimeField(null=True, blank=True)
    counts = models.JSONField(default=dict, encoder=DjangoJSONEncoder)
    total_records = models.PositiveIntegerField(default=0)
    package = models.FileField(upload_to=package_path, max_length=255, null=True, blank=True)
    package_size = models.PositiveBigIntegerField(default=0)
    sha256 = models.CharField(max_length=64, blank=True, default="")
    previous_sha256 = models.CharField(max_length=64, blank=True, default="")
    error = models.CharField(max_length=500, blank=True, default="")
    attempts = models.PositiveSmallIntegerField(default=0)

    class Meta:
        db_table = "monthly_archives"
        ordering = ["-period"]

    def __str__(self):
        return f"Archive {self.period:%Y-%m} ({self.status})"

    @property
    def label(self) -> str:
        return f"{self.period:%Y-%m}"

from django.db import models
from django.db.models.functions import Lower

from apps.translation.services import TRANSLATION_STATUS_CHOICES


class Service(models.Model):
    """A transaction a department offers (ERD `services`), built without code (FR-SRV-01 – 08).

    DRAFT -> ACTIVE (UC-23) <-> SUSPENDED (UC-25, UC-26). A draft is never shown in the
    catalog. `current_version` is 0 until the first publication; every publication and every
    later change saves a ServiceVersion that requests keep (FR-SRV-05).
    """

    STATUS_DRAFT = "DRAFT"
    STATUS_ACTIVE = "ACTIVE"
    STATUS_SUSPENDED = "SUSPENDED"

    STATUS_CHOICES = [
        (STATUS_DRAFT, "Draft"),
        (STATUS_ACTIVE, "Active"),
        (STATUS_SUSPENDED, "Suspended"),
    ]
    # UC-25 and UC-26 switch between these two; publishing is its own operation (UC-23).
    SUSPEND_ACTIVATE_CHOICES = [
        (STATUS_ACTIVE, "Active"),
        (STATUS_SUSPENDED, "Suspended"),
    ]

    department = models.ForeignKey("departments.Department", on_delete=models.PROTECT, related_name="services")
    name = models.CharField(max_length=150)
    description = models.TextField()
    # English, filled by machine translation when the Arabic is written and reviewed by the manager
    # before publishing (apps/translation); covers the service, its fields and its attachments.
    name_en = models.CharField(max_length=200, blank=True, default="")
    description_en = models.TextField(blank=True, default="")
    translation_status = models.CharField(max_length=10, choices=TRANSLATION_STATUS_CHOICES, default="MACHINE")
    completion_days = models.PositiveIntegerField()
    fee = models.PositiveIntegerField(default=0, help_text="New Syrian pounds; 0 only for a free service.")
    # The total of the service's stamps (ServiceStamp), kept up to date by ServiceService.
    stamp_value = models.PositiveIntegerField(default=0, help_text="New Syrian pounds.")
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_DRAFT)
    suspended_by_admin = models.BooleanField(default=False)
    suspension_reason = models.CharField(max_length=500, blank=True, default="")
    current_version = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "services"
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint("department", Lower("name"), name="services_name_unique_per_department_ci"),
        ]

    def __str__(self):
        return self.name

    @property
    def is_free(self):
        return self.fee == 0 and self.stamp_value == 0

    @property
    def total_cost(self):
        return self.fee + self.stamp_value

    @property
    def is_published(self):
        return self.status != self.STATUS_DRAFT

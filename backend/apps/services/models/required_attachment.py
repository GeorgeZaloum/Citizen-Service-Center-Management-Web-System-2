from django.db import models
from django.db.models.functions import Lower


class RequiredAttachment(models.Model):
    """A document the citizen must upload with the request (FR-SRV-03).

    The allowed types and the maximum size are enforced on upload in Sprint 3.
    """

    TYPE_PDF = "PDF"
    TYPE_JPG = "JPG"
    TYPE_PNG = "PNG"

    FILE_TYPES = [TYPE_PDF, TYPE_JPG, TYPE_PNG]

    service = models.ForeignKey("services.Service", on_delete=models.CASCADE, related_name="required_attachments")
    name = models.CharField(max_length=150)
    description = models.CharField(max_length=300, blank=True, default="")
    name_en = models.CharField(max_length=200, blank=True, default="")
    description_en = models.CharField(max_length=400, blank=True, default="")
    allowed_types = models.JSONField(default=list)
    max_size_mb = models.PositiveSmallIntegerField()
    is_required = models.BooleanField(default=True)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = "required_attachments"
        ordering = ["order", "id"]
        constraints = [
            models.UniqueConstraint("service", Lower("name"), name="required_attachments_name_unique_ci"),
        ]

    def __str__(self):
        return f"{self.service_id}:{self.name}"

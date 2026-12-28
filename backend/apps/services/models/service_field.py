from django.db import models
from django.db.models.functions import Lower


class ServiceField(models.Model):
    """One field of a service form (FR-SRV-02), shown to the citizen in `order`."""

    TYPE_TEXT = "TEXT"
    TYPE_NUMBER = "NUMBER"
    TYPE_DATE = "DATE"
    TYPE_LIST = "LIST"

    TYPE_CHOICES = [
        (TYPE_TEXT, "Text"),
        (TYPE_NUMBER, "Number"),
        (TYPE_DATE, "Date"),
        (TYPE_LIST, "Drop-down list"),
    ]

    service = models.ForeignKey("services.Service", on_delete=models.CASCADE, related_name="fields")
    label = models.CharField(max_length=150)
    field_type = models.CharField(max_length=10, choices=TYPE_CHOICES)
    is_required = models.BooleanField(default=True)
    help_text = models.CharField(max_length=300, blank=True, default="")
    options = models.JSONField(default=list, blank=True, help_text="Choices of a drop-down list.")
    label_en = models.CharField(max_length=200, blank=True, default="")
    help_text_en = models.CharField(max_length=400, blank=True, default="")
    # The English of each option, in the same order; the citizen's answer is always the Arabic option.
    options_en = models.JSONField(default=list, blank=True)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = "service_fields"
        ordering = ["order", "id"]
        constraints = [
            models.UniqueConstraint("service", Lower("label"), name="service_fields_label_unique_ci"),
        ]

    def __str__(self):
        return f"{self.service_id}:{self.label}"

from django.core.serializers.json import DjangoJSONEncoder
from django.db import models


class ServiceVersion(models.Model):
    """A frozen copy of a service definition (FR-SRV-05).

    Every request points to the version it was submitted under, so editing a service never
    changes previous requests. `definition` holds the service data, its fields and its
    required attachments as they were when the version was saved.
    """

    service = models.ForeignKey("services.Service", on_delete=models.PROTECT, related_name="versions")
    number = models.PositiveIntegerField()
    definition = models.JSONField(encoder=DjangoJSONEncoder)
    created_by = models.ForeignKey("accounts.User", on_delete=models.PROTECT, null=True, blank=True, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "service_versions"
        ordering = ["service_id", "-number"]
        constraints = [models.UniqueConstraint(fields=["service", "number"], name="service_versions_unique_number")]

    def __str__(self):
        return f"{self.service_id} v{self.number}"

from django.core.serializers.json import DjangoJSONEncoder
from django.db import models

from shared.exceptions import PermissionDeniedDomain


class ImmutableArchiveError(PermissionDeniedDomain):
    default_code = "archive_immutable"
    default_detail = "Archived requests cannot be modified or deleted."


class ArchivedRequestQuerySet(models.QuerySet):
    def update(self, **kwargs):
        raise ImmutableArchiveError()

    def delete(self):
        raise ImmutableArchiveError()


class ArchivedRequest(models.Model):
    """A completed or rejected request kept in the electronic archive (ERD `archived_requests`, FR-ARC-01).

    Written once when the request closes and never changed: `record` freezes the form answers,
    the attachments, the additional documents asked for, the decision and the payment as they
    were. The files themselves stay with the request and open through its permission-checked
    endpoints (FR-ARC-03). The searchable columns are copied so a search needs no join.
    """

    request = models.OneToOneField("requests.Request", on_delete=models.PROTECT, related_name="archive_entry")
    department = models.ForeignKey("departments.Department", on_delete=models.PROTECT, related_name="+")
    reference_number = models.CharField(max_length=30, unique=True)
    citizen_name = models.CharField(max_length=150)
    citizen_national_id = models.CharField(max_length=20, blank=True, default="")
    service_name = models.CharField(max_length=150)
    final_status = models.CharField(max_length=20)
    record = models.JSONField(encoder=DjangoJSONEncoder)
    submitted_at = models.DateTimeField()
    closed_at = models.DateTimeField(db_index=True)
    archived_at = models.DateTimeField(auto_now_add=True)

    objects = ArchivedRequestQuerySet.as_manager()

    class Meta:
        db_table = "archived_requests"
        ordering = ["-closed_at", "-id"]

    def __str__(self):
        return self.reference_number

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise ImmutableArchiveError()
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ImmutableArchiveError()

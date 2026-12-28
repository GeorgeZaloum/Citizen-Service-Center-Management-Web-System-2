from datetime import time

from django.db import models
from django.db.models import Q

SINGLETON_ID = 1


class ArchivePolicy(models.Model):
    """When the monthly archive may run (ERD `archive_policy`, a single row; the professor's note 1).

    The archive of a month runs automatically on the first weekly day off or official holiday after the
    month ends, inside the quiet window of that night, and only while the system is at rest (no more
    than `max_recent_actions` user operations in the last `idle_minutes`); otherwise it waits for the
    next window. Days off come from the working calendar.
    """

    enabled = models.BooleanField(default=True)
    quiet_start = models.TimeField(default=time(1, 0))
    quiet_end = models.TimeField(default=time(5, 0))
    idle_minutes = models.PositiveSmallIntegerField(default=30)
    max_recent_actions = models.PositiveSmallIntegerField(default=3)
    updated_by = models.ForeignKey("accounts.User", on_delete=models.PROTECT, null=True, blank=True, related_name="+")
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "archive_policy"
        constraints = [models.CheckConstraint(condition=Q(id=SINGLETON_ID), name="archive_policy_single_row")]

    def __str__(self):
        return "Archive policy"

    def save(self, *args, **kwargs):
        self.pk = SINGLETON_ID
        super().save(*args, **kwargs)

    @classmethod
    def defaults(cls):
        return cls(pk=SINGLETON_ID)

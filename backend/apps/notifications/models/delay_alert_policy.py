from django.db import models
from django.db.models import Q

SINGLETON_ID = 1


class DelayAlertPolicy(models.Model):
    """When the delay alerts go out (ERD `delay_alert_policy`, a single row; the professor's note 3).

    All durations are in working hours of the center's calendar, so a weekend or a feast never
    turns a request "late" and never triggers a reminder.
    """

    due_soon_hours = models.PositiveSmallIntegerField(
        default=7, help_text="Warn the employee this many working hours before the due date; 0 turns it off."
    )
    escalate_after_hours = models.PositiveSmallIntegerField(
        default=7, help_text="Working hours past the due date before the System Administrator is alerted too."
    )
    repeat_every_hours = models.PositiveSmallIntegerField(
        default=14, help_text="Remind the employee and the managers again every this many working hours; 0 = once."
    )
    updated_by = models.ForeignKey("accounts.User", on_delete=models.PROTECT, null=True, blank=True, related_name="+")
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "delay_alert_policy"
        constraints = [models.CheckConstraint(condition=Q(id=SINGLETON_ID), name="delay_alert_policy_single_row")]

    def __str__(self):
        return "Delay alert policy"

    def save(self, *args, **kwargs):
        self.pk = SINGLETON_ID
        super().save(*args, **kwargs)

    @classmethod
    def defaults(cls):
        return cls(pk=SINGLETON_ID)

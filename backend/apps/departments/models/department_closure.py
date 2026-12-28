from django.db import models
from django.db.models import Q


class DepartmentClosure(models.Model):
    """The planned closure of a department (ERD `department_closures`; the professor's note 4).

    The System Administrator sets a deadline: the department stops taking applications at once,
    every open request must be finished by the deadline (its due date is capped there), and the
    managers, the employees and the citizens with a request in progress are told, then reminded
    as the deadline nears. When the last open request closes, the department is archived and its
    active staff move to `staff_destination` (or are deactivated). A closure can be cancelled.
    """

    STATUS_SCHEDULED = "SCHEDULED"
    STATUS_COMPLETED = "COMPLETED"
    STATUS_CANCELLED = "CANCELLED"
    STATUS_CHOICES = [
        (STATUS_SCHEDULED, "Scheduled"),
        (STATUS_COMPLETED, "Completed"),
        (STATUS_CANCELLED, "Cancelled"),
    ]

    department = models.ForeignKey("departments.Department", on_delete=models.CASCADE, related_name="closures")
    reason = models.TextField()
    deadline = models.DateTimeField(help_text="The end of the working day by which open requests must be finished.")
    previous_status = models.CharField(max_length=20)
    staff_destination = models.ForeignKey(
        "departments.Department", on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default=STATUS_SCHEDULED)
    scheduled_by = models.ForeignKey("accounts.User", on_delete=models.PROTECT, related_name="+")
    scheduled_at = models.DateTimeField(auto_now_add=True)
    finished_at = models.DateTimeField(null=True, blank=True)
    finished_by = models.ForeignKey("accounts.User", on_delete=models.PROTECT, null=True, blank=True, related_name="+")
    reminders_sent = models.PositiveSmallIntegerField(default=0)
    last_reminder_at = models.DateTimeField(null=True, blank=True)
    overdue_alerted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "department_closures"
        ordering = ["-scheduled_at", "-id"]
        constraints = [
            models.UniqueConstraint(
                fields=["department"], condition=Q(status="SCHEDULED"), name="department_closures_one_scheduled"
            )
        ]

    def __str__(self):
        return f"Closure of {self.department_id} by {self.deadline:%Y-%m-%d}"

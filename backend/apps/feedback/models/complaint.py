from django.db import models
from django.db.models import Q


class Complaint(models.Model):
    """A citizen's complaint about a request (ERD `complaints`, FR-CMP-01 – FR-CMP-06).

    It goes to the managers of the request's department (against an employee) or to the
    System Administrator (against the department's manager, or against an employee of a
    department with no manager), and it is hidden from the person complained about.
    Statuses: OPEN -> IN_REVIEW -> CLOSED; CLOSED is final and nobody deletes a complaint.
    """

    SUBJECT_EMPLOYEE = "EMPLOYEE"
    SUBJECT_DEPT_MANAGER = "DEPT_MANAGER"
    SUBJECT_CHOICES = [
        (SUBJECT_EMPLOYEE, "The employee who handled the request"),
        (SUBJECT_DEPT_MANAGER, "The department's manager"),
    ]

    LEVEL_DEPT_MANAGER = "DEPT_MANAGER"
    LEVEL_SYSTEM_ADMIN = "SYSTEM_ADMIN"
    LEVEL_CHOICES = [(LEVEL_DEPT_MANAGER, "Department Manager"), (LEVEL_SYSTEM_ADMIN, "System Administrator")]

    STATUS_OPEN = "OPEN"
    STATUS_IN_REVIEW = "IN_REVIEW"
    STATUS_CLOSED = "CLOSED"
    STATUS_CHOICES = [(STATUS_OPEN, "Open"), (STATUS_IN_REVIEW, "In Review"), (STATUS_CLOSED, "Closed")]
    ACTIVE_STATUSES = [STATUS_OPEN, STATUS_IN_REVIEW]

    TEXT_MIN, TEXT_MAX = 20, 2000
    ACTION_MIN, ACTION_MAX = 10, 2000

    # CMP-<year>-<6-digit id>, given right after the row is created.
    number = models.CharField(max_length=30, unique=True, null=True, blank=True)
    request = models.ForeignKey("requests.Request", on_delete=models.PROTECT, related_name="complaints")
    citizen = models.ForeignKey("accounts.User", on_delete=models.PROTECT, related_name="complaints_made")
    department = models.ForeignKey("departments.Department", on_delete=models.PROTECT, related_name="complaints")
    subject_type = models.CharField(max_length=20, choices=SUBJECT_CHOICES)
    # The employee complained about. Empty for a complaint against the department's manager,
    # which is hidden from every manager of the department.
    subject_user = models.ForeignKey(
        "accounts.User", on_delete=models.PROTECT, null=True, blank=True, related_name="complaints_against"
    )
    routed_to = models.CharField(max_length=20, choices=LEVEL_CHOICES)
    text = models.TextField()
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_OPEN)
    action_taken = models.TextField(blank=True, default="")
    handled_by = models.ForeignKey(
        "accounts.User", on_delete=models.PROTECT, null=True, blank=True, related_name="complaints_handled"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    closed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "complaints"
        ordering = ["-created_at", "-id"]
        constraints = [
            models.UniqueConstraint(
                fields=["request", "subject_type"],
                condition=Q(status__in=["OPEN", "IN_REVIEW"]),
                name="complaints_one_active_per_request_subject",
            ),
        ]

    def __str__(self):
        return self.number or f"Complaint {self.id}"

    @property
    def is_closed(self):
        return self.status == self.STATUS_CLOSED

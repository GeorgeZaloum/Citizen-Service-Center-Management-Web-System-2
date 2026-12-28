from django.db import models


class DepartmentNotice(models.Model):
    """What a citizen sees about a department that is suspended, closing or closed (ERD `department_notices`;
    the professor's note 5), written by the System Administrator.

    It explains the situation (merged into another department, manual counter only, under maintenance,
    closed), may link to the department that took over its procedures, and decides whether the
    department's services stay in the catalog as a guide (read, not applied for) or disappear.
    It is shown only while the department is not active, and until `show_until` if set.
    """

    KIND_MERGED = "MERGED"
    KIND_MOVED = "MOVED"
    KIND_MANUAL_ONLY = "MANUAL_ONLY"
    KIND_MAINTENANCE = "MAINTENANCE"
    KIND_CLOSED = "CLOSED"
    KIND_OTHER = "OTHER"
    KIND_CHOICES = [
        (KIND_MERGED, "Merged into another department"),
        (KIND_MOVED, "Procedures moved to another department"),
        (KIND_MANUAL_ONLY, "At the counter only (manual procedures)"),
        (KIND_MAINTENANCE, "Under maintenance, back later"),
        (KIND_CLOSED, "Closed"),
        (KIND_OTHER, "Other"),
    ]

    MODE_GUIDE = "GUIDE"
    MODE_HIDDEN = "HIDDEN"
    CATALOG_MODE_CHOICES = [
        (MODE_GUIDE, "Services stay visible as a guide, without applying"),
        (MODE_HIDDEN, "Services are hidden; only the notice is shown"),
    ]

    department = models.OneToOneField("departments.Department", on_delete=models.CASCADE, related_name="notice")
    kind = models.CharField(max_length=15, choices=KIND_CHOICES)
    title = models.CharField(max_length=150)
    message = models.TextField()
    redirect_department = models.ForeignKey(
        "departments.Department", on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    catalog_mode = models.CharField(max_length=10, choices=CATALOG_MODE_CHOICES, default=MODE_GUIDE)
    expected_return_on = models.DateField(null=True, blank=True)
    show_until = models.DateField(null=True, blank=True)
    updated_by = models.ForeignKey("accounts.User", on_delete=models.PROTECT, related_name="+")
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "department_notices"

    def __str__(self):
        return self.title

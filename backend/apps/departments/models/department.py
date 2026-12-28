from django.db import models
from django.db.models import Q
from django.db.models.functions import Lower

from .department_icons import DEFAULT_DEPARTMENT_ICON, DEPARTMENT_ICON_CHOICES

MAX_FEATURED_DEPARTMENTS = 3


class Department(models.Model):
    STATUS_ACTIVE = "ACTIVE"
    STATUS_SUSPENDED = "SUSPENDED"
    STATUS_ARCHIVED = "ARCHIVED"
    # Winding down before closure: no new applications, open requests finish by the deadline.
    STATUS_CLOSING = "CLOSING"

    STATUS_CHOICES = [
        (STATUS_ACTIVE, "Active"),
        (STATUS_SUSPENDED, "Suspended"),
        (STATUS_CLOSING, "Closing"),
        (STATUS_ARCHIVED, "Archived"),
    ]
    # UC-11 switches between these two; archiving is its own operation (UC-12).
    SUSPEND_ACTIVATE_CHOICES = [
        (STATUS_ACTIVE, "Active"),
        (STATUS_SUSPENDED, "Suspended"),
    ]

    name = models.CharField(max_length=150)
    description = models.TextField(blank=True, default="")
    authority = models.CharField(max_length=150)
    # English, machine-translated when the Arabic is written unless the administrator writes it.
    name_en = models.CharField(max_length=200, blank=True, default="")
    description_en = models.TextField(blank=True, default="")
    authority_en = models.CharField(max_length=200, blank=True, default="")
    # Its sign on the public pages, chosen from a fixed set (department_icons.py).
    icon = models.CharField(max_length=40, choices=DEPARTMENT_ICON_CHOICES, default=DEFAULT_DEPARTMENT_ICON)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_ACTIVE)
    created_at = models.DateTimeField(auto_now_add=True)
    # Shown on the landing page in this order (1 – 3), chosen by the System Administrator; null when not featured.
    # Only an active department is featured: leaving ACTIVE clears it (FeaturedDepartmentService).
    featured_order = models.PositiveSmallIntegerField(null=True, blank=True)

    class Meta:
        db_table = "departments"
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(Lower("name"), name="departments_name_unique_ci"),
            models.UniqueConstraint(
                fields=["featured_order"],
                condition=Q(featured_order__isnull=False),
                name="departments_featured_order_unique",
            ),
            models.CheckConstraint(
                condition=Q(featured_order__isnull=True)
                | Q(featured_order__gte=1, featured_order__lte=MAX_FEATURED_DEPARTMENTS),
                name="departments_featured_order_range",
            ),
        ]

    def __str__(self):
        return self.name

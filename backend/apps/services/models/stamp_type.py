import uuid
from pathlib import PurePath

from django.core.validators import MinValueValidator
from django.db import models


def stamp_image_path(stamp, filename):
    """Private storage (no public MEDIA route): served by the stamp kind's image endpoint."""
    return f"stamp_images/{stamp.code.lower()}-{uuid.uuid4().hex[:12]}{PurePath(filename).suffix.lower()}"


class StampType(models.Model):
    """A kind of fiscal stamp, managed by the System Administrator (ERD `stamp_types`).

    Its unit price is in new Syrian pounds (at least 1). A new price applies to new versions of the
    services that use it; requests already submitted keep the price frozen in their version.
    A kind in use is deactivated, never deleted. Without a photo, the interface draws the stamp
    with `color` and `emblem`.
    """

    EMBLEM_CHOICES = [
        ("eagle", "Eagle"),
        ("crescent", "Crescent"),
        ("star", "Star"),
        ("tower", "Tower"),
        ("scales", "Scales"),
        ("shield", "Shield"),
        ("book", "Book"),
        ("column", "Column"),
    ]

    code = models.SlugField(max_length=30, unique=True, allow_unicode=False)
    name = models.CharField(max_length=100, unique=True)
    name_en = models.CharField(max_length=150, blank=True, default="")
    price = models.PositiveIntegerField(validators=[MinValueValidator(1)], help_text="New Syrian pounds.")
    description = models.CharField(max_length=300, blank=True, default="")
    description_en = models.CharField(max_length=400, blank=True, default="")
    image = models.FileField(upload_to=stamp_image_path, max_length=255, null=True, blank=True)
    color = models.CharField(max_length=7, default="#0B5D3B", help_text="#RRGGBB of the drawing.")
    emblem = models.CharField(max_length=10, choices=EMBLEM_CHOICES, default="eagle")
    is_active = models.BooleanField(default=True)
    order = models.PositiveSmallIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True, null=True)
    updated_at = models.DateTimeField(auto_now=True, null=True)

    class Meta:
        db_table = "stamp_types"
        ordering = ["order", "id"]

    def __str__(self):
        return f"{self.name} ({self.price})"

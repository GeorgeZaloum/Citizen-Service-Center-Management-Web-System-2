import uuid
from pathlib import PurePath

from django.db import models
from django.db.models import Deferrable, Q

FEATHERS_PER_WING = 7


def governorate_image_path(governorate, filename):
    """Private storage (no public MEDIA route): the file is served by the governorate's image endpoint."""
    return f"governorate_images/{governorate.slug}-{uuid.uuid4().hex[:12]}{PurePath(filename).suffix.lower()}"


class Governorate(models.Model):
    """One of the fourteen governorates: a wing feather of the eagle (ERD `governorates`).

    Each wing holds seven feathers, numbered 1 (next to the body) to 7 (the tip), seen as the viewer faces
    the emblem: the LEFT wing is the west and the south of the map (the Southern and Coastal regions),
    the RIGHT wing the centre, the north and the east. The landing page reads them LEFT 1 – 7, then RIGHT 1 – 7.

    The article is plain text, one paragraph per block separated by a blank line. The hero image is
    stored with its credit (author, licence, source), required whenever there is an image.
    """

    WING_RIGHT = "RIGHT"
    WING_LEFT = "LEFT"
    WING_CHOICES = [(WING_LEFT, "Left wing"), (WING_RIGHT, "Right wing")]

    name = models.CharField(max_length=60, unique=True)
    slug = models.SlugField(max_length=40, unique=True)
    region = models.ForeignKey("regions.Region", on_delete=models.PROTECT, related_name="governorates")
    wing = models.CharField(max_length=5, choices=WING_CHOICES)
    feather_order = models.PositiveSmallIntegerField()
    summary = models.CharField(max_length=300)
    article = models.TextField(blank=True, default="")
    landmarks = models.JSONField(default=list, blank=True, help_text="[{name, description}]")
    summary_en = models.CharField(max_length=400, blank=True, default="")
    article_en = models.TextField(blank=True, default="")
    landmarks_en = models.JSONField(default=list, blank=True, help_text="[{name, description}] in English.")
    image = models.FileField(upload_to=governorate_image_path, max_length=255, null=True, blank=True)
    image_alt = models.CharField(max_length=200, blank=True, default="")
    image_alt_en = models.CharField(max_length=250, blank=True, default="")
    image_author = models.CharField(max_length=200, blank=True, default="")
    image_license = models.CharField(max_length=60, blank=True, default="")
    image_source_url = models.URLField(max_length=500, blank=True, default="")
    updated_by = models.ForeignKey("accounts.User", on_delete=models.SET_NULL, null=True, blank=True, related_name="+")
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "governorates"
        ordering = ["wing", "feather_order"]
        constraints = [
            # Deferred, so two governorates can swap their feathers inside one transaction.
            models.UniqueConstraint(
                fields=["wing", "feather_order"],
                name="governorates_one_per_feather",
                deferrable=Deferrable.DEFERRED,
            ),
            models.CheckConstraint(
                condition=Q(feather_order__gte=1, feather_order__lte=FEATHERS_PER_WING),
                name="governorates_feather_range",
            ),
            models.CheckConstraint(condition=Q(wing__in=["LEFT", "RIGHT"]), name="governorates_wing_valid"),
            models.CheckConstraint(
                condition=Q(image__isnull=True)
                | Q(image="")
                | (~Q(image_author="") & ~Q(image_license="") & ~Q(image_source_url="")),
                name="governorates_image_credited",
            ),
        ]

    def __str__(self):
        return self.name

from django.db import models


class Region(models.Model):
    """One of the five regions of Syria: the five tail feathers of the eagle (ERD `regions`).

    `order` is the tail feather (1 – 5) and the order of the regions on the landing page.
    """

    name = models.CharField(max_length=60, unique=True)
    slug = models.SlugField(max_length=40, unique=True)
    description = models.TextField(blank=True, default="")
    # English, translated when the Arabic is written (apps/translation).
    description_en = models.TextField(blank=True, default="")
    order = models.PositiveSmallIntegerField(unique=True)

    class Meta:
        db_table = "regions"
        ordering = ["order"]

    def __str__(self):
        return self.name

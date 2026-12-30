from datetime import time

from django.db import models
from django.db.models import Q

SINGLETON_ID = 1


# The short text about the center in the public footer, until the System Administrator writes their own.
DEFAULT_ABOUT = "معاملات الدولة إلكترونياً: تقديم الطلبات ودفع رسومها ومتابعتها حتى الإنجاز."
DEFAULT_ABOUT_EN = "Government transactions online: submit requests, pay their fees and follow them to completion."


def default_weekend_days():
    return [4, 5]


class CenterSettings(models.Model):
    """The center's public information (ERD `center_settings`, FR-SET-01): a single row."""

    name = models.CharField(max_length=150)
    address = models.CharField(max_length=255)
    # The English of the public texts, translated when the Arabic is written (apps/translation).
    name_en = models.CharField(max_length=200, blank=True, default="")
    address_en = models.CharField(max_length=350, blank=True, default="")
    about = models.CharField(max_length=400, blank=True, default="", help_text="Shown in the public footer.")
    about_en = models.CharField(max_length=500, blank=True, default="")
    contact_phones = models.CharField(max_length=100, help_text="Shown when a password is forgotten (UC-02 3a).")
    work_start = models.TimeField()
    work_end = models.TimeField()
    # The weekly days off, as Python weekday numbers (Monday 0 ... Sunday 6). Friday and Saturday by default.
    weekend_days = models.JSONField(default=default_weekend_days)

    class Meta:
        db_table = "center_settings"
        verbose_name_plural = "center settings"
        constraints = [models.CheckConstraint(condition=Q(id=SINGLETON_ID), name="center_settings_single_row")]

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        self.pk = SINGLETON_ID
        super().save(*args, **kwargs)

    @classmethod
    def defaults(cls):
        """Shown until the System Administrator saves the real information."""
        return cls(
            pk=SINGLETON_ID,
            name="Citizen Service Center",
            address="To be configured",
            about=DEFAULT_ABOUT,
            about_en=DEFAULT_ABOUT_EN,
            contact_phones="To be configured",
            work_start=time(8, 0),
            work_end=time(15, 0),
            weekend_days=default_weekend_days(),
        )

from django.db import models
from django.db.models import F, Q


class CalendarEntry(models.Model):
    """A day or a run of days that departs from the weekly rhythm (ERD `calendar_entries`).

    HOLIDAY: an official holiday, a religious feast or an occasion; no working time.
    WORKDAY: an exceptional working day, usually a weekend day worked to compensate a bridge holiday.
    `repeats_yearly` is for fixed-date occasions (1 January, 17 April); feasts that follow the
    Hijri calendar move every year, so they are entered for each year with their announced dates.
    """

    TYPE_HOLIDAY = "HOLIDAY"
    TYPE_WORKDAY = "WORKDAY"
    TYPE_CHOICES = [(TYPE_HOLIDAY, "Holiday"), (TYPE_WORKDAY, "Exceptional working day")]

    name = models.CharField(max_length=150)
    name_en = models.CharField(max_length=200, blank=True, default="")
    entry_type = models.CharField(max_length=10, choices=TYPE_CHOICES, default=TYPE_HOLIDAY)
    start_date = models.DateField()
    end_date = models.DateField()
    repeats_yearly = models.BooleanField(default=False)
    notes = models.CharField(max_length=300, blank=True, default="")
    created_by = models.ForeignKey("accounts.User", on_delete=models.PROTECT, null=True, blank=True, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "calendar_entries"
        ordering = ["start_date", "id"]
        constraints = [
            models.CheckConstraint(condition=Q(end_date__gte=F("start_date")), name="calendar_entries_dates_ordered")
        ]
        indexes = [models.Index(fields=["start_date", "end_date"], name="calendar_entries_range_idx")]

    def __str__(self):
        return f"{self.name} ({self.start_date} – {self.end_date})"

    @property
    def days(self) -> int:
        return (self.end_date - self.start_date).days + 1

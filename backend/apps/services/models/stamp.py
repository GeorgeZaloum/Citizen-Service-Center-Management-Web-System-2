from django.core.validators import MinValueValidator
from django.db import models


class StampType(models.Model):
    """A kind of fiscal stamp with its unit price in new Syrian pounds (at least 1 SYP).

    Installed by `seed_data`; the price of each kind is fixed by law, so it is not edited
    from the interface.
    """

    code = models.CharField(max_length=30, unique=True)
    name = models.CharField(max_length=100)
    price = models.PositiveIntegerField(validators=[MinValueValidator(1)], help_text="New Syrian pounds.")
    description = models.CharField(max_length=300, blank=True, default="")
    order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        db_table = "stamp_types"
        ordering = ["order", "id"]

    def __str__(self):
        return f"{self.name} ({self.price})"


class ServiceStamp(models.Model):
    """How many stamps of one kind a service requires; their total is the service's stamp value."""

    service = models.ForeignKey("services.Service", on_delete=models.CASCADE, related_name="stamps")
    stamp_type = models.ForeignKey("services.StampType", on_delete=models.PROTECT, related_name="+")
    quantity = models.PositiveSmallIntegerField(validators=[MinValueValidator(1)])

    class Meta:
        db_table = "service_stamps"
        ordering = ["stamp_type__order", "stamp_type_id"]
        constraints = [models.UniqueConstraint(fields=["service", "stamp_type"], name="service_stamps_one_per_type")]

    def __str__(self):
        return f"{self.service_id}: {self.quantity} x {self.stamp_type_id}"

    @property
    def total(self):
        return self.quantity * self.stamp_type.price

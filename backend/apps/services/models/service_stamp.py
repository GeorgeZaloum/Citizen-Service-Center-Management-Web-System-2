from django.core.validators import MinValueValidator
from django.db import models


class ServiceStamp(models.Model):
    """How many stamps of one kind a service requires; their total is the service's stamp value."""

    service = models.ForeignKey("services.Service", on_delete=models.CASCADE, related_name="stamps")
    stamp_type = models.ForeignKey("services.StampType", on_delete=models.PROTECT, related_name="service_stamps")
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

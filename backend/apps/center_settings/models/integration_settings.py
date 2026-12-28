from django.db import models
from django.db.models import Q

from .center_settings import SINGLETON_ID


class IntegrationSettings(models.Model):
    """The payment gateway keys and the mail server (ERD `integration_settings`, FR-SET-03): a single row.

    Secrets are stored encrypted (shared.utils.encrypt_secret) and never returned by the API.
    The mail server is used by the notifications of Sprint 4. An empty user name means the sender address.
    """

    stripe_publishable_key = models.CharField(max_length=255, blank=True, default="")
    stripe_secret_key = models.TextField(blank=True, default="", help_text="Encrypted.")
    stripe_webhook_secret = models.TextField(blank=True, default="", help_text="Encrypted.")
    smtp_host = models.CharField(max_length=255, blank=True, default="")
    smtp_port = models.PositiveIntegerField(default=587)
    smtp_username = models.CharField(max_length=255, blank=True, default="")
    smtp_password = models.TextField(blank=True, default="", help_text="Encrypted.")
    smtp_use_tls = models.BooleanField(default=True)
    smtp_from_email = models.EmailField(max_length=150, blank=True, default="")
    smtp_from_name = models.CharField(max_length=150, blank=True, default="", help_text="The name recipients see.")
    updated_at = models.DateTimeField(auto_now=True)

    SECRET_FIELDS = ["stripe_secret_key", "stripe_webhook_secret", "smtp_password"]

    class Meta:
        db_table = "integration_settings"
        verbose_name_plural = "integration settings"
        constraints = [models.CheckConstraint(condition=Q(id=SINGLETON_ID), name="integration_settings_single_row")]

    def __str__(self):
        return "Integration settings"

    def save(self, *args, **kwargs):
        self.pk = SINGLETON_ID
        super().save(*args, **kwargs)

from django.db import transaction

from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.center_settings.models import SINGLETON_ID, IntegrationSettings
from apps.center_settings.repositories import IntegrationSettingsRepository
from shared.exceptions import ValidationFailed
from shared.utils import changed_values, decrypt_secret, encrypt_secret, snapshot

PLAIN_FIELDS = [
    "stripe_publishable_key",
    "smtp_host",
    "smtp_port",
    "smtp_username",
    "smtp_use_tls",
    "smtp_from_email",
    "smtp_from_name",
]
# Stripe Test Mode only (project decision 4.5): a live key is refused.
KEY_PREFIXES = {
    "stripe_publishable_key": ("pk_test_",),
    "stripe_secret_key": ("sk_test_", "rk_test_"),
    "stripe_webhook_secret": ("whsec_",),
}


class IntegrationSettingsService:
    """FR-SET-03 Configure the payment gateway keys and the mail server."""

    @staticmethod
    @transaction.atomic
    def update(*, actor, attrs, ip=None):
        """Plain fields are replaced. A secret left out stays as it is, an empty one is cleared.

        The activity log records which settings changed, never a secret value.
        """
        IntegrationSettingsService._check_keys(attrs)
        current = IntegrationSettingsRepository.get()
        row = current or IntegrationSettings()
        before = snapshot(row, PLAIN_FIELDS) if current else {}
        for field in PLAIN_FIELDS:
            value = attrs[field]
            setattr(row, field, value.strip() if isinstance(value, str) else value)
        old_value, new_value = changed_values(before, snapshot(row, PLAIN_FIELDS))
        for field in IntegrationSettings.SECRET_FIELDS:
            value = attrs.get(field, "").strip()
            if field in attrs and value != decrypt_secret(getattr(row, field)):
                setattr(row, field, encrypt_secret(value))
                new_value[field] = "changed" if value else "cleared"

        if new_value:
            IntegrationSettingsRepository.save(row)
            AuditService.log(
                action=ActivityLog.ACTION_INTEGRATION_SETTINGS_UPDATED,
                entity_type="integration_settings",
                entity_id=SINGLETON_ID,
                actor=actor,
                old_value=old_value if current else None,
                new_value=new_value,
                ip=ip,
            )
        return row

    @staticmethod
    def _check_keys(attrs):
        errors = {}
        for field, prefixes in KEY_PREFIXES.items():
            value = (attrs.get(field) or "").strip()
            if value and not value.startswith(prefixes):
                errors[field] = [f"Only Stripe Test Mode keys are accepted (starting with {' or '.join(prefixes)})."]
        if errors:
            raise ValidationFailed(
                "Only Stripe Test Mode keys are accepted.", code="invalid_gateway_key", details=errors
            )

from dataclasses import dataclass

from apps.center_settings.models import IntegrationSettings
from apps.center_settings.repositories import IntegrationSettingsRepository
from shared.utils import decrypt_secret


@dataclass(frozen=True)
class PaymentGatewayKeys:
    publishable_key: str
    secret_key: str
    webhook_secret: str


def current_integration_settings() -> IntegrationSettings:
    """The saved row, or an empty one (nothing configured) before the first save."""
    return IntegrationSettingsRepository.get() or IntegrationSettings()


def payment_gateway_keys() -> PaymentGatewayKeys:
    """The decrypted Stripe keys, read by the payment gateway on each call."""
    row = current_integration_settings()
    return PaymentGatewayKeys(
        publishable_key=row.stripe_publishable_key,
        secret_key=decrypt_secret(row.stripe_secret_key),
        webhook_secret=decrypt_secret(row.stripe_webhook_secret),
    )

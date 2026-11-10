from rest_framework import serializers

from apps.center_settings.models import CenterSettings, IntegrationSettings
from shared.utils import decrypt_secret


class CenterSettingsSerializer(serializers.ModelSerializer):
    work_start = serializers.TimeField(format="%H:%M")
    work_end = serializers.TimeField(format="%H:%M")

    class Meta:
        model = CenterSettings
        fields = ["name", "address", "contact_phones", "work_start", "work_end"]


def _hint(encrypted):
    """The last four characters of a stored secret, so the administrator recognizes it."""
    plain = decrypt_secret(encrypted)
    return f"…{plain[-4:]}" if plain else ""


class IntegrationSettingsSerializer(serializers.ModelSerializer):
    """Secrets never leave the server: only whether each one is set and its last four characters."""

    stripe_secret_key_set = serializers.SerializerMethodField()
    stripe_secret_key_hint = serializers.SerializerMethodField()
    stripe_webhook_secret_set = serializers.SerializerMethodField()
    stripe_webhook_secret_hint = serializers.SerializerMethodField()
    smtp_password_set = serializers.SerializerMethodField()

    class Meta:
        model = IntegrationSettings
        fields = [
            "stripe_publishable_key",
            "stripe_secret_key_set",
            "stripe_secret_key_hint",
            "stripe_webhook_secret_set",
            "stripe_webhook_secret_hint",
            "smtp_host",
            "smtp_port",
            "smtp_username",
            "smtp_password_set",
            "smtp_use_tls",
            "smtp_from_email",
        ]

    def get_stripe_secret_key_set(self, obj) -> bool:
        return bool(obj.stripe_secret_key)

    def get_stripe_secret_key_hint(self, obj) -> str:
        return _hint(obj.stripe_secret_key)

    def get_stripe_webhook_secret_set(self, obj) -> bool:
        return bool(obj.stripe_webhook_secret)

    def get_stripe_webhook_secret_hint(self, obj) -> str:
        return _hint(obj.stripe_webhook_secret)

    def get_smtp_password_set(self, obj) -> bool:
        return bool(obj.smtp_password)


class IntegrationSettingsWriteSerializer(serializers.Serializer):
    """A secret left out keeps its stored value; an empty string clears it."""

    stripe_publishable_key = serializers.CharField(max_length=255, allow_blank=True)
    stripe_secret_key = serializers.CharField(max_length=255, allow_blank=True, required=False, write_only=True)
    stripe_webhook_secret = serializers.CharField(max_length=255, allow_blank=True, required=False, write_only=True)
    smtp_host = serializers.CharField(max_length=255, allow_blank=True)
    smtp_port = serializers.IntegerField(min_value=1, max_value=65535)
    smtp_username = serializers.CharField(max_length=255, allow_blank=True)
    smtp_password = serializers.CharField(max_length=255, allow_blank=True, required=False, write_only=True)
    smtp_use_tls = serializers.BooleanField()
    smtp_from_email = serializers.EmailField(max_length=150, allow_blank=True)

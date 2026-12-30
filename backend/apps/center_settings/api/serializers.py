from rest_framework import serializers

from apps.center_settings.models import CalendarEntry, CenterSettings, IntegrationSettings
from shared.utils import decrypt_secret


class CenterSettingsSerializer(serializers.ModelSerializer):
    work_start = serializers.TimeField(format="%H:%M")
    work_end = serializers.TimeField(format="%H:%M")
    weekend_days = serializers.ListField(
        child=serializers.IntegerField(min_value=0, max_value=6),
        required=False,
        default=[4, 5],
        max_length=3,
        help_text="The weekly days off, Monday 0 … Sunday 6 (Friday 4 and Saturday 5 by default).",
    )

    class Meta:
        model = CenterSettings
        fields = [
            "name",
            "name_en",
            "address",
            "address_en",
            "about",
            "about_en",
            "contact_phones",
            "work_start",
            "work_end",
            "weekend_days",
        ]
        # `required=False` without a default: a text left out of a PUT keeps its value (the English is translated).
        extra_kwargs = {field: {"required": False} for field in ["name_en", "address_en", "about", "about_en"]}


class CalendarEntrySerializer(serializers.ModelSerializer):
    created_by_name = serializers.CharField(source="created_by.full_name", read_only=True, default=None)
    days = serializers.IntegerField(read_only=True)

    class Meta:
        model = CalendarEntry
        fields = [
            "id",
            "name",
            "name_en",
            "entry_type",
            "start_date",
            "end_date",
            "days",
            "repeats_yearly",
            "notes",
            "created_by_name",
            "created_at",
            "updated_at",
        ]


class CalendarEntryWriteSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150)
    name_en = serializers.CharField(max_length=200, required=False, allow_blank=True, help_text="Omit to translate.")
    entry_type = serializers.ChoiceField(choices=CalendarEntry.TYPE_CHOICES, default=CalendarEntry.TYPE_HOLIDAY)
    start_date = serializers.DateField()
    end_date = serializers.DateField(required=False, help_text="The same as start_date for a single day.")
    repeats_yearly = serializers.BooleanField(required=False, default=False)
    notes = serializers.CharField(max_length=300, required=False, allow_blank=True, default="")


class CalendarEntryUpdateSerializer(CalendarEntryWriteSerializer):
    name = serializers.CharField(max_length=150, required=False)
    entry_type = serializers.ChoiceField(choices=CalendarEntry.TYPE_CHOICES, required=False)
    start_date = serializers.DateField(required=False)
    repeats_yearly = serializers.BooleanField(required=False)
    notes = serializers.CharField(max_length=300, required=False, allow_blank=True)


class CalendarMonthQuerySerializer(serializers.Serializer):
    year = serializers.IntegerField(min_value=2000, max_value=2100)
    month = serializers.IntegerField(min_value=1, max_value=12)


class CalendarDaySerializer(serializers.Serializer):
    date = serializers.DateField()
    weekday = serializers.IntegerField(help_text="Monday 0 … Sunday 6.")
    kind = serializers.ChoiceField(choices=["WORKING", "WEEKEND", "HOLIDAY", "EXTRA_WORKDAY"])
    entries = serializers.ListField(child=serializers.DictField())


class CalendarMonthSerializer(serializers.Serializer):
    year = serializers.IntegerField()
    month = serializers.IntegerField()
    work_start = serializers.TimeField(format="%H:%M")
    work_end = serializers.TimeField(format="%H:%M")
    weekend_days = serializers.ListField(child=serializers.IntegerField())
    working_days = serializers.IntegerField()
    days = CalendarDaySerializer(many=True)


class ExpectedDateQuerySerializer(serializers.Serializer):
    days = serializers.IntegerField(min_value=1, max_value=365, help_text="Working days, as a service declares them.")
    start = serializers.DateTimeField(required=False, help_text="Now by default.")


class ExpectedDateSerializer(serializers.Serializer):
    start = serializers.DateTimeField()
    working_days = serializers.IntegerField()
    due_at = serializers.DateTimeField()
    calendar_days = serializers.IntegerField()
    daily_working_minutes = serializers.IntegerField()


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
    smtp_configured = serializers.SerializerMethodField(
        help_text="The server, the sender address and the password are saved, so emails can go out."
    )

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
            "smtp_from_name",
            "smtp_configured",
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

    def get_smtp_configured(self, obj) -> bool:
        return bool(obj.smtp_host and obj.smtp_from_email and obj.smtp_password)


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
    smtp_from_name = serializers.CharField(max_length=150, allow_blank=True, required=False, default="")

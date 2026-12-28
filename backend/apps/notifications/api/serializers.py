from django.utils import timezone
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.notifications.models import Notification
from apps.requests.models import Request


class NotificationSerializer(serializers.ModelSerializer):
    """The result of the email stays in the activity log; the user sees the notification."""

    is_read = serializers.BooleanField(read_only=True)

    class Meta:
        model = Notification
        fields = ["id", "event", "title", "body", "is_read", "read_at", "created_at", "request_id"]


class RelatedRequestSerializer(serializers.ModelSerializer):
    """UC-53: what an alert shows about its request. The employee's name goes to staff only."""

    service_name = serializers.CharField(source="service.name", read_only=True)
    service_name_en = serializers.CharField(source="service.name_en", read_only=True)
    is_open = serializers.BooleanField(read_only=True)
    days_overdue = serializers.SerializerMethodField()
    assigned_to_name = serializers.SerializerMethodField()

    class Meta:
        model = Request
        fields = [
            "id",
            "reference_number",
            "service_name",
            "service_name_en",
            "status",
            "is_open",
            "due_at",
            "days_overdue",
            "assigned_to_name",
        ]

    def get_days_overdue(self, obj) -> int:
        if not obj.is_open or obj.due_at is None or obj.due_at >= timezone.now():
            return 0
        return (timezone.now() - obj.due_at).days

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_assigned_to_name(self, obj):
        if self.context.get("hide_staff") or obj.assigned_to_id is None:
            return None
        return obj.assigned_to.full_name


class OpenNotificationSerializer(serializers.Serializer):
    notification = NotificationSerializer()
    request = RelatedRequestSerializer(allow_null=True, help_text="Null when it is no longer within the user's scope.")
    unread_count = serializers.IntegerField()


class NotificationQuerySerializer(serializers.Serializer):
    unread = serializers.BooleanField(required=False)


class PreviewSerializer(serializers.Serializer):
    subject = serializers.CharField()
    body = serializers.CharField()


class TemplateSerializer(serializers.Serializer):
    event = serializers.ChoiceField(choices=Notification.EVENT_CHOICES)
    subject = serializers.CharField()
    body = serializers.CharField()
    allowed_placeholders = serializers.ListField(child=serializers.CharField())
    is_default = serializers.BooleanField()
    updated_at = serializers.DateTimeField(allow_null=True)
    preview = PreviewSerializer(help_text="The text filled with sample data.")
    sample_values = serializers.DictField(
        child=serializers.CharField(), help_text="The sample value of each allowed placeholder, for a live preview."
    )


class TemplateUpdateSerializer(serializers.Serializer):
    subject = serializers.CharField(allow_blank=True, trim_whitespace=False)
    body = serializers.CharField(allow_blank=True, trim_whitespace=False)


class TestEmailSerializer(serializers.Serializer):
    to = serializers.EmailField(max_length=150, help_text="The address the test email goes to.")


class DelayAlertPolicySerializer(serializers.Serializer):
    due_soon_hours = serializers.IntegerField(
        min_value=0, max_value=200, help_text="Working hours before the due date; 0 turns the warning off."
    )
    escalate_after_hours = serializers.IntegerField(
        min_value=0, max_value=500, help_text="Working hours late before the System Administrator is alerted."
    )
    repeat_every_hours = serializers.IntegerField(
        min_value=0, max_value=500, help_text="Working hours between reminders while late; 0 = no reminders."
    )
    updated_at = serializers.DateTimeField(read_only=True, allow_null=True)

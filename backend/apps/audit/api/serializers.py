from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.audit.models import ActivityLog


class ActivityLogSerializer(serializers.ModelSerializer):
    """An entry, read-only. The IP address is shown to the System Administrator only (UC-67)."""

    user_name = serializers.SerializerMethodField()
    user_role = serializers.SerializerMethodField()
    department_name = serializers.SerializerMethodField()
    ip_address = serializers.SerializerMethodField()

    class Meta:
        model = ActivityLog
        fields = [
            "id",
            "created_at",
            "user_id",
            "user_name",
            "user_role",
            "department_id",
            "department_name",
            "action",
            "entity_type",
            "entity_id",
            "old_value",
            "new_value",
            "ip_address",
        ]

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_user_name(self, obj):
        return obj.user.full_name if obj.user_id else None

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_user_role(self, obj):
        return obj.user.role if obj.user_id else None

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_department_name(self, obj):
        return self.context.get("department_names", {}).get(obj.department_id)

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_ip_address(self, obj):
        return obj.ip_address if self.context.get("show_ip") else None


class ActivityLogQuerySerializer(serializers.Serializer):
    user = serializers.IntegerField(required=False, min_value=1)
    department = serializers.IntegerField(required=False, min_value=1, help_text="System Administrator only.")
    action = serializers.CharField(required=False, allow_blank=True, max_length=100)
    date_from = serializers.DateField(required=False)
    date_to = serializers.DateField(required=False)


class LogFilterOptionSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
    role = serializers.CharField(required=False)


class ActivityLogFiltersSerializer(serializers.Serializer):
    actions = serializers.ListField(child=serializers.CharField())
    users = LogFilterOptionSerializer(many=True)
    departments = LogFilterOptionSerializer(many=True, allow_null=True)

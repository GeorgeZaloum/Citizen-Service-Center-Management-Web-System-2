from rest_framework import serializers

from apps.archive.models import ArchivedRequest, MonthlyArchive
from apps.requests.models import Request

FINAL_STATUS_CHOICES = [
    (Request.STATUS_COMPLETED, "Completed"),
    (Request.STATUS_REJECTED, "Rejected"),
]


class ArchivedRequestSerializer(serializers.ModelSerializer):
    """A row of the archive search."""

    service_name_en = serializers.CharField(source="request.service.name_en", read_only=True)
    department_name = serializers.CharField(source="department.name", read_only=True)
    department_name_en = serializers.CharField(source="department.name_en", read_only=True)
    final_status = serializers.ChoiceField(choices=FINAL_STATUS_CHOICES, read_only=True)

    class Meta:
        model = ArchivedRequest
        fields = [
            "id",
            "request_id",
            "reference_number",
            "citizen_name",
            "service_name",
            "service_name_en",
            "department_name",
            "department_name_en",
            "final_status",
            "submitted_at",
            "closed_at",
        ]


class ArchivedRequestDetailSerializer(ArchivedRequestSerializer):
    """The frozen record; its files open through `requests/{request_id}/attachments/{id}/` and
    `requests/{request_id}/result-document/`, which check the scope and record each access (FR-ARC-03)."""

    record = serializers.JSONField(read_only=True)

    class Meta(ArchivedRequestSerializer.Meta):
        fields = [*ArchivedRequestSerializer.Meta.fields, "citizen_national_id", "record", "archived_at"]


class ArchiveQuerySerializer(serializers.Serializer):
    search = serializers.CharField(
        required=False, max_length=150, help_text="Reference number, citizen name or national ID, service name."
    )
    status = serializers.ChoiceField(choices=FINAL_STATUS_CHOICES, required=False)
    closed_from = serializers.DateField(required=False)
    closed_to = serializers.DateField(required=False)
    department_id = serializers.IntegerField(required=False, help_text="System Administrator only.")

    def validate(self, attrs):
        if attrs.get("closed_from") and attrs.get("closed_to") and attrs["closed_from"] > attrs["closed_to"]:
            raise serializers.ValidationError({"closed_to": ["The end date must not be before the start date."]})
        return attrs


class MonthlyArchiveSerializer(serializers.ModelSerializer):
    period = serializers.DateField(format="%Y-%m")
    started_by_name = serializers.CharField(source="started_by.full_name", read_only=True, default=None)

    class Meta:
        model = MonthlyArchive
        fields = [
            "id",
            "period",
            "status",
            "trigger",
            "started_by_name",
            "started_at",
            "finished_at",
            "counts",
            "total_records",
            "package_size",
            "sha256",
            "previous_sha256",
            "error",
            "attempts",
        ]


class MonthlyArchiveRunSerializer(serializers.Serializer):
    period = serializers.DateField(help_text="Any day of the month to archive; the month must have ended.")


class ArchivePolicySerializer(serializers.Serializer):
    enabled = serializers.BooleanField()
    quiet_start = serializers.TimeField(format="%H:%M")
    quiet_end = serializers.TimeField(format="%H:%M")
    idle_minutes = serializers.IntegerField(min_value=5, max_value=240)
    max_recent_actions = serializers.IntegerField(min_value=0, max_value=100)
    updated_at = serializers.DateTimeField(read_only=True, allow_null=True)


class ArchiveScheduleSerializer(serializers.Serializer):
    policy = ArchivePolicySerializer()
    may_run_now = serializers.BooleanField()
    reason = serializers.CharField(allow_blank=True)
    next_window = serializers.DateTimeField(allow_null=True)
    pending_periods = serializers.ListField(child=serializers.DateField(format="%Y-%m"))


class VerificationSerializer(serializers.Serializer):
    valid = serializers.BooleanField()
    checks = serializers.DictField(child=serializers.BooleanField())

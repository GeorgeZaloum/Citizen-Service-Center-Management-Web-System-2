from rest_framework import serializers

from apps.archive.models import ArchivedRequest
from apps.requests.models import Request

FINAL_STATUS_CHOICES = [
    (Request.STATUS_COMPLETED, "Completed"),
    (Request.STATUS_REJECTED, "Rejected"),
]


class ArchivedRequestSerializer(serializers.ModelSerializer):
    """A row of the archive search."""

    department_name = serializers.CharField(source="department.name", read_only=True)
    final_status = serializers.ChoiceField(choices=FINAL_STATUS_CHOICES, read_only=True)

    class Meta:
        model = ArchivedRequest
        fields = [
            "id",
            "request_id",
            "reference_number",
            "citizen_name",
            "service_name",
            "department_name",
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

from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.feedback.models import Complaint, Rating
from apps.feedback.selectors import complaint_timeline


# ---------------------------------------------------------------------- ratings (UC-55)
class RatingSerializer(serializers.ModelSerializer):
    """The saved rating, read-only. The employee's name is never part of it (UC-55 step 2)."""

    class Meta:
        model = Rating
        fields = ["id", "request_id", "service_score", "employee_score", "comment", "created_at"]


class RatingStateSerializer(serializers.Serializer):
    available = serializers.BooleanField(help_text="True when the form may be shown (completed and not rated).")
    rating = RatingSerializer(allow_null=True)


class RatingCreateSerializer(serializers.Serializer):
    service_score = serializers.IntegerField(help_text="1 – 5.")
    employee_score = serializers.IntegerField(help_text="1 – 5.")
    comment = serializers.CharField(required=False, allow_blank=True, default="", trim_whitespace=False)


# ---------------------------------------------------------------------- the citizen's complaints (UC-56, UC-57)
class ComplaintCreateSerializer(serializers.Serializer):
    request_id = serializers.IntegerField()
    subject_type = serializers.CharField(allow_blank=True)
    text = serializers.CharField(allow_blank=True, trim_whitespace=False)


class MyComplaintSerializer(serializers.ModelSerializer):
    """What the citizen sees: never the name of a member of staff (UC-57)."""

    reference_number = serializers.CharField(source="request.reference_number", read_only=True)
    service_name = serializers.CharField(source="request.service.name", read_only=True)
    service_name_en = serializers.CharField(source="request.service.name_en", read_only=True)

    class Meta:
        model = Complaint
        fields = [
            "id",
            "number",
            "request_id",
            "reference_number",
            "service_name",
            "service_name_en",
            "subject_type",
            "status",
            "text",
            "action_taken",
            "created_at",
            "closed_at",
        ]


class ActiveComplaintSerializer(serializers.ModelSerializer):
    class Meta:
        model = Complaint
        fields = ["id", "number", "status", "created_at"]


class SubjectOptionSerializer(serializers.Serializer):
    subject_type = serializers.ChoiceField(choices=Complaint.SUBJECT_CHOICES)
    available = serializers.BooleanField()
    active_complaint = ActiveComplaintSerializer(allow_null=True)


class ComplaintOptionsSerializer(serializers.Serializer):
    request_id = serializers.IntegerField(source="request.id")
    reference_number = serializers.CharField(source="request.reference_number")
    subjects = SubjectOptionSerializer(many=True)


# ---------------------------------------------------------------------- the managers (UC-58, UC-59)
class ComplaintRowSerializer(serializers.ModelSerializer):
    reference_number = serializers.CharField(source="request.reference_number", read_only=True)
    service_name = serializers.CharField(source="request.service.name", read_only=True)
    service_name_en = serializers.CharField(source="request.service.name_en", read_only=True)
    department_name = serializers.CharField(source="department.name", read_only=True)
    department_name_en = serializers.CharField(source="department.name_en", read_only=True)
    citizen_name = serializers.CharField(source="citizen.full_name", read_only=True)
    subject_name = serializers.SerializerMethodField()

    class Meta:
        model = Complaint
        fields = [
            "id",
            "number",
            "request_id",
            "reference_number",
            "service_name",
            "service_name_en",
            "department_id",
            "department_name",
            "department_name_en",
            "citizen_name",
            "subject_type",
            "subject_name",
            "routed_to",
            "status",
            "created_at",
            "closed_at",
        ]

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_subject_name(self, obj):
        return obj.subject_user.full_name if obj.subject_user_id else None


class TimelineStepSerializer(serializers.Serializer):
    from_status = serializers.CharField(allow_null=True)
    to_status = serializers.CharField()
    changed_by_name = serializers.CharField(allow_null=True)
    note = serializers.CharField()
    created_at = serializers.DateTimeField()


class ComplaintRequestSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    reference_number = serializers.CharField()
    service_name = serializers.CharField()
    status = serializers.CharField()
    submitted_at = serializers.DateTimeField(allow_null=True)
    closed_at = serializers.DateTimeField(allow_null=True)
    assigned_to_name = serializers.CharField(allow_null=True)
    timeline = TimelineStepSerializer(many=True)
    rating = RatingSerializer(allow_null=True)


class ComplaintDetailSerializer(ComplaintRowSerializer):
    """UC-58 step 2: the complaint, the citizen, the request with its history and its rating."""

    citizen_phone = serializers.CharField(source="citizen.phone", read_only=True)
    handled_by_name = serializers.SerializerMethodField()
    can_handle = serializers.SerializerMethodField()
    request = serializers.SerializerMethodField()

    class Meta(ComplaintRowSerializer.Meta):
        fields = [
            *ComplaintRowSerializer.Meta.fields,
            "text",
            "action_taken",
            "citizen_phone",
            "handled_by_name",
            "can_handle",
            "request",
        ]

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_handled_by_name(self, obj):
        return obj.handled_by.full_name if obj.handled_by_id else None

    def get_can_handle(self, obj) -> bool:
        return bool(self.context.get("can_handle"))

    @extend_schema_field(ComplaintRequestSerializer)
    def get_request(self, obj):
        request = obj.request
        rating = getattr(request, "rating", None) if hasattr(request, "rating") else None
        changes = complaint_timeline(request)
        return {
            "id": request.id,
            "reference_number": request.reference_number,
            "service_name": request.service.name,
            "status": request.status,
            "submitted_at": request.submitted_at,
            "closed_at": request.closed_at,
            "assigned_to_name": request.assigned_to.full_name if request.assigned_to_id else None,
            "timeline": [
                {
                    "from_status": change.from_status,
                    "to_status": change.to_status,
                    "changed_by_name": change.changed_by.full_name if change.changed_by_id else None,
                    "note": change.note,
                    "created_at": change.created_at,
                }
                for change in changes
            ],
            "rating": RatingSerializer(rating).data if rating else None,
        }


class ComplaintQuerySerializer(serializers.Serializer):
    """Status, subject and level are column filters (COMPLAINT_COLUMNS)."""

    department = serializers.IntegerField(required=False, min_value=1, help_text="System Administrator only.")
    search = serializers.CharField(required=False, allow_blank=True, max_length=100)


class OpenByDepartmentSerializer(serializers.Serializer):
    department_id = serializers.IntegerField()
    department_name = serializers.CharField()
    open = serializers.IntegerField()


class CloseComplaintSerializer(serializers.Serializer):
    action = serializers.CharField(allow_blank=True, trim_whitespace=False)

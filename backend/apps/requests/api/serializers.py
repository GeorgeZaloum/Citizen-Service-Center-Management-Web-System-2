from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.payments.models import Payment
from apps.payments.selectors import PAYMENT_STATE_CHOICES, amount_due, payment_state
from apps.requests.models import DocumentRequest, InternalNote, Request, RequestAttachment, RequestStatusChange
from apps.requests.selectors import form_answers
from apps.requests.services import RequestAssignmentService, RequestDecisionService, RequestSubmissionService


class PersonSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    full_name = serializers.CharField()


class ApplicantSerializer(PersonSerializer):
    national_id = serializers.CharField()
    phone = serializers.CharField()
    email = serializers.EmailField()


class PaymentStateMixin(serializers.Serializer):
    """What the request costs and whether the gateway confirmed its payment (FR-PAY-03, FR-PAY-04)."""

    amount_due = serializers.SerializerMethodField(help_text="Fee + stamps of the request's version, new SYP.")
    payment_state = serializers.SerializerMethodField()

    def get_amount_due(self, obj) -> int:
        return amount_due(obj)

    @extend_schema_field(serializers.ChoiceField(choices=PAYMENT_STATE_CHOICES))
    def get_payment_state(self, obj) -> str:
        return payment_state(obj)


# ---------------------------------------------------------------------- output (staff)
class RequestSerializer(PaymentStateMixin, serializers.ModelSerializer):
    """A row of the department's requests list, oldest first (FR-PRC-01, FR-PRC-09, FR-PRC-11)."""

    service_name = serializers.CharField(source="service.name", read_only=True)
    service_name_en = serializers.CharField(source="service.name_en", read_only=True)
    department_name = serializers.CharField(source="department.name", read_only=True)
    department_name_en = serializers.CharField(source="department.name_en", read_only=True)
    citizen_name = serializers.CharField(source="citizen.full_name", read_only=True)
    assigned_to = PersonSerializer(read_only=True, allow_null=True)
    is_overdue = serializers.BooleanField(read_only=True)
    actions = serializers.SerializerMethodField(help_text="TAKE for an employee, REASSIGN for a Department Manager.")

    class Meta:
        model = Request
        fields = [
            "id",
            "reference_number",
            "status",
            "service_name",
            "service_name_en",
            "department_name",
            "department_name_en",
            "citizen_name",
            "assigned_to",
            "amount_due",
            "payment_state",
            "submitted_at",
            "due_at",
            "is_overdue",
            "closed_at",
            "actions",
        ]

    def get_actions(self, obj) -> list[str]:
        return RequestAssignmentService.allowed_actions(obj, self.context["request"].user)


class RequestAttachmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = RequestAttachment
        fields = ["id", "name", "requirement_id", "document_request_id", "item_index", "uploaded_at"]


class StatusChangeSerializer(serializers.ModelSerializer):
    changed_by = PersonSerializer(read_only=True, allow_null=True)

    class Meta:
        model = RequestStatusChange
        fields = ["from_status", "to_status", "changed_by", "note", "created_at"]


class DocumentRequestSerializer(serializers.ModelSerializer):
    class Meta:
        model = DocumentRequest
        fields = ["id", "items", "reason", "created_at", "fulfilled_at"]


class InternalNoteSerializer(serializers.ModelSerializer):
    author = PersonSerializer(read_only=True)

    class Meta:
        model = InternalNote
        fields = ["id", "author", "text", "created_at"]


class FormAnswerSerializer(serializers.Serializer):
    label = serializers.CharField()
    label_en = serializers.CharField(allow_blank=True, default="")
    field_type = serializers.CharField()
    value = serializers.JSONField(allow_null=True)


class RequestDetailSerializer(RequestSerializer):
    """UC-29: everything the employee needs to decide, read from the version the request was
    submitted under, with the decisions allowed to the caller now."""

    service_id = serializers.IntegerField(read_only=True)
    service_version = serializers.IntegerField(source="service_version.number", read_only=True)
    form_answers = serializers.SerializerMethodField()
    applicant = ApplicantSerializer(source="citizen", read_only=True)
    identity_document_sides = serializers.SerializerMethodField()
    attachments = RequestAttachmentSerializer(many=True, read_only=True)
    status_history = StatusChangeSerializer(source="status_changes", many=True, read_only=True)
    document_requests = DocumentRequestSerializer(many=True, read_only=True)
    internal_notes = InternalNoteSerializer(many=True, read_only=True)
    has_result_document = serializers.SerializerMethodField()
    decisions = serializers.SerializerMethodField()

    class Meta(RequestSerializer.Meta):
        fields = [
            *RequestSerializer.Meta.fields,
            "service_id",
            "service_version",
            "form_answers",
            "applicant",
            "identity_document_sides",
            "attachments",
            "status_history",
            "document_requests",
            "rejection_reason",
            "appointment_at",
            "appointment_notes",
            "has_result_document",
            "internal_notes",
            "decisions",
        ]

    def get_form_answers(self, obj) -> list[dict]:
        return FormAnswerSerializer(form_answers(obj), many=True).data

    def get_identity_document_sides(self, obj) -> list[str]:
        return sorted(document.side for document in obj.citizen.identity_documents.all())

    def get_has_result_document(self, obj) -> bool:
        return bool(obj.result_document)

    def get_decisions(self, obj) -> list[str]:
        return RequestDecisionService.allowed_decisions(obj, self.context["request"].user)


class AssignableEmployeeSerializer(PersonSerializer):
    open_requests = serializers.IntegerField(help_text="Open requests the employee holds now.")


# ---------------------------------------------------------------------- output (citizen)
class CitizenRequestSerializer(PaymentStateMixin, serializers.ModelSerializer):
    """FR-REQ-07: a row of the citizen's own requests and drafts."""

    service_name = serializers.CharField(source="service.name", read_only=True)
    service_name_en = serializers.CharField(source="service.name_en", read_only=True)
    department_name = serializers.CharField(source="department.name", read_only=True)
    department_name_en = serializers.CharField(source="department.name_en", read_only=True)

    class Meta:
        model = Request
        fields = [
            "id",
            "reference_number",
            "status",
            "service_id",
            "service_name",
            "service_name_en",
            "department_name",
            "department_name_en",
            "amount_due",
            "payment_state",
            "created_at",
            "submitted_at",
            "closed_at",
        ]


class CitizenFormAnswerSerializer(FormAnswerSerializer):
    """An answer with its field of the draft's version, so the form is drawn from that version (FR-REQ-01)."""

    field_id = serializers.IntegerField()
    is_required = serializers.BooleanField()
    help_text = serializers.CharField(allow_blank=True)
    options = serializers.ListField(child=serializers.CharField(), help_text="Drop-down list only.")
    help_text_en = serializers.CharField(allow_blank=True, default="")
    options_en = serializers.ListField(child=serializers.CharField(allow_blank=True), default=list)


class RequirementSerializer(serializers.Serializer):
    """A document the service version asks for, and whether the citizen uploaded it."""

    id = serializers.IntegerField()
    name = serializers.CharField()
    description = serializers.CharField()
    name_en = serializers.CharField(allow_blank=True, default="")
    description_en = serializers.CharField(allow_blank=True, default="")
    allowed_types = serializers.ListField(child=serializers.CharField())
    max_size_mb = serializers.IntegerField()
    is_required = serializers.BooleanField()
    attachment_id = serializers.IntegerField(allow_null=True)


class StampLineSerializer(serializers.Serializer):
    code = serializers.CharField()
    name = serializers.CharField()
    name_en = serializers.CharField(allow_blank=True, default="")
    price = serializers.IntegerField()
    quantity = serializers.IntegerField()


class CostSerializer(serializers.Serializer):
    fee = serializers.IntegerField()
    stamp_value = serializers.IntegerField()
    stamps = StampLineSerializer(many=True)
    total = serializers.IntegerField()


class MissingItemsSerializer(serializers.Serializer):
    fields = serializers.ListField(child=serializers.IntegerField(), help_text="Required field ids not answered.")
    attachments = serializers.ListField(child=serializers.IntegerField(), help_text="Required documents missing.")


class CitizenPaymentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Payment
        fields = [
            "id",
            "amount",
            "currency",
            "status",
            "receipt_number",
            "failure_reason",
            "created_at",
            "paid_at",
            "refunded_at",
        ]


class CitizenDocumentRequestSerializer(DocumentRequestSerializer):
    files = RequestAttachmentSerializer(many=True, read_only=True)

    class Meta(DocumentRequestSerializer.Meta):
        fields = [*DocumentRequestSerializer.Meta.fields, "files"]


class CitizenRequestDetailSerializer(CitizenRequestSerializer):
    """The citizen's own request: the review before submission (FR-REQ-03), then its outcome.

    Never the internal notes, the assigned employee or the status history, which has its own view (FR-TRK-02).
    """

    service_version = serializers.IntegerField(source="service_version.number", read_only=True)
    form_answers = serializers.SerializerMethodField()
    required_attachments = serializers.SerializerMethodField()
    attachments = RequestAttachmentSerializer(many=True, read_only=True)
    cost = serializers.SerializerMethodField()
    missing = serializers.SerializerMethodField()
    payments = CitizenPaymentSerializer(many=True, read_only=True)
    document_requests = CitizenDocumentRequestSerializer(many=True, read_only=True)
    has_result_document = serializers.SerializerMethodField()
    actions = serializers.SerializerMethodField()

    class Meta(CitizenRequestSerializer.Meta):
        fields = [
            *CitizenRequestSerializer.Meta.fields,
            "service_version",
            "form_answers",
            "required_attachments",
            "attachments",
            "cost",
            "missing",
            "payments",
            "document_requests",
            "rejection_reason",
            "appointment_at",
            "appointment_notes",
            "has_result_document",
            "actions",
        ]

    def get_form_answers(self, obj) -> list[dict]:
        return CitizenFormAnswerSerializer(form_answers(obj), many=True).data

    def get_required_attachments(self, obj) -> list[dict]:
        uploaded = {item.requirement_id: item.id for item in obj.attachments.all() if item.requirement_id}
        items = [
            {**item, "attachment_id": uploaded.get(item["id"])}
            for item in obj.service_version.definition.get("required_attachments", [])
        ]
        return RequirementSerializer(items, many=True).data

    def get_cost(self, obj) -> dict:
        definition = obj.service_version.definition
        cost = {
            "fee": definition.get("fee", 0),
            "stamp_value": definition.get("stamp_value", 0),
            "stamps": definition.get("stamps", []),
            "total": amount_due(obj),
        }
        return CostSerializer(cost).data

    @extend_schema_field(MissingItemsSerializer(allow_null=True))
    def get_missing(self, obj):
        """Only for a draft: what still stops it from being submitted."""
        if obj.status != Request.STATUS_DRAFT:
            return None
        return MissingItemsSerializer(RequestSubmissionService.missing_items(obj)).data

    def get_has_result_document(self, obj) -> bool:
        return bool(obj.result_document)

    def get_actions(self, obj) -> list[str]:
        return RequestSubmissionService.allowed_actions(obj)


class TrackingSerializer(PaymentStateMixin, serializers.ModelSerializer):
    """FR-TRK-01: the current state of the citizen's request and what is required of them now."""

    service_name = serializers.CharField(source="service.name", read_only=True)
    service_name_en = serializers.CharField(source="service.name_en", read_only=True)
    actions = serializers.SerializerMethodField()

    class Meta:
        model = Request
        fields = [
            "id",
            "reference_number",
            "service_name",
            "service_name_en",
            "status",
            "submitted_at",
            "due_at",
            "amount_due",
            "payment_state",
            "actions",
        ]

    def get_actions(self, obj) -> list[str]:
        return RequestSubmissionService.allowed_actions(obj)


class TimelineStageSerializer(serializers.Serializer):
    """FR-TRK-02: never the staff member who performed the step."""

    status = serializers.ChoiceField(choices=Request.STATUS_CHOICES)
    at = serializers.DateTimeField()
    note = serializers.CharField(allow_blank=True)
    items = serializers.ListField(child=serializers.DictField(), help_text="Documents asked for at this stage.")


class TimelineSerializer(serializers.Serializer):
    reference_number = serializers.CharField()
    current_status = serializers.ChoiceField(choices=Request.STATUS_CHOICES)
    has_result_document = serializers.BooleanField()
    appointment_at = serializers.DateTimeField(allow_null=True)
    appointment_notes = serializers.CharField(allow_blank=True)
    stages = TimelineStageSerializer(many=True)


# ---------------------------------------------------------------------- input
class RequestListQuerySerializer(serializers.Serializer):
    """Status, employee and department are column filters (REQUEST_COLUMNS), several values allowed."""

    search = serializers.CharField(
        required=False, max_length=150, help_text="Reference number, applicant name or service name."
    )
    assigned_to_me = serializers.BooleanField(required=False)
    unassigned = serializers.BooleanField(required=False)


class TrackQuerySerializer(serializers.Serializer):
    reference_number = serializers.RegexField(r"^REQ-\d{4}-\d{6,}$", max_length=30, help_text="REQ-year-six digits.")


class ReassignSerializer(serializers.Serializer):
    employee_id = serializers.IntegerField()
    reason = serializers.CharField(max_length=500, allow_blank=True)


class DraftCreateSerializer(serializers.Serializer):
    service_id = serializers.IntegerField()
    form_data = serializers.DictField(
        child=serializers.JSONField(allow_null=True), required=False, default=dict, help_text="Answers by field id."
    )


class DraftUpdateSerializer(serializers.Serializer):
    form_data = serializers.DictField(
        child=serializers.JSONField(allow_null=True), help_text="Answers by field id; null or empty removes one."
    )


class AttachmentUploadSerializer(serializers.Serializer):
    requirement_id = serializers.IntegerField(help_text="Id of the required attachment in the service version.")
    file = serializers.FileField()


class RequestedDocumentUploadSerializer(serializers.Serializer):
    item_index = serializers.IntegerField(min_value=0, help_text="Position of the document in the employee's list.")
    file = serializers.FileField()


class CancelSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")


class RequiredDocumentSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150)
    description = serializers.CharField(max_length=300, required=False, allow_blank=True, default="")


class RequestDocumentsSerializer(serializers.Serializer):
    items = RequiredDocumentSerializer(many=True, allow_empty=False)
    reason = serializers.CharField(max_length=1000)


class RejectSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=2000, allow_blank=True)


class CompleteSerializer(serializers.Serializer):
    """multipart/form-data: either `result_document` (PDF) or `appointment_at`."""

    result_document = serializers.FileField(required=False)
    appointment_at = serializers.DateTimeField(required=False)
    appointment_notes = serializers.CharField(max_length=300, required=False, allow_blank=True, default="")


class NoteSerializer(serializers.Serializer):
    text = serializers.CharField(allow_blank=True, trim_whitespace=False, max_length=5000)

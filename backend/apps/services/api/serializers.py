from rest_framework import serializers

from apps.departments.models import Department
from apps.services.models import RequiredAttachment, Service, ServiceField, ServiceStamp, StampType
from apps.services.services import ServiceService

MAX_COMPLETION_DAYS = 365
MAX_STAMP_QUANTITY = 99
MAX_AMOUNT = 10_000_000


# ---------------------------------------------------------------------- output
class ServiceFieldSerializer(serializers.ModelSerializer):
    class Meta:
        model = ServiceField
        fields = ["id", "label", "field_type", "is_required", "help_text", "options", "order"]


class RequiredAttachmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = RequiredAttachment
        fields = ["id", "name", "description", "allowed_types", "max_size_mb", "is_required", "order"]


class StampTypeSerializer(serializers.ModelSerializer):
    class Meta:
        model = StampType
        fields = ["id", "code", "name", "price", "description"]


class ServiceStampSerializer(serializers.ModelSerializer):
    """One chosen stamp kind with its quantity; `total` = quantity × unit price."""

    stamp_type_id = serializers.IntegerField(read_only=True)
    code = serializers.CharField(source="stamp_type.code", read_only=True)
    name = serializers.CharField(source="stamp_type.name", read_only=True)
    unit_price = serializers.IntegerField(source="stamp_type.price", read_only=True)
    total = serializers.IntegerField(read_only=True)

    class Meta:
        model = ServiceStamp
        fields = ["stamp_type_id", "code", "name", "unit_price", "quantity", "total"]


class ServiceSerializer(serializers.ModelSerializer):
    """A row of the services list (UC-26 step 2 and the department's services page)."""

    department_id = serializers.IntegerField(read_only=True)
    department_name = serializers.CharField(source="department.name", read_only=True)
    is_free = serializers.BooleanField(read_only=True)
    total_cost = serializers.IntegerField(read_only=True, help_text="Fee + stamps, new Syrian pounds.")
    request_count = serializers.IntegerField(read_only=True, default=0)
    open_request_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Service
        fields = [
            "id",
            "name",
            "description",
            "department_id",
            "department_name",
            "completion_days",
            "fee",
            "stamp_value",
            "total_cost",
            "is_free",
            "status",
            "suspended_by_admin",
            "suspension_reason",
            "current_version",
            "request_count",
            "open_request_count",
            "created_at",
            "updated_at",
        ]


class ServiceDetailSerializer(ServiceSerializer):
    """The service page: its definition and the actions allowed to the caller now."""

    form_fields = ServiceFieldSerializer(source="fields", many=True, read_only=True)
    required_attachments = RequiredAttachmentSerializer(many=True, read_only=True)
    stamps = ServiceStampSerializer(many=True, read_only=True)
    actions = serializers.SerializerMethodField()

    class Meta(ServiceSerializer.Meta):
        fields = [*ServiceSerializer.Meta.fields, "stamps", "form_fields", "required_attachments", "actions"]

    def get_actions(self, obj) -> list[str]:
        return ServiceService.allowed_actions(obj, self.context["request"].user)


class CatalogServiceSerializer(serializers.ModelSerializer):
    """A service as the citizen sees it (UC-27 list, UC-23 preview, UC-28 details)."""

    department_id = serializers.IntegerField(read_only=True)
    department_name = serializers.CharField(source="department.name", read_only=True)
    is_free = serializers.BooleanField(read_only=True)
    total_cost = serializers.IntegerField(read_only=True, help_text="Fee + stamps, new Syrian pounds.")

    class Meta:
        model = Service
        fields = [
            "id",
            "name",
            "description",
            "department_id",
            "department_name",
            "completion_days",
            "fee",
            "stamp_value",
            "total_cost",
            "is_free",
        ]


class CatalogDepartmentSerializer(serializers.ModelSerializer):
    """A department as visitors see it: what it offers and how many active services it has."""

    service_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Department
        fields = ["id", "name", "description", "authority", "service_count"]
        read_only_fields = fields


class CatalogServiceDetailSerializer(CatalogServiceSerializer):
    form_fields = ServiceFieldSerializer(source="fields", many=True, read_only=True)
    required_attachments = RequiredAttachmentSerializer(many=True, read_only=True)
    version = serializers.IntegerField(source="current_version", read_only=True)
    stamps = ServiceStampSerializer(many=True, read_only=True)

    class Meta(CatalogServiceSerializer.Meta):
        fields = [*CatalogServiceSerializer.Meta.fields, "version", "stamps", "form_fields", "required_attachments"]


# ---------------------------------------------------------------------- input
class ServiceListQuerySerializer(serializers.Serializer):
    search = serializers.CharField(required=False, max_length=150)
    status = serializers.ChoiceField(choices=Service.STATUS_CHOICES, required=False)
    department_id = serializers.IntegerField(required=False, min_value=1, help_text="System Administrator only.")


class CatalogQuerySerializer(serializers.Serializer):
    search = serializers.CharField(required=False, max_length=150)
    department_id = serializers.IntegerField(required=False, min_value=1)


class StampChoiceSerializer(serializers.Serializer):
    stamp_type_id = serializers.IntegerField(min_value=1)
    quantity = serializers.IntegerField(min_value=1, max_value=MAX_STAMP_QUANTITY)


class ServiceWriteSerializer(serializers.Serializer):
    """UC-20 and UC-24. Amounts are in new Syrian pounds; the stamp value is the total of the
    chosen stamps. "Free of charge" means no fee and no stamps."""

    name = serializers.CharField(max_length=150)
    description = serializers.CharField()
    completion_days = serializers.IntegerField(min_value=1, max_value=MAX_COMPLETION_DAYS)
    fee = serializers.IntegerField(min_value=0, max_value=MAX_AMOUNT, required=False, default=0)
    stamps = StampChoiceSerializer(many=True, required=False, default=list)
    is_free = serializers.BooleanField(required=False, default=False)


class ServiceUpdateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150, required=False)
    description = serializers.CharField(required=False)
    completion_days = serializers.IntegerField(min_value=1, max_value=MAX_COMPLETION_DAYS, required=False)
    fee = serializers.IntegerField(min_value=0, max_value=MAX_AMOUNT, required=False)
    stamps = StampChoiceSerializer(many=True, required=False)
    is_free = serializers.BooleanField(required=False)


class ServiceFieldWriteSerializer(serializers.Serializer):
    label = serializers.CharField(max_length=150)
    field_type = serializers.ChoiceField(choices=ServiceField.TYPE_CHOICES)
    is_required = serializers.BooleanField(required=False, default=True)
    help_text = serializers.CharField(max_length=300, required=False, allow_blank=True, default="")
    options = serializers.ListField(
        child=serializers.CharField(max_length=100, allow_blank=True),
        required=False,
        default=list,
        help_text="Drop-down list only.",
    )


class ServiceFieldUpdateSerializer(ServiceFieldWriteSerializer):
    label = serializers.CharField(max_length=150, required=False)
    field_type = serializers.ChoiceField(choices=ServiceField.TYPE_CHOICES, required=False)
    is_required = serializers.BooleanField(required=False)
    help_text = serializers.CharField(max_length=300, required=False, allow_blank=True)
    options = serializers.ListField(child=serializers.CharField(max_length=100, allow_blank=True), required=False)


class FieldOrderSerializer(serializers.Serializer):
    field_ids = serializers.ListField(child=serializers.IntegerField(min_value=1), allow_empty=False)


class RequiredAttachmentWriteSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150)
    description = serializers.CharField(max_length=300, required=False, allow_blank=True, default="")
    allowed_types = serializers.ListField(
        child=serializers.ChoiceField(choices=RequiredAttachment.FILE_TYPES), allow_empty=False
    )
    max_size_mb = serializers.IntegerField(min_value=1, max_value=10)
    is_required = serializers.BooleanField(required=False, default=True)


class RequiredAttachmentUpdateSerializer(RequiredAttachmentWriteSerializer):
    name = serializers.CharField(max_length=150, required=False)
    description = serializers.CharField(max_length=300, required=False, allow_blank=True)
    allowed_types = serializers.ListField(
        child=serializers.ChoiceField(choices=RequiredAttachment.FILE_TYPES), allow_empty=False, required=False
    )
    max_size_mb = serializers.IntegerField(min_value=1, max_value=10, required=False)
    is_required = serializers.BooleanField(required=False)


class ServiceStatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=Service.SUSPEND_ACTIVATE_CHOICES)
    reason = serializers.CharField(
        max_length=500,
        required=False,
        allow_blank=True,
        default="",
        help_text="Required when the System Administrator suspends.",
    )

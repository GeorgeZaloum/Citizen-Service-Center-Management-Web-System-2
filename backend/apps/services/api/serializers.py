from django.utils import timezone
from rest_framework import serializers

from apps.departments.models import Department, DepartmentNotice
from apps.services.models import RequiredAttachment, Service, ServiceField, ServiceStamp, StampType
from apps.services.services import ServiceService

MAX_COMPLETION_DAYS = 365
MAX_STAMP_QUANTITY = 99
MAX_AMOUNT = 10_000_000


# ---------------------------------------------------------------------- output
class ServiceFieldSerializer(serializers.ModelSerializer):
    class Meta:
        model = ServiceField
        fields = [
            "id",
            "label",
            "label_en",
            "field_type",
            "is_required",
            "help_text",
            "help_text_en",
            "options",
            "options_en",
            "order",
        ]


class RequiredAttachmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = RequiredAttachment
        fields = [
            "id",
            "name",
            "name_en",
            "description",
            "description_en",
            "allowed_types",
            "max_size_mb",
            "is_required",
            "order",
        ]


class StampTypeSerializer(serializers.ModelSerializer):
    """A stamp kind; `image_url` is null when it has no photo (the interface then draws it)."""

    image_url = serializers.SerializerMethodField()

    class Meta:
        model = StampType
        fields = [
            "id",
            "code",
            "name",
            "name_en",
            "price",
            "description",
            "description_en",
            "image_url",
            "color",
            "emblem",
            "is_active",
            "order",
        ]

    def get_image_url(self, obj) -> str | None:
        return stamp_image_url(obj)


class StampTypeAdminSerializer(StampTypeSerializer):
    """A stamp kind on the administrator's page: how many services use it."""

    service_count = serializers.IntegerField(read_only=True, default=0)
    active_service_count = serializers.IntegerField(read_only=True, default=0)

    class Meta(StampTypeSerializer.Meta):
        fields = [*StampTypeSerializer.Meta.fields, "service_count", "active_service_count", "updated_at"]


def stamp_image_url(stamp) -> str | None:
    """Relative to the API, versioned by the file name so a new photo is never served from cache."""
    if not stamp.image:
        return None
    return f"/api/v1/services/stamp-types/{stamp.id}/image/?v={stamp.image.name.rsplit('-', 1)[-1].split('.')[0]}"


class ServiceStampSerializer(serializers.ModelSerializer):
    """One chosen stamp kind with its quantity; `total` = quantity × unit price."""

    stamp_type_id = serializers.IntegerField(read_only=True)
    code = serializers.CharField(source="stamp_type.code", read_only=True)
    name = serializers.CharField(source="stamp_type.name", read_only=True)
    name_en = serializers.CharField(source="stamp_type.name_en", read_only=True)
    unit_price = serializers.IntegerField(source="stamp_type.price", read_only=True)
    total = serializers.IntegerField(read_only=True)
    image_url = serializers.SerializerMethodField()
    color = serializers.CharField(source="stamp_type.color", read_only=True)
    emblem = serializers.CharField(source="stamp_type.emblem", read_only=True)
    is_active = serializers.BooleanField(source="stamp_type.is_active", read_only=True)

    class Meta:
        model = ServiceStamp
        fields = [
            "stamp_type_id",
            "code",
            "name",
            "name_en",
            "unit_price",
            "quantity",
            "total",
            "image_url",
            "color",
            "emblem",
            "is_active",
        ]

    def get_image_url(self, obj) -> str | None:
        return stamp_image_url(obj.stamp_type)


class ServiceSerializer(serializers.ModelSerializer):
    """A row of the services list (UC-26 step 2 and the department's services page)."""

    department_id = serializers.IntegerField(read_only=True)
    department_name = serializers.CharField(source="department.name", read_only=True)
    department_name_en = serializers.CharField(source="department.name_en", read_only=True)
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
            "name_en",
            "description_en",
            "translation_status",
            "department_id",
            "department_name",
            "department_name_en",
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


class PublicNoticeSerializer(serializers.ModelSerializer):
    """The guidance of a department that is not active, as the public catalog shows it."""

    redirect_department = serializers.SerializerMethodField()

    class Meta:
        model = DepartmentNotice
        fields = ["kind", "title", "message", "redirect_department", "catalog_mode", "expected_return_on"]

    def get_redirect_department(self, obj) -> dict | None:
        target = obj.redirect_department
        return {"id": target.id, "name": target.name, "name_en": target.name_en} if target else None


def public_notice(department) -> dict | None:
    """The notice of a department that is not active, from the row already joined (no extra query)."""
    if department.status == Department.STATUS_ACTIVE:
        return None
    try:
        notice = department.notice
    except DepartmentNotice.DoesNotExist:
        return None
    if notice.show_until and notice.show_until < timezone.localdate():
        return None
    return PublicNoticeSerializer(notice).data


class CatalogServiceSerializer(serializers.ModelSerializer):
    """A service as the citizen sees it (UC-27 list, UC-23 preview, UC-28 details)."""

    department_id = serializers.IntegerField(read_only=True)
    department_name = serializers.CharField(source="department.name", read_only=True)
    department_name_en = serializers.CharField(source="department.name_en", read_only=True)
    is_free = serializers.BooleanField(read_only=True)
    total_cost = serializers.IntegerField(read_only=True, help_text="Fee + stamps, new Syrian pounds.")
    available = serializers.SerializerMethodField(
        help_text="False: shown as a guide only, because its department is not active (read department_notice)."
    )
    department_notice = serializers.SerializerMethodField()

    class Meta:
        model = Service
        fields = [
            "id",
            "name",
            "description",
            "name_en",
            "description_en",
            "department_id",
            "department_name",
            "department_name_en",
            "completion_days",
            "fee",
            "stamp_value",
            "total_cost",
            "is_free",
            "available",
            "department_notice",
        ]

    def get_available(self, obj) -> bool:
        return obj.department.status == Department.STATUS_ACTIVE

    def get_department_notice(self, obj) -> dict | None:
        return public_notice(obj.department)


class CatalogDepartmentSerializer(serializers.ModelSerializer):
    """A department as visitors see it: what it offers and how many active services it has; a department
    that is not active comes with the notice its administrator wrote."""

    service_count = serializers.IntegerField(read_only=True)
    available = serializers.SerializerMethodField()
    notice = serializers.SerializerMethodField()

    class Meta:
        model = Department
        fields = [
            "id",
            "name",
            "description",
            "authority",
            "name_en",
            "description_en",
            "authority_en",
            "icon",
            "service_count",
            "available",
            "notice",
        ]
        read_only_fields = fields

    def get_available(self, obj) -> bool:
        return obj.status == Department.STATUS_ACTIVE

    def get_notice(self, obj) -> dict | None:
        return public_notice(obj)


class CatalogFeaturedDepartmentSerializer(CatalogDepartmentSerializer):
    """A department featured on the landing page, with its place (1 – 3)."""

    class Meta(CatalogDepartmentSerializer.Meta):
        fields = [*CatalogDepartmentSerializer.Meta.fields, "featured_order"]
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
    name_en = serializers.CharField(max_length=200, required=False, help_text="Omit to machine-translate.")
    description_en = serializers.CharField(required=False, help_text="Omit to machine-translate.")


class ServiceUpdateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150, required=False)
    description = serializers.CharField(required=False)
    completion_days = serializers.IntegerField(min_value=1, max_value=MAX_COMPLETION_DAYS, required=False)
    fee = serializers.IntegerField(min_value=0, max_value=MAX_AMOUNT, required=False)
    stamps = StampChoiceSerializer(many=True, required=False)
    is_free = serializers.BooleanField(required=False)
    name_en = serializers.CharField(max_length=200, required=False, allow_blank=True)
    description_en = serializers.CharField(required=False, allow_blank=True)
    translation_reviewed = serializers.BooleanField(
        required=False, help_text="True: every English text of the service has been read (needed to publish)."
    )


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
    label_en = serializers.CharField(max_length=200, required=False, allow_blank=True)
    help_text_en = serializers.CharField(max_length=400, required=False, allow_blank=True)
    options_en = serializers.ListField(
        child=serializers.CharField(max_length=150, allow_blank=True), required=False, help_text="Same order."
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
    name_en = serializers.CharField(max_length=200, required=False, allow_blank=True)
    description_en = serializers.CharField(max_length=400, required=False, allow_blank=True)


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


# ---------------------------------------------------------------------- stamp kinds (System Administrator)
class StampTypeWriteSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=100)
    name_en = serializers.CharField(max_length=150, required=False, allow_blank=True, help_text="Omit to translate.")
    code = serializers.CharField(
        max_length=24, required=False, allow_blank=True, help_text="Omit to make one from the English name."
    )
    price = serializers.IntegerField(min_value=1, max_value=MAX_AMOUNT, help_text="New Syrian pounds.")
    description = serializers.CharField(max_length=300, required=False, allow_blank=True, default="")
    description_en = serializers.CharField(max_length=400, required=False, allow_blank=True)
    color = serializers.CharField(max_length=7, required=False, default="#0B5D3B")
    emblem = serializers.ChoiceField(choices=StampType.EMBLEM_CHOICES, required=False, default="eagle")


class StampTypeUpdateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=100, required=False)
    name_en = serializers.CharField(max_length=150, required=False, allow_blank=True)
    price = serializers.IntegerField(min_value=1, max_value=MAX_AMOUNT, required=False)
    description = serializers.CharField(max_length=300, required=False, allow_blank=True)
    description_en = serializers.CharField(max_length=400, required=False, allow_blank=True)
    color = serializers.CharField(max_length=7, required=False)
    emblem = serializers.ChoiceField(choices=StampType.EMBLEM_CHOICES, required=False)
    order = serializers.IntegerField(min_value=0, max_value=999, required=False)


class StampTypeStatusSerializer(serializers.Serializer):
    is_active = serializers.BooleanField()


class StampTypeImageSerializer(serializers.Serializer):
    image = serializers.FileField(help_text="JPG, PNG or WebP, at most 2 MB; stored at most 600 pixels.")


class StampUsageSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
    name_en = serializers.CharField()
    department_name = serializers.CharField()
    status = serializers.CharField()
    quantity = serializers.IntegerField()

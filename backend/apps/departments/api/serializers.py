from rest_framework import serializers

from apps.departments.models import Department, DepartmentClosure, DepartmentNotice
from apps.departments.models.department import MAX_FEATURED_DEPARTMENTS
from apps.departments.models.department_icons import DEPARTMENT_ICONS
from apps.departments.selectors import (
    closure_history,
    count_open_requests,
    count_services,
    department_employees,
    notice_of,
    scheduled_closure,
)
from apps.departments.services import REMOVE_BY_DEACTIVATION, REMOVE_BY_TRANSFER, DepartmentService


class MemberSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    full_name = serializers.CharField()
    email = serializers.EmailField()
    status = serializers.CharField()


# ---------------------------------------------------------------------- output
class DepartmentSerializer(serializers.ModelSerializer):
    """A row of the departments list (UC-14 step 2)."""

    managers = MemberSerializer(source="active_managers", many=True, read_only=True)
    has_managers = serializers.SerializerMethodField(help_text="False shows the 'no manager' alert.")
    employee_count = serializers.IntegerField(read_only=True)
    service_count = serializers.SerializerMethodField()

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
            "status",
            "featured_order",
            "created_at",
            "managers",
            "has_managers",
            "employee_count",
            "service_count",
        ]

    def get_has_managers(self, obj) -> bool:
        return bool(obj.active_managers)

    def get_service_count(self, obj) -> int:
        return count_services(obj.id)


class DepartmentNoticeSerializer(serializers.ModelSerializer):
    """The guidance shown to citizens about a department that is not active (public)."""

    redirect_department = serializers.SerializerMethodField()

    class Meta:
        model = DepartmentNotice
        fields = [
            "kind",
            "title",
            "message",
            "redirect_department",
            "catalog_mode",
            "expected_return_on",
            "show_until",
            "updated_at",
        ]

    def get_redirect_department(self, obj) -> dict | None:
        target = obj.redirect_department
        return {"id": target.id, "name": target.name, "name_en": target.name_en} if target else None


class DepartmentClosureSerializer(serializers.ModelSerializer):
    staff_destination = serializers.SerializerMethodField()
    scheduled_by_name = serializers.CharField(source="scheduled_by.full_name", read_only=True)

    class Meta:
        model = DepartmentClosure
        fields = [
            "id",
            "status",
            "reason",
            "deadline",
            "previous_status",
            "staff_destination",
            "scheduled_by_name",
            "scheduled_at",
            "finished_at",
            "reminders_sent",
            "last_reminder_at",
            "overdue_alerted_at",
        ]

    def get_staff_destination(self, obj) -> dict | None:
        target = obj.staff_destination
        return {"id": target.id, "name": target.name, "name_en": target.name_en} if target else None


class DepartmentDetailSerializer(DepartmentSerializer):
    """The department page (UC-14 step 4), with the actions allowed for its status, its closure
    in progress and its notice for the citizens."""

    employees = serializers.SerializerMethodField()
    open_request_count = serializers.SerializerMethodField()
    actions = serializers.SerializerMethodField()
    closure = serializers.SerializerMethodField()
    closure_history = serializers.SerializerMethodField()
    notice = serializers.SerializerMethodField()

    class Meta(DepartmentSerializer.Meta):
        fields = [
            *DepartmentSerializer.Meta.fields,
            "employees",
            "open_request_count",
            "actions",
            "closure",
            "closure_history",
            "notice",
        ]

    def get_closure(self, obj) -> dict | None:
        closure = scheduled_closure(obj.id)
        return DepartmentClosureSerializer(closure).data if closure else None

    def get_closure_history(self, obj) -> list[dict]:
        return DepartmentClosureSerializer(closure_history(obj.id), many=True).data

    def get_notice(self, obj) -> dict | None:
        notice = notice_of(obj.id)
        return DepartmentNoticeSerializer(notice).data if notice else None

    def get_employees(self, obj) -> list[dict]:
        return MemberSerializer(department_employees(obj.id), many=True).data

    def get_open_request_count(self, obj) -> int:
        return count_open_requests(obj.id)

    def get_actions(self, obj) -> list[str]:
        return DepartmentService.allowed_actions(obj)


class FeaturedDepartmentSerializer(serializers.ModelSerializer):
    """A department chosen for the landing page, as the System Administrator's screen shows it."""

    class Meta:
        model = Department
        fields = ["id", "name", "name_en", "authority", "authority_en", "icon", "status", "featured_order"]
        read_only_fields = fields


# ---------------------------------------------------------------------- input
class FeaturedDepartmentsWriteSerializer(serializers.Serializer):
    department_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        max_length=MAX_FEATURED_DEPARTMENTS,
        allow_empty=True,
        help_text="0 – 3 active departments, without repeats; the order is the display order on the landing page.",
    )

    def validate_department_ids(self, value):
        if len(set(value)) != len(value):
            raise serializers.ValidationError("A department is chosen twice.")
        return value


class DepartmentListQuerySerializer(serializers.Serializer):
    search = serializers.CharField(required=False, max_length=150)


class NoticeWriteSerializer(serializers.Serializer):
    kind = serializers.ChoiceField(choices=DepartmentNotice.KIND_CHOICES)
    title = serializers.CharField(max_length=150)
    message = serializers.CharField(max_length=2000, help_text="20 – 2000 characters: what the citizens should do.")
    redirect_department_id = serializers.IntegerField(
        required=False, allow_null=True, default=None, help_text="Required when kind is MERGED or MOVED."
    )
    catalog_mode = serializers.ChoiceField(
        choices=DepartmentNotice.CATALOG_MODE_CHOICES, required=False, default=DepartmentNotice.MODE_GUIDE
    )
    expected_return_on = serializers.DateField(required=False, allow_null=True, default=None)
    show_until = serializers.DateField(required=False, allow_null=True, default=None)


class ScheduleClosureSerializer(serializers.Serializer):
    deadline = serializers.DateField(help_text="The last day; the deadline is the end of that working day.")
    reason = serializers.CharField(max_length=1000, help_text="10 – 1000 characters, shown to the staff.")
    staff_destination_id = serializers.IntegerField(
        required=False, allow_null=True, default=None, help_text="Where the staff move at the end; none = deactivated."
    )
    notice = NoticeWriteSerializer(help_text="What citizens will read about the department.")


class UpdateClosureSerializer(serializers.Serializer):
    deadline = serializers.DateField(required=False)
    reason = serializers.CharField(max_length=1000, required=False)


class ClosurePreviewSerializer(serializers.Serializer):
    open_requests = serializers.IntegerField()
    by_status = serializers.DictField(child=serializers.IntegerField())
    by_employee = serializers.ListField(child=serializers.DictField())
    citizens_affected = serializers.IntegerField()
    drafts = serializers.IntegerField()
    staff = serializers.IntegerField()
    latest_due_at = serializers.DateTimeField(allow_null=True)
    suggested_deadline = serializers.DateTimeField()


class MyClosureSerializer(serializers.Serializer):
    department_id = serializers.IntegerField()
    department_name = serializers.CharField()
    department_name_en = serializers.CharField(required=False, default="")
    deadline = serializers.DateTimeField()
    reason = serializers.CharField()
    remaining = serializers.CharField(help_text="Working time left, in words.")
    remaining_working_minutes = serializers.IntegerField()
    open_requests = serializers.IntegerField()
    my_open_requests = serializers.IntegerField()
    staff_destination = serializers.DictField(allow_null=True)


class DepartmentCreateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150)
    authority = serializers.CharField(max_length=150)
    description = serializers.CharField(required=False, allow_blank=True, default="")
    icon = serializers.ChoiceField(
        choices=DEPARTMENT_ICONS,
        required=False,
        default="general",
        help_text="The department's sign on the public pages.",
    )
    name_en = serializers.CharField(max_length=200, required=False, allow_blank=True, help_text="Omit to translate.")
    authority_en = serializers.CharField(max_length=200, required=False, allow_blank=True)
    description_en = serializers.CharField(required=False, allow_blank=True)


class DepartmentUpdateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150, required=False)
    authority = serializers.CharField(max_length=150, required=False)
    description = serializers.CharField(required=False, allow_blank=True)
    icon = serializers.ChoiceField(choices=DEPARTMENT_ICONS, required=False)
    name_en = serializers.CharField(max_length=200, required=False, allow_blank=True)
    authority_en = serializers.CharField(max_length=200, required=False, allow_blank=True)
    description_en = serializers.CharField(required=False, allow_blank=True)


class DepartmentStatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=Department.SUSPEND_ACTIVATE_CHOICES)


class DepartmentDeleteSerializer(serializers.Serializer):
    confirm_name = serializers.CharField(max_length=150)


class RemoveManagerSerializer(serializers.Serializer):
    mode = serializers.ChoiceField(choices=[REMOVE_BY_DEACTIVATION, REMOVE_BY_TRANSFER])
    target_department_id = serializers.IntegerField(
        required=False, min_value=1, help_text="Required when mode is TRANSFER."
    )

from rest_framework import serializers

from apps.reports.services import FORMATS, REPORT_TYPES


class ScopeQuerySerializer(serializers.Serializer):
    """FR-RPT-01: the period (the last 30 days by default) and the filters allowed for the role."""

    date_from = serializers.DateField(required=False)
    date_to = serializers.DateField(required=False)
    department = serializers.IntegerField(required=False, min_value=1, help_text="System Administrator only.")
    service = serializers.IntegerField(required=False, min_value=1)
    employee = serializers.IntegerField(required=False, min_value=1)


class TrendQuerySerializer(ScopeQuerySerializer):
    interval = serializers.ChoiceField(
        choices=["day", "week", "month"], required=False, help_text="Chosen from the length of the period if omitted."
    )


class ReportQuerySerializer(ScopeQuerySerializer):
    type = serializers.ChoiceField(choices=REPORT_TYPES)


class ExportQuerySerializer(ReportQuerySerializer):
    # Not "format": DRF reserves ?format= for choosing a renderer.
    file_format = serializers.ChoiceField(choices=list(FORMATS))


class ReportOptionSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
    name_en = serializers.CharField(required=False)
    department_id = serializers.IntegerField(allow_null=True, required=False)


class FilterOptionsSerializer(serializers.Serializer):
    report_types = serializers.ListField(child=serializers.CharField())
    formats = serializers.ListField(child=serializers.CharField())
    default_period_days = serializers.IntegerField()
    stalled_after_days = serializers.IntegerField()
    departments = ReportOptionSerializer(many=True, allow_null=True)
    services = ReportOptionSerializer(many=True)
    employees = ReportOptionSerializer(many=True)


class ColumnSerializer(serializers.Serializer):
    key = serializers.CharField()
    label = serializers.CharField()
    label_en = serializers.CharField()
    kind = serializers.CharField()


class TotalSerializer(serializers.Serializer):
    label = serializers.CharField()
    label_en = serializers.CharField()
    value = serializers.JSONField()


class ReportSerializer(serializers.Serializer):
    type = serializers.CharField()
    title = serializers.CharField()
    title_en = serializers.CharField()
    filters = serializers.DictField()
    columns = ColumnSerializer(many=True)
    rows = serializers.ListField(child=serializers.DictField())
    totals = TotalSerializer(many=True)


# ---------------------------------------------------------------------- oversight (professor's note 2)
class OversightQuerySerializer(serializers.Serializer):
    date_from = serializers.DateField(required=False)
    date_to = serializers.DateField(required=False)


class OversightSummaryQuerySerializer(OversightQuerySerializer):
    department = serializers.IntegerField(required=False, min_value=1, help_text="System Administrator only.")


class OversightSummarySerializer(serializers.Serializer):
    open = serializers.IntegerField()
    unassigned = serializers.IntegerField()
    waiting_for_payment = serializers.IntegerField(help_text="Paid services not paid yet: their clock has not started.")
    paused = serializers.IntegerField(help_text="Waiting for the citizen's documents: the clock is stopped.")
    due_soon = serializers.IntegerField()
    overdue = serializers.IntegerField()
    escalated = serializers.IntegerField()
    latest_due_at = serializers.DateTimeField(allow_null=True)
    delay_alerts_today = serializers.IntegerField()
    delay_alerts_week = serializers.IntegerField()
    closures = serializers.ListField(child=serializers.DictField())
    last_monthly_archive = serializers.DictField(required=False, allow_null=True)


class WorkItemSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    reference_number = serializers.CharField()
    service_name = serializers.CharField(source="service.name")
    service_name_en = serializers.CharField(source="service.name_en")
    department_id = serializers.IntegerField()
    department_name = serializers.CharField(source="department.name")
    department_name_en = serializers.CharField(source="department.name_en")
    citizen_name = serializers.CharField(source="citizen.full_name")
    assigned_to_id = serializers.IntegerField(allow_null=True)
    assigned_to_name = serializers.CharField(source="assigned_to.full_name", default=None)
    status = serializers.CharField()
    delay_level = serializers.IntegerField()
    delay_alert_count = serializers.IntegerField()
    paused = serializers.BooleanField()
    submitted_at = serializers.DateTimeField()
    taken_at = serializers.DateTimeField(allow_null=True)
    closed_at = serializers.DateTimeField(allow_null=True)
    due_at = serializers.DateTimeField(allow_null=True)
    last_action = serializers.CharField(allow_null=True)
    last_action_at = serializers.DateTimeField(allow_null=True)
    last_actor_name = serializers.CharField(allow_null=True)


class WorkMeasureSerializer(serializers.Serializer):
    spent_working_minutes = serializers.IntegerField()
    spent = serializers.CharField()
    spent_en = serializers.CharField()
    late_working_minutes = serializers.IntegerField()
    late = serializers.CharField(allow_blank=True)
    late_en = serializers.CharField(allow_blank=True)
    left_working_minutes = serializers.IntegerField()


class StaffWorkloadSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    full_name = serializers.CharField()
    role = serializers.CharField()
    status = serializers.CharField()
    department_id = serializers.IntegerField(allow_null=True)
    department_name = serializers.CharField(source="department.name", default=None)
    department_name_en = serializers.CharField(source="department.name_en", default=None)
    open_requests = serializers.IntegerField()
    overdue_requests = serializers.IntegerField()
    paused_requests = serializers.IntegerField()
    completed = serializers.IntegerField()
    rejected = serializers.IntegerField()
    actions = serializers.IntegerField()
    last_activity_at = serializers.DateTimeField(allow_null=True)

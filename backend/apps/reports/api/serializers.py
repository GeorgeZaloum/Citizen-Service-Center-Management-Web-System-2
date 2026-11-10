from rest_framework import serializers

from apps.reports.services import FORMATS, REPORT_TYPES


class ScopeQuerySerializer(serializers.Serializer):
    """FR-RPT-01: the period (the last 30 days by default) and the filters allowed for the role."""

    date_from = serializers.DateField(required=False)
    date_to = serializers.DateField(required=False)
    department = serializers.IntegerField(required=False, min_value=1, help_text="System Administrator only.")
    service = serializers.IntegerField(required=False, min_value=1)
    employee = serializers.IntegerField(required=False, min_value=1)


class ReportQuerySerializer(ScopeQuerySerializer):
    type = serializers.ChoiceField(choices=REPORT_TYPES)


class ExportQuerySerializer(ReportQuerySerializer):
    # Not "format": DRF reserves ?format= for choosing a renderer.
    file_format = serializers.ChoiceField(choices=list(FORMATS))


class ReportOptionSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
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
    kind = serializers.CharField()


class TotalSerializer(serializers.Serializer):
    label = serializers.CharField()
    value = serializers.JSONField()


class ReportSerializer(serializers.Serializer):
    type = serializers.CharField()
    title = serializers.CharField()
    filters = serializers.DictField()
    columns = ColumnSerializer(many=True)
    rows = serializers.ListField(child=serializers.DictField())
    totals = TotalSerializer(many=True)

from django.conf import settings
from django.http import HttpResponse
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import serializers
from rest_framework.views import APIView

from apps.reports.selectors import STAFF_COLUMNS, WORK_COLUMNS, report_filter_options
from apps.reports.services import (
    FORMATS,
    REPORT_TYPES,
    KpiService,
    OversightService,
    ReportScopeService,
    ReportService,
)
from shared.constants import ROLE_SYSTEM_ADMIN
from shared.filters import filter_and_paginate
from shared.responses import envelope, success_response
from shared.utils import client_ip

from .permissions import CanViewReports
from .serializers import (
    ExportQuerySerializer,
    FilterOptionsSerializer,
    OversightQuerySerializer,
    OversightSummaryQuerySerializer,
    OversightSummarySerializer,
    ReportQuerySerializer,
    ReportSerializer,
    ScopeQuerySerializer,
    StaffWorkloadSerializer,
    TrendQuerySerializer,
    WorkItemSerializer,
    WorkMeasureSerializer,
)


def _scope(request, serializer_class=ScopeQuerySerializer):
    query = serializer_class(data=request.query_params)
    query.is_valid(raise_exception=True)
    data = dict(query.validated_data)
    extra = {key: data.pop(key) for key in ("type", "file_format", "interval") if key in data}
    return ReportScopeService.resolve(actor=request.user, **data, ip=client_ip(request)), extra


class ReportFilterOptionsView(APIView):
    permission_classes = [CanViewReports]

    @extend_schema(
        tags=["reports"],
        summary="UC-64 step 2 The filters allowed for my role (departments for the administrator only)",
        responses={200: envelope("ReportFilterOptionsResponse", {"options": FilterOptionsSerializer()})},
    )
    def get(self, request):
        is_admin = request.user.role == ROLE_SYSTEM_ADMIN
        options = {
            "report_types": REPORT_TYPES,
            "formats": list(FORMATS),
            "default_period_days": settings.KPI_DEFAULT_PERIOD_DAYS,
            "stalled_after_days": settings.STALLED_REQUEST_DAYS,
            **report_filter_options(request.user, is_admin=is_admin),
        }
        return success_response(data={"options": FilterOptionsSerializer(options).data}, message="Report filters")


class DashboardView(APIView):
    permission_classes = [CanViewReports]

    @extend_schema(
        tags=["reports"],
        summary="UC-60, UC-62 The dashboard of my department, or of the center with the comparison of departments",
        parameters=[ScopeQuerySerializer],
        responses={200: envelope("DashboardResponse", {"dashboard": serializers.DictField()})},
    )
    def get(self, request):
        scope, _ = _scope(request)
        return success_response(data={"dashboard": KpiService.dashboard(scope)}, message="Dashboard")


class StalledRequestsView(APIView):
    permission_classes = [CanViewReports]

    @extend_schema(
        tags=["reports"],
        summary="UC-61 Open requests past their due date or too long in one status, longest delay first",
        parameters=[ScopeQuerySerializer],
        responses={
            200: envelope(
                "StalledRequestsResponse",
                {
                    "stalled": serializers.ListField(child=serializers.DictField()),
                    "limit_days": serializers.IntegerField(),
                },
            )
        },
    )
    def get(self, request):
        scope, _ = _scope(request)
        return success_response(
            data={"stalled": KpiService.stalled(scope), "limit_days": settings.STALLED_REQUEST_DAYS},
            message="Stalled requests",
        )


class RevenueView(APIView):
    permission_classes = [CanViewReports]

    @extend_schema(
        tags=["reports"],
        summary="UC-63 Paid, refunded and net amounts (test amounts in Syrian pounds) by service, department and day",
        parameters=[ScopeQuerySerializer],
        responses={200: envelope("RevenueResponse", {"revenue": serializers.DictField()})},
    )
    def get(self, request):
        scope, _ = _scope(request)
        return success_response(data={"revenue": KpiService.revenue(scope)}, message="Revenue")


class TrendsView(APIView):
    permission_classes = [CanViewReports]

    @extend_schema(
        tags=["reports"],
        summary="UC-60, UC-62, UC-63 The indicators per day, week or month of the period (the line charts)",
        parameters=[TrendQuerySerializer],
        responses={200: envelope("TrendsResponse", {"trends": serializers.DictField()})},
    )
    def get(self, request):
        scope, extra = _scope(request, TrendQuerySerializer)
        return success_response(data={"trends": KpiService.trends(scope, extra.get("interval"))}, message="Trends")


class ReportRunView(APIView):
    permission_classes = [CanViewReports]

    @extend_schema(
        tags=["reports"],
        summary="UC-64 Run a report with its filters within my scope",
        parameters=[ReportQuerySerializer],
        responses={200: envelope("ReportResponse", {"report": ReportSerializer()})},
    )
    def get(self, request):
        scope, extra = _scope(request, ReportQuerySerializer)
        report = ReportService.run(extra["type"], scope)
        return success_response(data={"report": report}, message="Report")


class ReportExportView(APIView):
    permission_classes = [CanViewReports]

    @extend_schema(
        tags=["reports"],
        summary="UC-65 Export a report as PDF or Excel (the report runs again on the server)",
        parameters=[ExportQuerySerializer],
        responses={200: OpenApiResponse(OpenApiTypes.BINARY, description="The PDF or Excel file.")},
    )
    def get(self, request):
        scope, extra = _scope(request, ExportQuerySerializer)
        content, file_name, content_type = ReportService.export(
            actor=request.user,
            report_type=extra["type"],
            scope=scope,
            file_format=extra["file_format"],
            ip=client_ip(request),
        )
        response = HttpResponse(content, content_type=content_type)
        response["Content-Disposition"] = f'attachment; filename="{file_name}"'
        return response


# ---------------------------------------------------------------------- oversight (professor's note 2)
def _oversight_scope(request, serializer_class=OversightQuerySerializer):
    query = serializer_class(data=request.query_params)
    query.is_valid(raise_exception=True)
    return ReportScopeService.resolve(actor=request.user, **query.validated_data, ip=client_ip(request))


class OversightSummaryView(APIView):
    permission_classes = [CanViewReports]

    @extend_schema(
        tags=["oversight"],
        summary="Where the open work stands now: unassigned, paused, due soon, overdue, escalated, closures",
        parameters=[OversightSummaryQuerySerializer],
        responses={200: envelope("OversightSummaryResponse", {"summary": OversightSummarySerializer()})},
    )
    def get(self, request):
        scope = _oversight_scope(request, OversightSummaryQuerySerializer)
        summary = OversightService.summary(scope)
        return success_response(data={"summary": OversightSummarySerializer(summary).data}, message="Oversight")


class OversightWorkView(APIView):
    permission_classes = [CanViewReports]

    @extend_schema(
        tags=["oversight"],
        summary="The work register: every request done or in progress, who holds it, its last action, filterable",
        parameters=WORK_COLUMNS.openapi_parameters(),
        responses={
            200: envelope(
                "WorkRegisterResponse",
                {"work": WorkItemSerializer(many=True), "measures": WorkMeasureSerializer(many=True)},
                paginated=True,
            )
        },
    )
    def get(self, request):
        scope = _oversight_scope(request)
        rows, meta = filter_and_paginate(request, OversightService.work(scope), WORK_COLUMNS)
        return success_response(
            data={
                "work": WorkItemSerializer(rows, many=True).data,
                "measures": OversightService.measure(rows),
            },
            message="Work register",
            meta=meta,
        )


class OversightStaffView(APIView):
    permission_classes = [CanViewReports]

    @extend_schema(
        tags=["oversight"],
        summary="Each employee and manager: work held now, late, paused, finished in the period, last activity",
        parameters=[OversightQuerySerializer, *STAFF_COLUMNS.openapi_parameters()],
        responses={
            200: envelope("StaffWorkloadResponse", {"staff": StaffWorkloadSerializer(many=True)}, paginated=True)
        },
    )
    def get(self, request):
        scope = _oversight_scope(request)
        rows, meta = filter_and_paginate(request, OversightService.staff(scope), STAFF_COLUMNS)
        return success_response(
            data={"staff": StaffWorkloadSerializer(rows, many=True).data}, message="Staff workload", meta=meta
        )

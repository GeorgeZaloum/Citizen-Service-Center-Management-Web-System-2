from django.conf import settings
from django.http import HttpResponse
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import serializers
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.audit.selectors import staff_of_department
from apps.departments.models import Department
from apps.reports.services import FORMATS, REPORT_TYPES, KpiCalculator, ReportBuilder, ReportScopeService
from apps.services.models import Service
from shared.constants import ROLE_EMPLOYEE, ROLE_SYSTEM_ADMIN
from shared.permissions import IsAccountManager
from shared.responses import envelope, success_response
from shared.utils import client_ip

from .serializers import (
    ExportQuerySerializer,
    FilterOptionsSerializer,
    ReportQuerySerializer,
    ReportSerializer,
    ScopeQuerySerializer,
)


class CanViewReports(IsAccountManager):
    """Department Managers (their department) and the System Administrator; never employees or citizens."""


def _scope(request, serializer_class=ScopeQuerySerializer):
    query = serializer_class(data=request.query_params)
    query.is_valid(raise_exception=True)
    data = dict(query.validated_data)
    extra = {key: data.pop(key) for key in ("type", "file_format") if key in data}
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
        if is_admin:
            services = Service.objects.exclude(status=Service.STATUS_DRAFT)
            employees = User.objects.filter(role=ROLE_EMPLOYEE)
            departments = [{"id": d.id, "name": d.name} for d in Department.objects.order_by("name")]
        else:
            services = Service.objects.filter(department_id=request.user.department_id)
            employees = staff_of_department(request.user.department_id).filter(role=ROLE_EMPLOYEE)
            departments = None
        options = {
            "report_types": REPORT_TYPES,
            "formats": list(FORMATS),
            "default_period_days": settings.KPI_DEFAULT_PERIOD_DAYS,
            "stalled_after_days": settings.STALLED_REQUEST_DAYS,
            "departments": departments,
            "services": [
                {"id": s.id, "name": s.name, "department_id": s.department_id} for s in services.order_by("name")
            ],
            "employees": [
                {"id": u.id, "name": u.full_name, "department_id": u.department_id}
                for u in employees.order_by("full_name", "id")
            ],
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
        return success_response(data={"dashboard": KpiCalculator.dashboard(scope)}, message="Dashboard")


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
            data={"stalled": KpiCalculator.stalled(scope), "limit_days": settings.STALLED_REQUEST_DAYS},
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
        return success_response(data={"revenue": KpiCalculator.revenue(scope)}, message="Revenue")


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
        report = ReportBuilder.run(extra["type"], scope)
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
        content, file_name, content_type = ReportBuilder.export(
            actor=request.user,
            report_type=extra["type"],
            scope=scope,
            file_format=extra["file_format"],
            ip=client_ip(request),
        )
        response = HttpResponse(content, content_type=content_type)
        response["Content-Disposition"] = f'attachment; filename="{file_name}"'
        return response

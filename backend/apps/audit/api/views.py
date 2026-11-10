from drf_spectacular.utils import extend_schema
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.audit.selectors import ACTION_TYPES, staff_of_department
from apps.audit.services import ActivityLogQueryService
from apps.departments.models import Department
from shared.constants import ROLE_SYSTEM_ADMIN
from shared.pagination import paginate
from shared.permissions import IsAccountManager
from shared.responses import envelope, success_response
from shared.utils import client_ip

from .serializers import ActivityLogFiltersSerializer, ActivityLogQuerySerializer, ActivityLogSerializer


class CanViewActivityLog(IsAccountManager):
    """FR-LOG-03 (Department Manager, own department) and FR-LOG-04 (System Administrator, everything)."""


class ActivityLogListView(APIView):
    """There is no write method here: entries are never changed or deleted (FR-LOG-05)."""

    permission_classes = [CanViewActivityLog]

    @extend_schema(
        tags=["activity-log"],
        operation_id="activity_logs_list",
        summary="UC-66, UC-67 Activity log entries within my scope, newest first, page by page",
        parameters=[ActivityLogQuerySerializer],
        responses={200: envelope("ActivityLogListResponse", {"entries": ActivityLogSerializer(many=True)}, True)},
    )
    def get(self, request):
        query = ActivityLogQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        queryset = ActivityLogQueryService.search(actor=request.user, **query.validated_data, ip=client_ip(request))
        rows, meta = paginate(request, queryset)
        context = {
            "show_ip": request.user.role == ROLE_SYSTEM_ADMIN,
            "department_names": dict(Department.objects.values_list("id", "name")),
        }
        return success_response(
            data={"entries": ActivityLogSerializer(rows, many=True, context=context).data},
            message="Activity log",
            meta=meta,
        )


class ActivityLogFiltersView(APIView):
    permission_classes = [CanViewActivityLog]

    @extend_schema(
        tags=["activity-log"],
        summary="UC-66, UC-67 The values of the log filters: action types, users and departments in my scope",
        responses={200: envelope("ActivityLogFiltersResponse", {"filters": ActivityLogFiltersSerializer()})},
    )
    def get(self, request):
        if request.user.role == ROLE_SYSTEM_ADMIN:
            users = User.objects.order_by("full_name", "id")
            departments = [{"id": d.id, "name": d.name} for d in Department.objects.order_by("name")]
        else:
            users = staff_of_department(request.user.department_id)
            departments = None
        filters = {
            "actions": ACTION_TYPES,
            "users": [{"id": u.id, "name": u.full_name, "role": u.role} for u in users],
            "departments": departments,
        }
        return success_response(data={"filters": ActivityLogFiltersSerializer(filters).data}, message="Filters")

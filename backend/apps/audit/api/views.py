from drf_spectacular.utils import extend_schema
from rest_framework.views import APIView

from apps.audit.selectors import ACTION_TYPES, ACTIVITY_LOG_COLUMNS, department_names, log_filter_options
from apps.audit.services import ActivityLogQueryService
from shared.constants import ROLE_SYSTEM_ADMIN
from shared.filters import filter_and_paginate
from shared.responses import envelope, success_response
from shared.utils import client_ip

from .permissions import CanViewActivityLog
from .serializers import ActivityLogFiltersSerializer, ActivityLogQuerySerializer, ActivityLogSerializer


class ActivityLogListView(APIView):
    """There is no write method here: entries are never changed or deleted (FR-LOG-05)."""

    permission_classes = [CanViewActivityLog]

    @extend_schema(
        tags=["activity-log"],
        operation_id="activity_logs_list",
        summary="UC-66, UC-67 Activity log entries within my scope, newest first, page by page",
        parameters=[ActivityLogQuerySerializer, *ACTIVITY_LOG_COLUMNS.openapi_parameters()],
        responses={200: envelope("ActivityLogListResponse", {"entries": ActivityLogSerializer(many=True)}, True)},
    )
    def get(self, request):
        query = ActivityLogQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        queryset = ActivityLogQueryService.search(actor=request.user, **query.validated_data, ip=client_ip(request))
        rows, meta = filter_and_paginate(request, queryset, ACTIVITY_LOG_COLUMNS)
        context = {
            "show_ip": request.user.role == ROLE_SYSTEM_ADMIN,
            "department_names": department_names(),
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
        filters = {"actions": ACTION_TYPES, **log_filter_options(request.user)}
        return success_response(data={"filters": ActivityLogFiltersSerializer(filters).data}, message="Filters")

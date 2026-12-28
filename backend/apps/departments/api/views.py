from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.views import APIView

from apps.departments.selectors import (
    DEPARTMENT_COLUMNS,
    departments_queryset,
    featured_departments,
)
from apps.departments.services import (
    DepartmentClosureService,
    DepartmentNoticeService,
    DepartmentService,
    FeaturedDepartmentService,
)
from shared.filters import filter_and_paginate
from shared.permissions import IsStaffOrAdmin
from shared.responses import envelope, success_response
from shared.utils import client_ip

from .permissions import CanManageDepartments
from .serializers import (
    ClosurePreviewSerializer,
    DepartmentClosureSerializer,
    DepartmentCreateSerializer,
    DepartmentDeleteSerializer,
    DepartmentDetailSerializer,
    DepartmentListQuerySerializer,
    DepartmentNoticeSerializer,
    DepartmentSerializer,
    DepartmentStatusSerializer,
    DepartmentUpdateSerializer,
    FeaturedDepartmentSerializer,
    FeaturedDepartmentsWriteSerializer,
    MyClosureSerializer,
    NoticeWriteSerializer,
    RemoveManagerSerializer,
    ScheduleClosureSerializer,
    UpdateClosureSerializer,
)

DETAIL_RESPONSE = envelope("DepartmentResponse", {"department": DepartmentDetailSerializer()})


def _detail_data(department_id):
    """Fresh department page after a change (counts and actions are recomputed)."""
    return {"department": DepartmentDetailSerializer(DepartmentService.get_or_404(department_id)).data}


class DepartmentListCreateView(APIView):
    permission_classes = [CanManageDepartments]

    @extend_schema(
        tags=["departments"],
        operation_id="departments_list",
        summary="UC-14 Browse departments, filtered by any column (archived ones only with ?status=ARCHIVED)",
        parameters=[DepartmentListQuerySerializer, *DEPARTMENT_COLUMNS.openapi_parameters()],
        responses={
            200: envelope("DepartmentListResponse", {"departments": DepartmentSerializer(many=True)}, paginated=True)
        },
    )
    def get(self, request):
        query = DepartmentListQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        include_archived = "ARCHIVED" in request.query_params.get("status", "")
        queryset = departments_queryset(include_archived=include_archived, **query.validated_data)
        departments, meta = filter_and_paginate(request, queryset, DEPARTMENT_COLUMNS)
        return success_response(
            data={"departments": DepartmentSerializer(departments, many=True).data},
            message="Departments list",
            meta=meta,
        )

    @extend_schema(
        tags=["departments"],
        summary="UC-09 Create a department (active, without managers: add one with UC-04)",
        request=DepartmentCreateSerializer,
        responses={201: DETAIL_RESPONSE},
    )
    def post(self, request):
        serializer = DepartmentCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        department = DepartmentService.create_department(
            actor=request.user, **serializer.validated_data, ip=client_ip(request)
        )
        return success_response(
            data=_detail_data(department.id), message="Department created", status_code=status.HTTP_201_CREATED
        )


class DepartmentDetailView(APIView):
    permission_classes = [CanManageDepartments]

    @extend_schema(
        tags=["departments"],
        summary="UC-14 Department page: managers, employees, counts and available actions",
        responses={200: DETAIL_RESPONSE},
    )
    def get(self, request, department_id: int):
        return success_response(data=_detail_data(department_id), message="Department detail")

    @extend_schema(
        tags=["departments"],
        summary="UC-10 Edit a department (not once archived)",
        request=DepartmentUpdateSerializer,
        responses={200: DETAIL_RESPONSE},
    )
    def patch(self, request, department_id: int):
        serializer = DepartmentUpdateSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        department = DepartmentService.get_or_404(department_id)
        DepartmentService.update_department(
            actor=request.user, department=department, attrs=serializer.validated_data, ip=client_ip(request)
        )
        return success_response(data=_detail_data(department_id), message="Department updated")

    @extend_schema(
        tags=["departments"],
        summary="UC-12 Delete a suspended department without accounts or requests",
        request=DepartmentDeleteSerializer,
        responses={200: envelope("DepartmentDeleteResponse")},
    )
    def delete(self, request, department_id: int):
        serializer = DepartmentDeleteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        department = DepartmentService.get_or_404(department_id)
        DepartmentService.delete_department(
            actor=request.user,
            department=department,
            confirm_name=serializer.validated_data["confirm_name"],
            ip=client_ip(request),
        )
        return success_response(message="Department deleted")


class DepartmentStatusView(APIView):
    permission_classes = [CanManageDepartments]

    @extend_schema(
        tags=["departments"],
        summary="UC-11 Suspend or activate a department",
        request=DepartmentStatusSerializer,
        responses={200: DETAIL_RESPONSE},
    )
    def patch(self, request, department_id: int):
        serializer = DepartmentStatusSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        department = DepartmentService.get_or_404(department_id)
        DepartmentService.change_status(
            actor=request.user,
            department=department,
            to_status=serializer.validated_data["status"],
            ip=client_ip(request),
        )
        return success_response(data=_detail_data(department_id), message="Department status updated")


class DepartmentArchiveView(APIView):
    permission_classes = [CanManageDepartments]

    @extend_schema(
        tags=["departments"],
        summary="UC-12 2b Archive a suspended department linked to requests",
        request=None,
        responses={200: DETAIL_RESPONSE},
    )
    def post(self, request, department_id: int):
        department = DepartmentService.get_or_404(department_id)
        DepartmentService.archive_department(actor=request.user, department=department, ip=client_ip(request))
        return success_response(data=_detail_data(department_id), message="Department archived")


class RemoveManagerView(APIView):
    permission_classes = [CanManageDepartments]

    @extend_schema(
        tags=["departments"],
        summary="UC-13 Remove a manager: deactivate the account, or transfer it (UC-17)",
        request=RemoveManagerSerializer,
        responses={
            200: envelope(
                "RemoveManagerResponse",
                {
                    "left_without_manager": serializers.BooleanField(),
                    "department": DepartmentDetailSerializer(),
                },
            )
        },
    )
    def post(self, request, department_id: int, user_id: int):
        serializer = RemoveManagerSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        department = DepartmentService.get_or_404(department_id)
        left_without_manager = DepartmentService.remove_manager(
            actor=request.user,
            department=department,
            user_id=user_id,
            **serializer.validated_data,
            ip=client_ip(request),
        )
        return success_response(
            data={"left_without_manager": left_without_manager, **_detail_data(department_id)},
            message="Manager removed",
        )


FEATURED_RESPONSE = envelope("FeaturedDepartmentsResponse", {"departments": FeaturedDepartmentSerializer(many=True)})


class FeaturedDepartmentsView(APIView):
    """The departments on the landing page (at most three, active only), in their display order."""

    permission_classes = [CanManageDepartments]

    @extend_schema(
        tags=["departments"],
        operation_id="departments_featured_list",
        summary="The departments featured on the landing page, in display order",
        responses={200: FEATURED_RESPONSE},
    )
    def get(self, request):
        departments = FeaturedDepartmentSerializer(featured_departments(), many=True).data
        return success_response(data={"departments": departments}, message="Featured departments")

    @extend_schema(
        tags=["departments"],
        operation_id="departments_featured_update",
        summary="Choose the featured departments (0 – 3 active ones; the order of the list is the display order)",
        request=FeaturedDepartmentsWriteSerializer,
        responses={200: FEATURED_RESPONSE},
    )
    def put(self, request):
        serializer = FeaturedDepartmentsWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        departments = FeaturedDepartmentService.set_featured(
            actor=request.user, department_ids=serializer.validated_data["department_ids"], ip=client_ip(request)
        )
        return success_response(
            data={"departments": FeaturedDepartmentSerializer(departments, many=True).data},
            message="Featured departments saved",
        )


# ---------------------------------------------------------------------- closure and notice (professor's notes 4, 5)
CLOSURE_RESPONSE = envelope(
    "DepartmentClosureResponse",
    {"closure": DepartmentClosureSerializer(), "department": DepartmentDetailSerializer()},
)


class DepartmentClosurePreviewView(APIView):
    permission_classes = [CanManageDepartments]

    @extend_schema(
        tags=["departments"],
        summary="Before closing: open requests by status and employee, citizens affected, suggested deadline",
        responses={200: envelope("ClosurePreviewResponse", {"preview": ClosurePreviewSerializer()})},
    )
    def get(self, request, department_id: int):
        department = DepartmentService.get_or_404(department_id)
        preview = DepartmentClosureService.preview(department)
        return success_response(data={"preview": ClosurePreviewSerializer(preview).data}, message="Closure preview")


class DepartmentClosureView(APIView):
    permission_classes = [CanManageDepartments]

    def _respond(self, closure, department_id, message, status_code=200):
        return success_response(
            data={"closure": DepartmentClosureSerializer(closure).data, **_detail_data(department_id)},
            message=message,
            status_code=status_code,
        )

    @extend_schema(
        tags=["departments"],
        summary="Schedule the closure: deadline for the open requests, reason, staff destination, notice",
        request=ScheduleClosureSerializer,
        responses={201: CLOSURE_RESPONSE},
    )
    def post(self, request, department_id: int):
        serializer = ScheduleClosureSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        department = DepartmentService.get_or_404(department_id)
        closure = DepartmentClosureService.schedule(
            actor=request.user,
            department=department,
            deadline_date=data["deadline"],
            reason=data["reason"],
            notice=data["notice"],
            staff_destination_id=data.get("staff_destination_id"),
            ip=client_ip(request),
        )
        return self._respond(closure, department_id, "Closure scheduled", status.HTTP_201_CREATED)

    @extend_schema(
        tags=["departments"],
        summary="Move the deadline (everyone is told again) or correct the reason",
        request=UpdateClosureSerializer,
        responses={200: CLOSURE_RESPONSE},
    )
    def patch(self, request, department_id: int):
        serializer = UpdateClosureSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        department = DepartmentService.get_or_404(department_id)
        closure = DepartmentClosureService.update(
            actor=request.user,
            department=department,
            deadline_date=serializer.validated_data.get("deadline"),
            reason=serializer.validated_data.get("reason"),
            ip=client_ip(request),
        )
        return self._respond(closure, department_id, "Closure updated")

    @extend_schema(
        tags=["departments"],
        summary="Cancel the closure: the department returns to its previous status",
        request=None,
        responses={200: CLOSURE_RESPONSE},
    )
    def delete(self, request, department_id: int):
        department = DepartmentService.get_or_404(department_id)
        closure = DepartmentClosureService.cancel(actor=request.user, department=department, ip=client_ip(request))
        return self._respond(closure, department_id, "Closure cancelled")


class DepartmentClosureCompleteView(APIView):
    permission_classes = [CanManageDepartments]

    @extend_schema(
        tags=["departments"],
        summary="Complete the closure now (no open request left): archive, move or deactivate the staff",
        request=None,
        responses={200: CLOSURE_RESPONSE},
    )
    def post(self, request, department_id: int):
        department = DepartmentService.get_or_404(department_id)
        closure = DepartmentClosureService.get_scheduled_or_404(department)
        DepartmentClosureService.complete(closure=closure, actor=request.user, ip=client_ip(request))
        return success_response(
            data={"closure": DepartmentClosureSerializer(closure).data, **_detail_data(department_id)},
            message="Closure completed",
        )


class DepartmentNoticeView(APIView):
    permission_classes = [CanManageDepartments]

    @extend_schema(
        tags=["departments"],
        summary="Write the notice citizens see while the department is suspended, closing or closed",
        request=NoticeWriteSerializer,
        responses={200: envelope("DepartmentNoticeResponse", {"notice": DepartmentNoticeSerializer()})},
    )
    def put(self, request, department_id: int):
        serializer = NoticeWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        department = DepartmentService.get_or_404(department_id)
        notice = DepartmentNoticeService.save(
            actor=request.user, department=department, attrs=serializer.validated_data, ip=client_ip(request)
        )
        return success_response(data={"notice": DepartmentNoticeSerializer(notice).data}, message="Notice saved")

    @extend_schema(
        tags=["departments"],
        summary="Remove the notice",
        responses={200: envelope("DepartmentNoticeRemovedResponse")},
    )
    def delete(self, request, department_id: int):
        department = DepartmentService.get_or_404(department_id)
        DepartmentNoticeService.remove(actor=request.user, department=department, ip=client_ip(request))
        return success_response(message="Notice removed")


class MyDepartmentClosureView(APIView):
    permission_classes = [IsStaffOrAdmin]

    @extend_schema(
        tags=["departments"],
        summary="Employee and manager: the closure of my department, if one is scheduled (the banner)",
        responses={200: envelope("MyClosureResponse", {"closure": MyClosureSerializer(allow_null=True)})},
    )
    def get(self, request):
        data = DepartmentClosureService.of_member(request.user)
        if data is None:
            return success_response(data={"closure": None}, message="No closure scheduled")
        return success_response(data={"closure": MyClosureSerializer(data).data}, message="Department closure")

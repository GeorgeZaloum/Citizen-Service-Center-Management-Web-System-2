from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.views import APIView

from apps.feedback.selectors import (
    COMPLAINT_COLUMNS,
    MY_COMPLAINT_COLUMNS,
    can_handle,
    citizen_complaints,
    complaints_visible_to,
    filter_complaints,
    open_complaints_by_department,
)
from apps.feedback.services import ComplaintService, RatingService
from shared.constants import ROLE_SYSTEM_ADMIN
from shared.filters import filter_and_paginate
from shared.responses import envelope, success_response
from shared.utils import client_ip

from .permissions import CanGiveFeedback, CanHandleComplaints
from .serializers import (
    CloseComplaintSerializer,
    ComplaintCreateSerializer,
    ComplaintDetailSerializer,
    ComplaintOptionsSerializer,
    ComplaintQuerySerializer,
    ComplaintRowSerializer,
    MyComplaintSerializer,
    OpenByDepartmentSerializer,
    RatingCreateSerializer,
    RatingStateSerializer,
)

RATING_RESPONSE = envelope("RatingStateResponse", {"rating_state": RatingStateSerializer()})
MY_COMPLAINT_RESPONSE = envelope("MyComplaintResponse", {"complaint": MyComplaintSerializer()})
COMPLAINT_RESPONSE = envelope("ComplaintDetailResponse", {"complaint": ComplaintDetailSerializer()})


# ---------------------------------------------------------------------- UC-55
class MyRatingView(APIView):
    permission_classes = [CanGiveFeedback]

    @extend_schema(
        tags=["feedback"],
        summary="UC-55 The rating of my request: the form when available, or the saved rating read-only",
        responses={200: RATING_RESPONSE},
    )
    def get(self, request, request_id: int):
        own, rating = RatingService.get_for_citizen(citizen=request.user, request_id=request_id, ip=client_ip(request))
        state = {"available": rating is None and RatingService.is_available(own), "rating": rating}
        return success_response(data={"rating_state": RatingStateSerializer(state).data}, message="Rating")

    @extend_schema(
        tags=["feedback"],
        summary="UC-55 Rate the service and the employee of my completed request (once)",
        request=RatingCreateSerializer,
        responses={201: RATING_RESPONSE, 200: RATING_RESPONSE},
    )
    def post(self, request, request_id: int):
        serializer = RatingCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        rating, created = RatingService.rate(
            citizen=request.user, request_id=request_id, **serializer.validated_data, ip=client_ip(request)
        )
        state = {"available": False, "rating": rating}
        return success_response(
            data={"rating_state": RatingStateSerializer(state).data},
            message="Thank you for your rating" if created else "The request has already been rated",
            status_code=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


# ---------------------------------------------------------------------- UC-56, UC-57
class MyComplaintListView(APIView):
    permission_classes = [CanGiveFeedback]

    @extend_schema(
        tags=["feedback"],
        operation_id="my_complaints_list",
        summary="UC-57 My complaints, newest first",
        parameters=MY_COMPLAINT_COLUMNS.openapi_parameters(),
        responses={200: envelope("MyComplaintListResponse", {"complaints": MyComplaintSerializer(many=True)}, True)},
    )
    def get(self, request):
        rows, meta = filter_and_paginate(request, citizen_complaints(request.user), MY_COMPLAINT_COLUMNS)
        return success_response(
            data={"complaints": MyComplaintSerializer(rows, many=True).data}, message="My complaints", meta=meta
        )

    @extend_schema(
        tags=["feedback"],
        summary="UC-56 Submit a complaint about one of my requests",
        request=ComplaintCreateSerializer,
        responses={201: MY_COMPLAINT_RESPONSE},
    )
    def post(self, request):
        serializer = ComplaintCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        complaint = ComplaintService.submit(citizen=request.user, **serializer.validated_data, ip=client_ip(request))
        return success_response(
            data={"complaint": MyComplaintSerializer(complaint).data},
            message="Complaint submitted",
            status_code=status.HTTP_201_CREATED,
        )


class MyComplaintOptionsView(APIView):
    permission_classes = [CanGiveFeedback]

    @extend_schema(
        tags=["feedback"],
        summary="UC-56 step 2 The subjects I may complain about for this request",
        responses={200: envelope("ComplaintOptionsResponse", {"options": ComplaintOptionsSerializer()})},
    )
    def get(self, request, request_id: int):
        options = ComplaintService.options(citizen=request.user, request_id=request_id, ip=client_ip(request))
        return success_response(data={"options": ComplaintOptionsSerializer(options).data}, message="Options")


class MyComplaintDetailView(APIView):
    permission_classes = [CanGiveFeedback]

    @extend_schema(tags=["feedback"], summary="UC-57 One of my complaints", responses={200: MY_COMPLAINT_RESPONSE})
    def get(self, request, complaint_id: int):
        complaint = ComplaintService.get_own_or_404(
            citizen=request.user, complaint_id=complaint_id, ip=client_ip(request)
        )
        return success_response(data={"complaint": MyComplaintSerializer(complaint).data}, message="Complaint")


# ---------------------------------------------------------------------- UC-58, UC-59
def _detail(request, complaint):
    context = {"can_handle": can_handle(request.user, complaint)}
    return {"complaint": ComplaintDetailSerializer(complaint, context=context).data}


class ComplaintListView(APIView):
    permission_classes = [CanHandleComplaints]

    @extend_schema(
        tags=["complaints"],
        operation_id="complaints_list",
        summary="UC-58, UC-59 The complaints routed to me (manager) or of the whole center (System Administrator)",
        parameters=[ComplaintQuerySerializer, *COMPLAINT_COLUMNS.openapi_parameters()],
        responses={
            200: envelope(
                "ComplaintListResponse",
                {
                    "complaints": ComplaintRowSerializer(many=True),
                    "open_by_department": OpenByDepartmentSerializer(many=True, allow_null=True),
                },
                paginated=True,
            )
        },
    )
    def get(self, request):
        query = ComplaintQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        filters = dict(query.validated_data)
        is_admin = request.user.role == ROLE_SYSTEM_ADMIN
        if not is_admin:
            filters.pop("department", None)
        queryset = filter_complaints(complaints_visible_to(request.user), **filters)
        rows, meta = filter_and_paginate(request, queryset, COMPLAINT_COLUMNS)
        return success_response(
            data={
                "complaints": ComplaintRowSerializer(rows, many=True).data,
                "open_by_department": OpenByDepartmentSerializer(open_complaints_by_department(), many=True).data
                if is_admin
                else None,
            },
            message="Complaints",
            meta=meta,
        )


class ComplaintDetailView(APIView):
    permission_classes = [CanHandleComplaints]

    @extend_schema(
        tags=["complaints"],
        summary="UC-58, UC-59 A complaint, without changing it",
        responses={200: COMPLAINT_RESPONSE},
    )
    def get(self, request, complaint_id: int):
        complaint = ComplaintService.get_visible_or_404(
            actor=request.user, complaint_id=complaint_id, ip=client_ip(request)
        )
        return success_response(data=_detail(request, complaint), message="Complaint")


class ComplaintOpenView(APIView):
    permission_classes = [CanHandleComplaints]

    @extend_schema(
        tags=["complaints"],
        summary="UC-58 step 2 Open a complaint: an OPEN complaint routed to me moves to IN_REVIEW",
        request=None,
        responses={200: COMPLAINT_RESPONSE},
    )
    def post(self, request, complaint_id: int):
        complaint = ComplaintService.open(actor=request.user, complaint_id=complaint_id, ip=client_ip(request))
        return success_response(data=_detail(request, complaint), message="Complaint")


class ComplaintCloseView(APIView):
    permission_classes = [CanHandleComplaints]

    @extend_schema(
        tags=["complaints"],
        summary="UC-58 Record the action taken and close the complaint; the citizen is notified",
        request=CloseComplaintSerializer,
        responses={200: COMPLAINT_RESPONSE},
    )
    def post(self, request, complaint_id: int):
        serializer = CloseComplaintSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        complaint = ComplaintService.close(
            actor=request.user, complaint_id=complaint_id, **serializer.validated_data, ip=client_ip(request)
        )
        return success_response(data=_detail(request, complaint), message="Complaint closed")

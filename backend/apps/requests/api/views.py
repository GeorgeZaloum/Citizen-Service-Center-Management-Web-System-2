from pathlib import PurePath

from django.http import FileResponse
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.views import APIView

from apps.requests.selectors import (
    citizen_requests,
    filter_requests,
    find_by_reference,
    request_timeline,
    requests_visible_to,
)
from apps.requests.services import (
    FILE_ATTACHMENT,
    FILE_ID_CARD,
    FILE_RESULT,
    RequestAssignmentService,
    RequestDecisionService,
    RequestService,
    RequestSubmissionService,
)
from shared.exceptions import ResourceNotFound
from shared.pagination import paginate
from shared.responses import envelope, success_response
from shared.utils import client_ip

from .permissions import CanDecideRequests, CanReassignRequests, CanSubmitRequests, CanViewRequests
from .serializers import (
    AssignableEmployeeSerializer,
    AttachmentUploadSerializer,
    CancelSerializer,
    CitizenRequestDetailSerializer,
    CitizenRequestListQuerySerializer,
    CitizenRequestSerializer,
    CompleteSerializer,
    DraftCreateSerializer,
    DraftUpdateSerializer,
    NoteSerializer,
    ReassignSerializer,
    RejectSerializer,
    RequestDetailSerializer,
    RequestDocumentsSerializer,
    RequestedDocumentUploadSerializer,
    RequestListQuerySerializer,
    RequestSerializer,
    TimelineSerializer,
    TrackingSerializer,
    TrackQuerySerializer,
)

DETAIL_RESPONSE = envelope("RequestResponse", {"request": RequestDetailSerializer()})
MY_DETAIL_RESPONSE = envelope("CitizenRequestResponse", {"request": CitizenRequestDetailSerializer()})
FILE_TYPES = {".pdf": "application/pdf", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg"}
FILE_RESPONSE = {(200, "application/octet-stream"): OpenApiResponse(OpenApiTypes.BINARY)}


def _visible(request, request_id):
    return RequestService.get_visible_or_404(actor=request.user, request_id=request_id, ip=client_ip(request))


def _detail_data(request, request_id):
    return {"request": RequestDetailSerializer(_visible(request, request_id), context={"request": request}).data}


def _file_response(file_field, name):
    """The file itself (not the JSON envelope), never cached by the browser."""
    extension = PurePath(file_field.name).suffix.lower()
    response = FileResponse(
        file_field.open("rb"),
        content_type=FILE_TYPES.get(extension, "application/octet-stream"),
        filename=f"{name}{extension}",
    )
    response["Cache-Control"] = "private, no-store"
    return response


class RequestListView(APIView):
    permission_classes = [CanViewRequests]

    @extend_schema(
        tags=["requests"],
        operation_id="requests_list",
        summary="Requests of the caller's department, oldest first (administrator: all departments)",
        parameters=[RequestListQuerySerializer],
        responses={200: envelope("RequestListResponse", {"requests": RequestSerializer(many=True)}, paginated=True)},
    )
    def get(self, request):
        query = RequestListQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        queryset = filter_requests(requests_visible_to(request.user), actor=request.user, **query.validated_data)
        requests, meta = paginate(request, queryset)
        return success_response(
            data={"requests": RequestSerializer(requests, many=True, context={"request": request}).data},
            message="Requests list",
            meta=meta,
        )


class RequestDetailView(APIView):
    permission_classes = [CanViewRequests]

    @extend_schema(
        tags=["requests"],
        summary="UC-29 Review a request: form answers, attachments, applicant, history, notes, decisions",
        responses={200: DETAIL_RESPONSE},
    )
    def get(self, request, request_id: int):
        return success_response(data=_detail_data(request, request_id), message="Request detail")


class _RequestFileView(APIView):
    """Returns the file itself (not the JSON envelope), after the scope check; every access is recorded."""

    permission_classes = [CanViewRequests]
    kind = None

    def _send(self, request, request_id, key):
        service_request = _visible(request, request_id)
        file_field, name = RequestService.open_file(
            actor=request.user, request=service_request, kind=self.kind, key=key, ip=client_ip(request)
        )
        return _file_response(file_field, name)


class RequestAttachmentFileView(_RequestFileView):
    kind = FILE_ATTACHMENT

    @extend_schema(tags=["requests"], summary="UC-29 Open an attachment of the request", responses=FILE_RESPONSE)
    def get(self, request, request_id: int, attachment_id: int):
        return self._send(request, request_id, attachment_id)


class RequestIdentityDocumentView(_RequestFileView):
    kind = FILE_ID_CARD

    @extend_schema(
        tags=["requests"],
        summary="UC-29 Open one side of the applicant's ID card (FR-VER-02)",
        responses=FILE_RESPONSE,
    )
    def get(self, request, request_id: int, side: str):
        if side.upper() not in {"FRONT", "BACK"}:
            raise ResourceNotFound("File not found.")
        return self._send(request, request_id, side.upper())


class RequestResultDocumentView(_RequestFileView):
    kind = FILE_RESULT

    @extend_schema(
        tags=["requests"], summary="Download the resulting document of a completed request", responses=FILE_RESPONSE
    )
    def get(self, request, request_id: int):
        return self._send(request, request_id, None)


class RequestTakeView(APIView):
    permission_classes = [CanDecideRequests]

    @extend_schema(
        tags=["requests"],
        summary="UC-45 Take an unassigned request (locked: only one employee can hold it)",
        request=None,
        responses={200: DETAIL_RESPONSE},
    )
    def post(self, request, request_id: int):
        RequestAssignmentService.take(actor=request.user, request_id=request_id, ip=client_ip(request))
        return success_response(data=_detail_data(request, request_id), message="Request taken")


class RequestAssignableEmployeesView(APIView):
    permission_classes = [CanReassignRequests]

    @extend_schema(
        tags=["requests"],
        summary="UC-47 Active employees of the department a request can move to, with their open requests",
        responses={
            200: envelope("AssignableEmployeesResponse", {"employees": AssignableEmployeeSerializer(many=True)})
        },
    )
    def get(self, request, request_id: int):
        _service_request, employees = RequestAssignmentService.employees_for(
            actor=request.user, request_id=request_id, ip=client_ip(request)
        )
        return success_response(
            data={"employees": AssignableEmployeeSerializer(employees, many=True).data}, message="Employees"
        )


class RequestReassignView(APIView):
    permission_classes = [CanReassignRequests]

    @extend_schema(
        tags=["requests"],
        summary="UC-47 Move a request to another employee of the department, with a reason",
        request=ReassignSerializer,
        responses={200: DETAIL_RESPONSE},
    )
    def post(self, request, request_id: int):
        serializer = ReassignSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        RequestAssignmentService.reassign(
            actor=request.user, request_id=request_id, **serializer.validated_data, ip=client_ip(request)
        )
        return success_response(data=_detail_data(request, request_id), message="Request reassigned")


class RequestDocumentsView(APIView):
    permission_classes = [CanDecideRequests]

    @extend_schema(
        tags=["requests"],
        summary="UC-30 Request additional documents (IN_PROGRESS -> AWAITING_DOCUMENTS)",
        request=RequestDocumentsSerializer,
        responses={200: DETAIL_RESPONSE},
    )
    def post(self, request, request_id: int):
        serializer = RequestDocumentsSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        RequestDecisionService.request_documents(
            actor=request.user,
            request=_visible(request, request_id),
            **serializer.validated_data,
            ip=client_ip(request),
        )
        return success_response(data=_detail_data(request, request_id), message="Additional documents requested")


class RequestRejectView(APIView):
    permission_classes = [CanDecideRequests]

    @extend_schema(
        tags=["requests"],
        summary="UC-31 Reject a request with a mandatory reason (final)",
        request=RejectSerializer,
        responses={200: DETAIL_RESPONSE},
    )
    def post(self, request, request_id: int):
        serializer = RejectSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        RequestDecisionService.reject(
            actor=request.user,
            request=_visible(request, request_id),
            reason=serializer.validated_data["reason"],
            ip=client_ip(request),
        )
        return success_response(data=_detail_data(request, request_id), message="Request rejected")


class RequestCompleteView(APIView):
    permission_classes = [CanDecideRequests]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    @extend_schema(
        tags=["requests"],
        summary="UC-32 Complete a request with the resulting PDF or a collection appointment (final)",
        request={"multipart/form-data": CompleteSerializer},
        responses={200: DETAIL_RESPONSE},
    )
    def post(self, request, request_id: int):
        serializer = CompleteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        RequestDecisionService.complete(
            actor=request.user,
            request=_visible(request, request_id),
            **serializer.validated_data,
            ip=client_ip(request),
        )
        return success_response(data=_detail_data(request, request_id), message="Request completed")


class RequestNoteView(APIView):
    permission_classes = [CanDecideRequests]

    @extend_schema(
        tags=["requests"],
        summary="UC-33 Add an internal note (never shown to the citizen, cannot be edited)",
        request=NoteSerializer,
        responses={201: DETAIL_RESPONSE},
    )
    def post(self, request, request_id: int):
        serializer = NoteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        RequestService.add_note(
            actor=request.user,
            request=_visible(request, request_id),
            text=serializer.validated_data["text"],
            ip=client_ip(request),
        )
        return success_response(
            data=_detail_data(request, request_id), message="Note added", status_code=status.HTTP_201_CREATED
        )


# ---------------------------------------------------------------------- the citizen's requests (FR-REQ-01 – 09)
def _own(request, request_id):
    return RequestSubmissionService.get_own_or_404(citizen=request.user, request_id=request_id, ip=client_ip(request))


def _my_detail_data(request, request_id):
    return {"request": CitizenRequestDetailSerializer(_own(request, request_id)).data}


class MyRequestTrackView(APIView):
    permission_classes = [CanSubmitRequests]

    @extend_schema(
        tags=["my-requests"],
        summary="UC-49 Track my request by its reference number",
        parameters=[TrackQuerySerializer],
        responses={200: envelope("TrackingResponse", {"request": TrackingSerializer()})},
    )
    def get(self, request):
        query = TrackQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        found = find_by_reference(query.validated_data["reference_number"])
        if found is None:
            raise ResourceNotFound("Request not found.")
        # Another citizen's number gets the same answer, and the attempt is recorded (get_own_or_404).
        own = _own(request, found.id)
        return success_response(data={"request": TrackingSerializer(own).data}, message="Request status")


class MyRequestTimelineView(APIView):
    permission_classes = [CanSubmitRequests]

    @extend_schema(
        tags=["my-requests"],
        summary="UC-50 The stages of my request and their dates",
        responses={200: envelope("TimelineResponse", {"timeline": TimelineSerializer()})},
    )
    def get(self, request, request_id: int):
        own = _own(request, request_id)
        timeline = {
            "reference_number": own.reference_number or "",
            "current_status": own.status,
            "has_result_document": bool(own.result_document),
            "appointment_at": own.appointment_at,
            "appointment_notes": own.appointment_notes,
            "stages": request_timeline(own),
        }
        return success_response(data={"timeline": TimelineSerializer(timeline).data}, message="Request timeline")


class MyRequestListView(APIView):
    permission_classes = [CanSubmitRequests]

    @extend_schema(
        tags=["my-requests"],
        operation_id="my_requests_list",
        summary="FR-REQ-07 My requests and drafts with their status, newest first",
        parameters=[CitizenRequestListQuerySerializer],
        responses={
            200: envelope(
                "CitizenRequestListResponse", {"requests": CitizenRequestSerializer(many=True)}, paginated=True
            )
        },
    )
    def get(self, request):
        query = CitizenRequestListQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        requests, meta = paginate(request, citizen_requests(request.user, **query.validated_data))
        return success_response(
            data={"requests": CitizenRequestSerializer(requests, many=True).data}, message="My requests", meta=meta
        )

    @extend_schema(
        tags=["my-requests"],
        operation_id="my_requests_create",
        summary="FR-REQ-01, FR-REQ-06 Start a request as a draft, with the answers given so far",
        request=DraftCreateSerializer,
        responses={201: MY_DETAIL_RESPONSE},
    )
    def post(self, request):
        serializer = DraftCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        draft = RequestSubmissionService.create_draft(
            citizen=request.user, **serializer.validated_data, ip=client_ip(request)
        )
        return success_response(
            data=_my_detail_data(request, draft.id), message="Draft saved", status_code=status.HTTP_201_CREATED
        )


class MyRequestDetailView(APIView):
    permission_classes = [CanSubmitRequests]

    @extend_schema(
        tags=["my-requests"],
        summary="FR-REQ-03 Review my request: answers, documents, cost, what is missing, outcome",
        responses={200: MY_DETAIL_RESPONSE},
    )
    def get(self, request, request_id: int):
        return success_response(data=_my_detail_data(request, request_id), message="Request detail")

    @extend_schema(
        tags=["my-requests"],
        summary="FR-REQ-01, FR-REQ-06 Save answers in a draft",
        request=DraftUpdateSerializer,
        responses={200: MY_DETAIL_RESPONSE},
    )
    def patch(self, request, request_id: int):
        serializer = DraftUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        RequestSubmissionService.update_draft(
            request=_own(request, request_id), form_data=serializer.validated_data["form_data"]
        )
        return success_response(data=_my_detail_data(request, request_id), message="Draft saved")

    @extend_schema(
        tags=["my-requests"], summary="FR-REQ-06 Delete a draft and its documents", responses={200: envelope("Empty")}
    )
    def delete(self, request, request_id: int):
        RequestSubmissionService.delete_draft(
            citizen=request.user, request=_own(request, request_id), ip=client_ip(request)
        )
        return success_response(message="Draft deleted")


class MyRequestAttachmentsView(APIView):
    permission_classes = [CanSubmitRequests]
    parser_classes = [MultiPartParser, FormParser]

    @extend_schema(
        tags=["my-requests"],
        summary="FR-REQ-02 Upload the document for one required attachment of a draft (replaces the previous one)",
        request={"multipart/form-data": AttachmentUploadSerializer},
        responses={201: MY_DETAIL_RESPONSE},
    )
    def post(self, request, request_id: int):
        serializer = AttachmentUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        RequestSubmissionService.upload_attachment(request=_own(request, request_id), **serializer.validated_data)
        return success_response(
            data=_my_detail_data(request, request_id), message="Document uploaded", status_code=status.HTTP_201_CREATED
        )


class MyRequestAttachmentView(APIView):
    permission_classes = [CanSubmitRequests]

    @extend_schema(tags=["my-requests"], summary="FR-ARC-03 Open one of my documents", responses=FILE_RESPONSE)
    def get(self, request, request_id: int, attachment_id: int):
        return _file_response(*RequestService.file_of(_own(request, request_id), FILE_ATTACHMENT, attachment_id))

    @extend_schema(
        tags=["my-requests"], summary="FR-REQ-02 Remove a document from a draft", responses={200: MY_DETAIL_RESPONSE}
    )
    def delete(self, request, request_id: int, attachment_id: int):
        RequestSubmissionService.remove_attachment(request=_own(request, request_id), attachment_id=attachment_id)
        return success_response(data=_my_detail_data(request, request_id), message="Document removed")


class MyRequestSubmitView(APIView):
    permission_classes = [CanSubmitRequests]

    @extend_schema(
        tags=["my-requests"],
        summary="FR-REQ-04, FR-REQ-05 Submit a draft: reference number, routed to the service's department",
        request=None,
        responses={200: MY_DETAIL_RESPONSE},
    )
    def post(self, request, request_id: int):
        RequestSubmissionService.submit(citizen=request.user, request=_own(request, request_id), ip=client_ip(request))
        return success_response(data=_my_detail_data(request, request_id), message="Request submitted")


class MyRequestCancelView(APIView):
    permission_classes = [CanSubmitRequests]

    @extend_schema(
        tags=["my-requests"],
        summary="FR-REQ-09 Cancel my request before its processing starts (a paid fee is refunded)",
        request=CancelSerializer,
        responses={200: MY_DETAIL_RESPONSE},
    )
    def post(self, request, request_id: int):
        serializer = CancelSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        RequestSubmissionService.cancel(
            citizen=request.user,
            request=_own(request, request_id),
            reason=serializer.validated_data["reason"],
            ip=client_ip(request),
        )
        return success_response(data=_my_detail_data(request, request_id), message="Request cancelled")


class MyRequestDocumentFileView(APIView):
    permission_classes = [CanSubmitRequests]
    parser_classes = [MultiPartParser, FormParser]

    @extend_schema(
        tags=["my-requests"],
        summary="FR-REQ-08 Upload one of the documents the employee asked for (replaces the previous one)",
        request={"multipart/form-data": RequestedDocumentUploadSerializer},
        responses={201: MY_DETAIL_RESPONSE},
    )
    def post(self, request, request_id: int, document_request_id: int):
        serializer = RequestedDocumentUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        RequestSubmissionService.upload_requested_document(
            request=_own(request, request_id), document_request_id=document_request_id, **serializer.validated_data
        )
        return success_response(
            data=_my_detail_data(request, request_id), message="Document uploaded", status_code=status.HTTP_201_CREATED
        )


class MyRequestProvideDocumentsView(APIView):
    permission_classes = [CanSubmitRequests]

    @extend_schema(
        tags=["my-requests"],
        summary="FR-REQ-08 Send the requested documents back to the employee (AWAITING_DOCUMENTS -> IN_PROGRESS)",
        request=None,
        responses={200: MY_DETAIL_RESPONSE},
    )
    def post(self, request, request_id: int, document_request_id: int):
        RequestSubmissionService.provide_documents(
            citizen=request.user,
            request=_own(request, request_id),
            document_request_id=document_request_id,
            ip=client_ip(request),
        )
        return success_response(data=_my_detail_data(request, request_id), message="Documents provided")


class MyRequestResultDocumentView(APIView):
    permission_classes = [CanSubmitRequests]

    @extend_schema(
        tags=["my-requests"], summary="Download the resulting document of my completed request", responses=FILE_RESPONSE
    )
    def get(self, request, request_id: int):
        return _file_response(*RequestService.file_of(_own(request, request_id), FILE_RESULT, None))

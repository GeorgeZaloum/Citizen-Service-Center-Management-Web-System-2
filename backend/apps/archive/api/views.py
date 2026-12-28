from django.http import FileResponse
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import status
from rest_framework.views import APIView

from apps.archive.models import MonthlyArchive
from apps.archive.selectors import (
    ARCHIVE_COLUMNS,
    MONTHLY_ARCHIVE_COLUMNS,
    archive_visible_to,
    filter_archive,
    get_monthly_archive,
    monthly_archives,
)
from apps.archive.services import ArchivePolicyService, ArchiveService, MonthlyArchiveService
from shared.exceptions import BusinessRuleViolation, ResourceNotFound
from shared.filters import filter_and_paginate
from shared.responses import envelope, success_response
from shared.utils import client_ip

from .permissions import CanManageMonthlyArchive, CanSearchArchive
from .serializers import (
    ArchivedRequestDetailSerializer,
    ArchivedRequestSerializer,
    ArchivePolicySerializer,
    ArchiveQuerySerializer,
    ArchiveScheduleSerializer,
    MonthlyArchiveRunSerializer,
    MonthlyArchiveSerializer,
    VerificationSerializer,
)


class ArchiveListView(APIView):
    permission_classes = [CanSearchArchive]

    @extend_schema(
        tags=["archive"],
        operation_id="archive_list",
        summary="FR-ARC-02 Search the archive of completed and rejected requests, within the caller's scope",
        parameters=[ArchiveQuerySerializer, *ARCHIVE_COLUMNS.openapi_parameters()],
        responses={
            200: envelope("ArchiveListResponse", {"requests": ArchivedRequestSerializer(many=True)}, paginated=True)
        },
    )
    def get(self, request):
        query = ArchiveQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        queryset = filter_archive(archive_visible_to(request.user), **query.validated_data)
        entries, meta = filter_and_paginate(request, queryset, ARCHIVE_COLUMNS)
        return success_response(
            data={"requests": ArchivedRequestSerializer(entries, many=True).data}, message="Archive", meta=meta
        )


class ArchiveDetailView(APIView):
    permission_classes = [CanSearchArchive]

    @extend_schema(
        tags=["archive"],
        summary="FR-ARC-01 An archived request: answers, documents, decision and payment as they were when it closed",
        responses={200: envelope("ArchivedRequestResponse", {"request": ArchivedRequestDetailSerializer()})},
    )
    def get(self, request, entry_id: int):
        entry = ArchiveService.get_visible_or_404(actor=request.user, entry_id=entry_id, ip=client_ip(request))
        return success_response(
            data={"request": ArchivedRequestDetailSerializer(entry).data}, message="Archived request"
        )


# ---------------------------------------------------------------------- monthly archive (professor's note 1)
ARCHIVE_RESPONSE = envelope("MonthlyArchiveResponse", {"archive": MonthlyArchiveSerializer()})


def _schedule_data():
    may_run, reason = MonthlyArchiveService.rest_check()
    return {
        "policy": ArchivePolicyService.current(),
        "may_run_now": may_run,
        "reason": reason,
        "next_window": MonthlyArchiveService.next_window(),
        "pending_periods": MonthlyArchiveService.pending_periods(),
    }


class MonthlyArchiveListView(APIView):
    permission_classes = [CanManageMonthlyArchive]

    @extend_schema(
        tags=["archive"],
        operation_id="monthly_archives_list",
        summary="The monthly archive packages, filtered by any column",
        parameters=MONTHLY_ARCHIVE_COLUMNS.openapi_parameters(),
        responses={
            200: envelope(
                "MonthlyArchiveListResponse", {"archives": MonthlyArchiveSerializer(many=True)}, paginated=True
            )
        },
    )
    def get(self, request):
        archives, meta = filter_and_paginate(request, monthly_archives(), MONTHLY_ARCHIVE_COLUMNS)
        return success_response(
            data={"archives": MonthlyArchiveSerializer(archives, many=True).data}, message="Monthly archives", meta=meta
        )


class MonthlyArchiveRunView(APIView):
    permission_classes = [CanManageMonthlyArchive]

    @extend_schema(
        tags=["archive"],
        summary="Archive a finished month now, outside the rest window (recorded in the activity log)",
        request=MonthlyArchiveRunSerializer,
        responses={201: ARCHIVE_RESPONSE},
    )
    def post(self, request):
        serializer = MonthlyArchiveRunSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        archive = MonthlyArchiveService.run_manual(
            actor=request.user, period=serializer.validated_data["period"], ip=client_ip(request)
        )
        if archive is None:
            raise BusinessRuleViolation("This month is being archived right now.", code="archive_running")
        return success_response(
            data={"archive": MonthlyArchiveSerializer(archive).data},
            message="Monthly archive built" if archive.status == MonthlyArchive.STATUS_COMPLETED else "Archive failed",
            status_code=status.HTTP_201_CREATED,
        )


class MonthlyArchiveScheduleView(APIView):
    permission_classes = [CanManageMonthlyArchive]

    @extend_schema(
        tags=["archive"],
        summary="When the archive may run: the policy, whether now is a rest window, the next one, months due",
        responses={200: envelope("ArchiveScheduleResponse", {"schedule": ArchiveScheduleSerializer()})},
    )
    def get(self, request):
        return success_response(data={"schedule": ArchiveScheduleSerializer(_schedule_data()).data}, message="Schedule")

    @extend_schema(
        tags=["archive"],
        summary="Set the quiet window and the rest conditions of the monthly archive",
        request=ArchivePolicySerializer,
        responses={200: envelope("ArchiveScheduleUpdateResponse", {"schedule": ArchiveScheduleSerializer()})},
    )
    def put(self, request):
        serializer = ArchivePolicySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        ArchivePolicyService.update(actor=request.user, attrs=serializer.validated_data, ip=client_ip(request))
        return success_response(
            data={"schedule": ArchiveScheduleSerializer(_schedule_data()).data}, message="Archive schedule updated"
        )


class MonthlyArchiveDetailView(APIView):
    permission_classes = [CanManageMonthlyArchive]

    @extend_schema(tags=["archive"], summary="A monthly archive package", responses={200: ARCHIVE_RESPONSE})
    def get(self, request, archive_id: int):
        archive = _monthly_or_404(archive_id)
        return success_response(data={"archive": MonthlyArchiveSerializer(archive).data}, message="Monthly archive")


class MonthlyArchiveVerifyView(APIView):
    permission_classes = [CanManageMonthlyArchive]

    @extend_schema(
        tags=["archive"],
        summary="Verify a package: its hash, every dataset's hash, and its link to the previous month",
        request=None,
        responses={200: envelope("ArchiveVerificationResponse", {"verification": VerificationSerializer()})},
    )
    def post(self, request, archive_id: int):
        archive = _monthly_or_404(archive_id)
        result = MonthlyArchiveService.verify(actor=request.user, archive=archive, ip=client_ip(request))
        return success_response(data={"verification": result}, message="Verification done")


class MonthlyArchiveDownloadView(APIView):
    permission_classes = [CanManageMonthlyArchive]

    @extend_schema(
        tags=["archive"],
        summary="Download a package (ZIP of JSON Lines with its manifest); every download is recorded",
        responses={(200, "application/zip"): OpenApiResponse(OpenApiTypes.BINARY)},
    )
    def get(self, request, archive_id: int):
        archive = _monthly_or_404(archive_id)
        handle, name = MonthlyArchiveService.open_package(actor=request.user, archive=archive, ip=client_ip(request))
        response = FileResponse(handle, content_type="application/zip", filename=name, as_attachment=True)
        response["Cache-Control"] = "private, no-store"
        return response


def _monthly_or_404(archive_id):
    archive = get_monthly_archive(archive_id)
    if archive is None:
        raise ResourceNotFound("Monthly archive not found.")
    return archive

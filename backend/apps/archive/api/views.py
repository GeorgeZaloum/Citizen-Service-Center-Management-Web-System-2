from drf_spectacular.utils import extend_schema
from rest_framework.views import APIView

from apps.archive.selectors import archive_visible_to, filter_archive
from apps.archive.services import ArchiveService
from shared.pagination import paginate
from shared.responses import envelope, success_response
from shared.utils import client_ip

from .permissions import CanSearchArchive
from .serializers import ArchivedRequestDetailSerializer, ArchivedRequestSerializer, ArchiveQuerySerializer


class ArchiveListView(APIView):
    permission_classes = [CanSearchArchive]

    @extend_schema(
        tags=["archive"],
        operation_id="archive_list",
        summary="FR-ARC-02 Search the archive of completed and rejected requests, within the caller's scope",
        parameters=[ArchiveQuerySerializer],
        responses={
            200: envelope("ArchiveListResponse", {"requests": ArchivedRequestSerializer(many=True)}, paginated=True)
        },
    )
    def get(self, request):
        query = ArchiveQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        entries, meta = paginate(request, filter_archive(archive_visible_to(request.user), **query.validated_data))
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

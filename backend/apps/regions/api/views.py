from pathlib import PurePath

from django.http import FileResponse
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import permissions
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.views import APIView

from apps.regions.selectors import governorates_in_feather_order, regions_with_governorates
from apps.regions.services import GovernorateService, RegionService
from shared.exceptions import ResourceNotFound
from shared.responses import envelope, success_response
from shared.utils import client_ip

from .permissions import CanEditGovernorates
from .serializers import (
    GovernorateCardSerializer,
    GovernorateDetailSerializer,
    GovernorateImageUploadSerializer,
    GovernorateUpdateSerializer,
    RegionSerializer,
    RegionUpdateSerializer,
)

IMAGE_TYPES = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"}
DETAIL_RESPONSE = envelope("GovernorateResponse", {"governorate": GovernorateDetailSerializer()})


def _detail(slug):
    return {"governorate": GovernorateDetailSerializer(GovernorateService.get_or_404(slug)).data}


class RegionListView(APIView):
    permission_classes = [permissions.AllowAny]

    @extend_schema(
        tags=["regions"],
        operation_id="regions_list",
        summary="The five regions (tail feathers), each with its governorates in feather order (public)",
        responses={200: envelope("RegionListResponse", {"regions": RegionSerializer(many=True)})},
    )
    def get(self, request):
        regions = RegionSerializer(regions_with_governorates(), many=True).data
        return success_response(data={"regions": regions}, message="Regions")


class RegionDetailView(APIView):
    permission_classes = [CanEditGovernorates]

    @extend_schema(
        tags=["regions"],
        operation_id="regions_update",
        summary="Edit a region's description (System Administrator)",
        request=RegionUpdateSerializer,
        responses={200: envelope("RegionResponse", {"region": RegionSerializer()})},
    )
    def patch(self, request, slug: str):
        serializer = RegionUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        region = RegionService.update(
            actor=request.user,
            region=RegionService.get_or_404(slug),
            attrs=serializer.validated_data,
            ip=client_ip(request),
        )
        return success_response(data={"region": RegionSerializer(region).data}, message="Region updated")


class GovernorateListView(APIView):
    permission_classes = [permissions.AllowAny]

    @extend_schema(
        tags=["regions"],
        operation_id="regions_governorates_list",
        summary="The fourteen governorates (wing feathers): LEFT wing 1 – 7, then RIGHT wing 1 – 7 (public)",
        responses={200: envelope("GovernorateListResponse", {"governorates": GovernorateCardSerializer(many=True)})},
    )
    def get(self, request):
        governorates = GovernorateCardSerializer(governorates_in_feather_order(), many=True).data
        return success_response(data={"governorates": governorates}, message="Governorates")


class GovernorateDetailView(APIView):
    permission_classes = [CanEditGovernorates]

    @extend_schema(
        tags=["regions"],
        operation_id="regions_governorate_detail",
        summary="A governorate's article: paragraphs, landmarks, photo with its credit, previous and next (public)",
        responses={200: DETAIL_RESPONSE},
    )
    def get(self, request, slug: str):
        return success_response(data=_detail(slug), message="Governorate")

    @extend_schema(
        tags=["regions"],
        operation_id="regions_governorate_update",
        summary="Edit a governorate: text, landmarks, region, wing and feather (System Administrator)",
        request=GovernorateUpdateSerializer,
        responses={200: DETAIL_RESPONSE},
    )
    def patch(self, request, slug: str):
        serializer = GovernorateUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        governorate = GovernorateService.get_or_404(slug)
        GovernorateService.update(
            actor=request.user, governorate=governorate, attrs=serializer.validated_data, ip=client_ip(request)
        )
        return success_response(data=_detail(governorate.slug), message="Governorate updated")


class GovernorateImageView(APIView):
    permission_classes = [CanEditGovernorates]
    parser_classes = [MultiPartParser, FormParser]

    @extend_schema(
        tags=["regions"],
        operation_id="regions_governorate_image",
        summary="The governorate's photo (public); credit it with the author, licence and source of the article",
        responses={(200, "image/*"): OpenApiResponse(OpenApiTypes.BINARY)},
    )
    def get(self, request, slug: str):
        governorate = GovernorateService.get_or_404(slug)
        if not governorate.image:
            raise ResourceNotFound("The governorate has no photo.", code="image_not_found")
        extension = PurePath(governorate.image.name).suffix.lower()
        try:
            handle = governorate.image.open("rb")
        except FileNotFoundError as error:
            raise ResourceNotFound("The governorate has no photo.", code="image_not_found") from error
        response = FileResponse(
            handle, content_type=IMAGE_TYPES.get(extension, "application/octet-stream"), filename=f"{slug}{extension}"
        )
        response["Cache-Control"] = "public, max-age=86400"
        return response

    @extend_schema(
        tags=["regions"],
        operation_id="regions_governorate_image_update",
        summary="Replace the photo with its credit: author, licence and source required (System Administrator)",
        request={"multipart/form-data": GovernorateImageUploadSerializer},
        responses={200: DETAIL_RESPONSE},
    )
    def put(self, request, slug: str):
        serializer = GovernorateImageUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = dict(serializer.validated_data)
        governorate = GovernorateService.get_or_404(slug)
        GovernorateService.set_image(
            actor=request.user, governorate=governorate, file=data.pop("image"), credit=data, ip=client_ip(request)
        )
        return success_response(data=_detail(slug), message="Photo saved")

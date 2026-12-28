from pathlib import PurePath

from django.http import FileResponse
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import permissions, serializers, status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.views import APIView

from apps.services.selectors import (
    SERVICE_COLUMNS,
    active_stamp_types,
    catalog_departments,
    catalog_featured_departments,
    catalog_services,
    department_of_service,
    filter_services,
    get_catalog_department,
    get_catalog_guide_service,
    get_catalog_service,
    get_stamp_type_with_usage,
    services_using_stamp,
    services_visible_to,
    stamp_types_with_usage,
)
from apps.services.services import ServiceDefinitionService, ServiceService, StampTypeService
from shared.constants import ROLE_CITIZEN, ROLE_SYSTEM_ADMIN
from shared.exceptions import ResourceNotFound
from shared.filters import filter_and_paginate
from shared.pagination import paginate
from shared.responses import envelope, success_response
from shared.utils import client_ip

from .permissions import CanBuildServices, CanManageStamps, CanViewManagedServices
from .serializers import (
    CatalogDepartmentSerializer,
    CatalogFeaturedDepartmentSerializer,
    CatalogQuerySerializer,
    CatalogServiceDetailSerializer,
    CatalogServiceSerializer,
    FieldOrderSerializer,
    RequiredAttachmentUpdateSerializer,
    RequiredAttachmentWriteSerializer,
    ServiceDetailSerializer,
    ServiceFieldUpdateSerializer,
    ServiceFieldWriteSerializer,
    ServiceListQuerySerializer,
    ServiceSerializer,
    ServiceStatusSerializer,
    ServiceUpdateSerializer,
    ServiceWriteSerializer,
    StampTypeAdminSerializer,
    StampTypeImageSerializer,
    StampTypeSerializer,
    StampTypeStatusSerializer,
    StampTypeUpdateSerializer,
    StampTypeWriteSerializer,
    StampUsageSerializer,
    public_notice,
)

DETAIL_RESPONSE = envelope("ServiceResponse", {"service": ServiceDetailSerializer()})

APPLY_AVAILABLE = "AVAILABLE"
APPLY_LOGIN_REQUIRED = "LOGIN_REQUIRED"
APPLY_CITIZENS_ONLY = "CITIZENS_ONLY"
APPLY_DEPARTMENT_UNAVAILABLE = "DEPARTMENT_UNAVAILABLE"


def _detail_data(request, service_id):
    """Fresh service page after a change (definition, counts and actions are recomputed)."""
    service = ServiceService.get_visible_or_404(actor=request.user, service_id=service_id, ip=client_ip(request))
    return {"service": ServiceDetailSerializer(service, context={"request": request}).data}


def _manageable(request, service_id):
    return ServiceService.get_manageable(actor=request.user, service_id=service_id, ip=client_ip(request))


class ServiceListCreateView(APIView):
    def get_permissions(self):
        return [CanBuildServices()] if self.request.method == "POST" else [CanViewManagedServices()]

    @extend_schema(
        tags=["services"],
        operation_id="services_list",
        summary="Department services (manager) or UC-26 services of every department (administrator)",
        parameters=[ServiceListQuerySerializer, *SERVICE_COLUMNS.openapi_parameters()],
        responses={200: envelope("ServiceListResponse", {"services": ServiceSerializer(many=True)}, paginated=True)},
    )
    def get(self, request):
        query = ServiceListQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        filters = dict(query.validated_data)
        if request.user.role != ROLE_SYSTEM_ADMIN:
            filters.pop("department_id", None)
        queryset = filter_services(services_visible_to(request.user), **filters)
        services, meta = filter_and_paginate(request, queryset, SERVICE_COLUMNS)
        return success_response(
            data={"services": ServiceSerializer(services, many=True).data}, message="Services list", meta=meta
        )

    @extend_schema(
        tags=["services"],
        summary="UC-20 Create a service (a draft of the manager's department)",
        request=ServiceWriteSerializer,
        responses={201: DETAIL_RESPONSE},
    )
    def post(self, request):
        serializer = ServiceWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        service = ServiceService.create_service(actor=request.user, **serializer.validated_data, ip=client_ip(request))
        return success_response(
            data=_detail_data(request, service.id), message="Service created", status_code=status.HTTP_201_CREATED
        )


class ServiceDetailView(APIView):
    def get_permissions(self):
        return [CanBuildServices()] if self.request.method == "PATCH" else [CanViewManagedServices()]

    @extend_schema(
        tags=["services"],
        summary="Service page: definition, counts and available actions",
        responses={200: DETAIL_RESPONSE},
    )
    def get(self, request, service_id: int):
        return success_response(data=_detail_data(request, service_id), message="Service detail")

    @extend_schema(
        tags=["services"],
        summary="UC-24 Edit a service (a published one gets a new version)",
        request=ServiceUpdateSerializer,
        responses={200: DETAIL_RESPONSE},
    )
    def patch(self, request, service_id: int):
        serializer = ServiceUpdateSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        service = _manageable(request, service_id)
        ServiceService.update_service(
            actor=request.user, service=service, attrs=serializer.validated_data, ip=client_ip(request)
        )
        return success_response(data=_detail_data(request, service_id), message="Service updated")


class ServiceFieldListView(APIView):
    permission_classes = [CanBuildServices]

    @extend_schema(
        tags=["services"],
        summary="UC-21 Add a form field (to the end of the form)",
        request=ServiceFieldWriteSerializer,
        responses={201: DETAIL_RESPONSE},
    )
    def post(self, request, service_id: int):
        serializer = ServiceFieldWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        service = _manageable(request, service_id)
        ServiceDefinitionService.add_field(
            actor=request.user, service=service, attrs=serializer.validated_data, ip=client_ip(request)
        )
        return success_response(
            data=_detail_data(request, service_id), message="Field added", status_code=status.HTTP_201_CREATED
        )


class ServiceFieldOrderView(APIView):
    permission_classes = [CanBuildServices]

    @extend_schema(
        tags=["services"],
        summary="UC-21 Reorder the form fields",
        request=FieldOrderSerializer,
        responses={200: DETAIL_RESPONSE},
    )
    def put(self, request, service_id: int):
        serializer = FieldOrderSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        service = _manageable(request, service_id)
        ServiceDefinitionService.reorder_fields(
            actor=request.user, service=service, field_ids=serializer.validated_data["field_ids"], ip=client_ip(request)
        )
        return success_response(data=_detail_data(request, service_id), message="Fields reordered")


class ServiceFieldDetailView(APIView):
    permission_classes = [CanBuildServices]

    @extend_schema(
        tags=["services"],
        summary="UC-21 Edit a form field",
        request=ServiceFieldUpdateSerializer,
        responses={200: DETAIL_RESPONSE},
    )
    def patch(self, request, service_id: int, field_id: int):
        serializer = ServiceFieldUpdateSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        service = _manageable(request, service_id)
        ServiceDefinitionService.update_field(
            actor=request.user,
            service=service,
            field_id=field_id,
            attrs=serializer.validated_data,
            ip=client_ip(request),
        )
        return success_response(data=_detail_data(request, service_id), message="Field updated")

    @extend_schema(tags=["services"], summary="UC-21 Delete a form field", responses={200: DETAIL_RESPONSE})
    def delete(self, request, service_id: int, field_id: int):
        service = _manageable(request, service_id)
        ServiceDefinitionService.delete_field(
            actor=request.user, service=service, field_id=field_id, ip=client_ip(request)
        )
        return success_response(data=_detail_data(request, service_id), message="Field deleted")


class ServiceAttachmentListView(APIView):
    permission_classes = [CanBuildServices]

    @extend_schema(
        tags=["services"],
        summary="UC-22 Add a required attachment",
        request=RequiredAttachmentWriteSerializer,
        responses={201: DETAIL_RESPONSE},
    )
    def post(self, request, service_id: int):
        serializer = RequiredAttachmentWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        service = _manageable(request, service_id)
        ServiceDefinitionService.add_attachment(
            actor=request.user, service=service, attrs=serializer.validated_data, ip=client_ip(request)
        )
        return success_response(
            data=_detail_data(request, service_id), message="Attachment added", status_code=status.HTTP_201_CREATED
        )


class ServiceAttachmentDetailView(APIView):
    permission_classes = [CanBuildServices]

    @extend_schema(
        tags=["services"],
        summary="UC-22 Edit a required attachment",
        request=RequiredAttachmentUpdateSerializer,
        responses={200: DETAIL_RESPONSE},
    )
    def patch(self, request, service_id: int, attachment_id: int):
        serializer = RequiredAttachmentUpdateSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        service = _manageable(request, service_id)
        ServiceDefinitionService.update_attachment(
            actor=request.user,
            service=service,
            attachment_id=attachment_id,
            attrs=serializer.validated_data,
            ip=client_ip(request),
        )
        return success_response(data=_detail_data(request, service_id), message="Attachment updated")

    @extend_schema(tags=["services"], summary="UC-22 Delete a required attachment", responses={200: DETAIL_RESPONSE})
    def delete(self, request, service_id: int, attachment_id: int):
        service = _manageable(request, service_id)
        ServiceDefinitionService.delete_attachment(
            actor=request.user, service=service, attachment_id=attachment_id, ip=client_ip(request)
        )
        return success_response(data=_detail_data(request, service_id), message="Attachment deleted")


class ServicePreviewView(APIView):
    permission_classes = [CanBuildServices]

    @extend_schema(
        tags=["services"],
        summary="UC-23 Preview the service exactly as the citizen will see it",
        responses={200: envelope("ServicePreviewResponse", {"service": CatalogServiceDetailSerializer()})},
    )
    def get(self, request, service_id: int):
        service = _manageable(request, service_id)
        return success_response(
            data={"service": CatalogServiceDetailSerializer(service).data}, message="Service preview"
        )


class ServicePublishView(APIView):
    permission_classes = [CanBuildServices]

    @extend_schema(
        tags=["services"],
        summary="UC-23 Publish a draft service (saves version 1, shows it in the catalog)",
        request=None,
        responses={200: DETAIL_RESPONSE},
    )
    def post(self, request, service_id: int):
        service = _manageable(request, service_id)
        ServiceService.publish(actor=request.user, service=service, ip=client_ip(request))
        return success_response(data=_detail_data(request, service_id), message="Service published")


class ServiceStatusView(APIView):
    permission_classes = [CanViewManagedServices]

    @extend_schema(
        tags=["services"],
        summary="UC-25 / UC-26 Suspend or activate a service (administrator: reason required)",
        request=ServiceStatusSerializer,
        responses={200: DETAIL_RESPONSE},
    )
    def patch(self, request, service_id: int):
        serializer = ServiceStatusSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        service = ServiceService.get_visible_or_404(actor=request.user, service_id=service_id, ip=client_ip(request))
        ServiceService.change_status(
            actor=request.user,
            service=service,
            to_status=serializer.validated_data["status"],
            reason=serializer.validated_data["reason"],
            ip=client_ip(request),
        )
        return success_response(data=_detail_data(request, service_id), message="Service status updated")


IMAGE_TYPES = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"}
STAMP_RESPONSE = envelope("StampTypeResponse", {"stamp_type": StampTypeAdminSerializer()})


def _stamp_data(stamp_id):
    return {"stamp_type": StampTypeAdminSerializer(get_stamp_type_with_usage(stamp_id)).data}


class StampTypeListView(APIView):
    """GET: the kinds a manager may choose (FR-SRV-04): a Department Manager sees the active ones,
    the System Administrator all of them with their use. POST: a new kind (System Administrator)."""

    def get_permissions(self):
        return [CanManageStamps()] if self.request.method == "POST" else [CanViewManagedServices()]

    @extend_schema(
        tags=["services"],
        summary="FR-SRV-04 The stamp kinds and their unit prices (new Syrian pounds)",
        responses={200: envelope("StampTypeListResponse", {"stamp_types": StampTypeAdminSerializer(many=True)})},
    )
    def get(self, request):
        if request.user.role == ROLE_SYSTEM_ADMIN:
            data = StampTypeAdminSerializer(stamp_types_with_usage(), many=True).data
        else:
            data = StampTypeSerializer(active_stamp_types(), many=True).data
        return success_response(data={"stamp_types": data}, message="Stamp types")

    @extend_schema(
        tags=["services"],
        operation_id="services_stamp_types_create",
        summary="Add a stamp kind; its English is machine-translated unless given (System Administrator)",
        request=StampTypeWriteSerializer,
        responses={201: STAMP_RESPONSE},
    )
    def post(self, request):
        serializer = StampTypeWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        stamp = StampTypeService.create(actor=request.user, attrs=serializer.validated_data, ip=client_ip(request))
        return success_response(
            data=_stamp_data(stamp.id), message="Stamp kind created", status_code=status.HTTP_201_CREATED
        )


class StampTypeDetailView(APIView):
    permission_classes = [CanManageStamps]

    @extend_schema(
        tags=["services"],
        operation_id="services_stamp_types_update",
        summary="Edit a stamp kind; a new price is applied to every service that uses it (System Administrator)",
        request=StampTypeUpdateSerializer,
        responses={200: STAMP_RESPONSE},
    )
    def patch(self, request, stamp_id: int):
        serializer = StampTypeUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        stamp = StampTypeService.get_or_404(stamp_id)
        _, repriced = StampTypeService.update(
            actor=request.user, stamp=stamp, attrs=serializer.validated_data, ip=client_ip(request)
        )
        return success_response(
            data={**_stamp_data(stamp.id), "services_repriced": repriced}, message="Stamp kind updated"
        )

    @extend_schema(
        tags=["services"],
        operation_id="services_stamp_types_delete",
        summary="Delete a stamp kind no service uses; a used kind is deactivated instead (System Administrator)",
        responses={200: envelope("StampTypeDeletedResponse", {})},
    )
    def delete(self, request, stamp_id: int):
        stamp = StampTypeService.get_or_404(stamp_id)
        StampTypeService.delete(actor=request.user, stamp=stamp, ip=client_ip(request))
        return success_response(data={}, message="Stamp kind deleted")


class StampTypeStatusView(APIView):
    permission_classes = [CanManageStamps]

    @extend_schema(
        tags=["services"],
        operation_id="services_stamp_types_status",
        summary="Activate or deactivate a stamp kind (System Administrator)",
        request=StampTypeStatusSerializer,
        responses={200: STAMP_RESPONSE},
    )
    def post(self, request, stamp_id: int):
        serializer = StampTypeStatusSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        stamp = StampTypeService.get_or_404(stamp_id)
        StampTypeService.set_active(
            actor=request.user, stamp=stamp, is_active=serializer.validated_data["is_active"], ip=client_ip(request)
        )
        return success_response(data=_stamp_data(stamp.id), message="Stamp kind updated")


class StampTypeUsageView(APIView):
    permission_classes = [CanManageStamps]

    @extend_schema(
        tags=["services"],
        operation_id="services_stamp_types_usage",
        summary="The services that require a stamp kind, with the quantity (System Administrator)",
        responses={200: envelope("StampUsageResponse", {"services": StampUsageSerializer(many=True)})},
    )
    def get(self, request, stamp_id: int):
        stamp = StampTypeService.get_or_404(stamp_id)
        rows = [
            {
                "id": service.id,
                "name": service.name,
                "name_en": service.name_en,
                "department_name": service.department.name,
                "status": service.status,
                "quantity": next((s.quantity for s in service.stamps.all() if s.stamp_type_id == stamp.id), 0),
            }
            for service in services_using_stamp(stamp.id)
        ]
        return success_response(data={"services": rows}, message="Stamp usage")


class StampTypeImageView(APIView):
    parser_classes = [MultiPartParser, FormParser]

    def get_permissions(self):
        return [permissions.AllowAny()] if self.request.method == "GET" else [CanManageStamps()]

    @extend_schema(
        tags=["services"],
        operation_id="services_stamp_types_image",
        summary="The photo of a stamp kind (public)",
        responses={(200, "image/*"): OpenApiResponse(OpenApiTypes.BINARY)},
    )
    def get(self, request, stamp_id: int):
        stamp = StampTypeService.get_or_404(stamp_id)
        if not stamp.image:
            raise ResourceNotFound("The stamp kind has no photo.", code="image_not_found")
        extension = PurePath(stamp.image.name).suffix.lower()
        try:
            handle = stamp.image.open("rb")
        except FileNotFoundError as error:
            raise ResourceNotFound("The stamp kind has no photo.", code="image_not_found") from error
        response = FileResponse(handle, content_type=IMAGE_TYPES.get(extension, "application/octet-stream"))
        response["Cache-Control"] = "public, max-age=604800, immutable"
        return response

    @extend_schema(
        tags=["services"],
        operation_id="services_stamp_types_image_update",
        summary="Replace the photo of a stamp kind (System Administrator)",
        request={"multipart/form-data": StampTypeImageSerializer},
        responses={200: STAMP_RESPONSE},
    )
    def put(self, request, stamp_id: int):
        serializer = StampTypeImageSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        stamp = StampTypeService.get_or_404(stamp_id)
        StampTypeService.set_image(
            actor=request.user, stamp=stamp, file=serializer.validated_data["image"], ip=client_ip(request)
        )
        return success_response(data=_stamp_data(stamp.id), message="Photo saved")

    @extend_schema(
        tags=["services"],
        operation_id="services_stamp_types_image_delete",
        summary="Remove the photo; the stamp is drawn instead (System Administrator)",
        responses={200: STAMP_RESPONSE},
    )
    def delete(self, request, stamp_id: int):
        stamp = StampTypeService.get_or_404(stamp_id)
        StampTypeService.remove_image(actor=request.user, stamp=stamp, ip=client_ip(request))
        return success_response(data=_stamp_data(stamp.id), message="Photo removed")


# ---------------------------------------------------------------------- public catalog
class CatalogListView(APIView):
    permission_classes = [permissions.AllowAny]

    @extend_schema(
        tags=["catalog"],
        operation_id="catalog_list",
        summary="UC-27 Browse the service catalog (public); services of a closed department appear as a guide",
        parameters=[CatalogQuerySerializer],
        responses={
            200: envelope("CatalogListResponse", {"services": CatalogServiceSerializer(many=True)}, paginated=True)
        },
    )
    def get(self, request):
        query = CatalogQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        services, meta = paginate(request, catalog_services(include_guides=True, **query.validated_data))
        return success_response(
            data={"services": CatalogServiceSerializer(services, many=True).data}, message="Service catalog", meta=meta
        )


class CatalogDepartmentListView(APIView):
    permission_classes = [permissions.AllowAny]

    @extend_schema(
        tags=["catalog"],
        operation_id="catalog_departments_list",
        summary="The departments with their number of services (public); unavailable ones carry their notice",
        responses={
            200: envelope("CatalogDepartmentsResponse", {"departments": CatalogDepartmentSerializer(many=True)})
        },
    )
    def get(self, request):
        departments = CatalogDepartmentSerializer(catalog_departments(), many=True).data
        return success_response(data={"departments": departments}, message="Departments")


class CatalogFeaturedDepartmentsView(APIView):
    permission_classes = [permissions.AllowAny]

    @extend_schema(
        tags=["catalog"],
        operation_id="catalog_featured_departments_list",
        summary="The departments featured on the landing page (at most three, public), in display order",
        responses={
            200: envelope(
                "CatalogFeaturedDepartmentsResponse",
                {"departments": CatalogFeaturedDepartmentSerializer(many=True)},
            )
        },
    )
    def get(self, request):
        departments = CatalogFeaturedDepartmentSerializer(catalog_featured_departments(), many=True).data
        return success_response(data={"departments": departments}, message="Featured departments")


class CatalogDepartmentDetailView(APIView):
    permission_classes = [permissions.AllowAny]

    @extend_schema(
        tags=["catalog"],
        summary="A department's page: its notice if it is not active, and its services (or none when hidden)",
        responses={
            200: envelope(
                "CatalogDepartmentResponse",
                {"department": CatalogDepartmentSerializer(), "services": CatalogServiceSerializer(many=True)},
            )
        },
    )
    def get(self, request, department_id: int):
        department = get_catalog_department(department_id)
        if department is None:
            raise ResourceNotFound("The department is not available.", code="department_unavailable")
        services = catalog_services(include_guides=True, department_id=department_id)
        return success_response(
            data={
                "department": CatalogDepartmentSerializer(department).data,
                "services": CatalogServiceSerializer(services, many=True).data,
            },
            message="Department",
        )


class CatalogDetailView(APIView):
    permission_classes = [permissions.AllowAny]

    @extend_schema(
        tags=["catalog"],
        summary="UC-28 Service details before applying (public)",
        responses={
            200: envelope(
                "CatalogDetailResponse",
                {
                    "service": CatalogServiceDetailSerializer(),
                    "apply": serializers.ChoiceField(
                        choices=[
                            APPLY_AVAILABLE,
                            APPLY_LOGIN_REQUIRED,
                            APPLY_CITIZENS_ONLY,
                            APPLY_DEPARTMENT_UNAVAILABLE,
                        ],
                        help_text="What the Apply button leads to (UC-28 step 4, 4a, 4b; a closed department: none).",
                    ),
                },
            )
        },
    )
    def get(self, request, service_id: int):
        service = get_catalog_service(service_id)
        if service is None:
            guide = get_catalog_guide_service(service_id)
            if guide is not None:
                return success_response(
                    data={"service": CatalogServiceDetailSerializer(guide).data, "apply": APPLY_DEPARTMENT_UNAVAILABLE},
                    message="Service details (guide only)",
                )
            CatalogDetailView._unavailable(service_id)
        if not request.user.is_authenticated:
            apply = APPLY_LOGIN_REQUIRED
        elif request.user.role != ROLE_CITIZEN:
            apply = APPLY_CITIZENS_ONLY
        else:
            apply = APPLY_AVAILABLE
        return success_response(
            data={"service": CatalogServiceDetailSerializer(service).data, "apply": apply}, message="Service details"
        )

    @staticmethod
    def _unavailable(service_id):
        """A service of a department with a notice that hides its services still tells the citizen where to go."""
        department = department_of_service(service_id)
        notice = public_notice(department) if department is not None else None
        if notice is not None:
            raise ResourceNotFound(
                "The department of this service is not available.",
                code="department_unavailable",
                details={"department": {"id": department.id, "name": department.name}, "notice": notice},
            )
        raise ResourceNotFound("The service is currently unavailable.", code="service_unavailable")

from drf_spectacular.utils import extend_schema
from rest_framework import permissions, serializers, status
from rest_framework.views import APIView

from apps.services.repositories import StampTypeRepository
from apps.services.selectors import (
    catalog_departments,
    catalog_services,
    filter_services,
    get_catalog_service,
    services_visible_to,
)
from apps.services.services import ServiceDefinitionService, ServiceService
from shared.constants import ROLE_CITIZEN, ROLE_SYSTEM_ADMIN
from shared.exceptions import ResourceNotFound
from shared.pagination import paginate
from shared.responses import envelope, success_response
from shared.utils import client_ip

from .permissions import CanBuildServices, CanViewManagedServices
from .serializers import (
    CatalogDepartmentSerializer,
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
    StampTypeSerializer,
)

DETAIL_RESPONSE = envelope("ServiceResponse", {"service": ServiceDetailSerializer()})

APPLY_AVAILABLE = "AVAILABLE"
APPLY_LOGIN_REQUIRED = "LOGIN_REQUIRED"
APPLY_CITIZENS_ONLY = "CITIZENS_ONLY"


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
        parameters=[ServiceListQuerySerializer],
        responses={200: envelope("ServiceListResponse", {"services": ServiceSerializer(many=True)}, paginated=True)},
    )
    def get(self, request):
        query = ServiceListQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        filters = dict(query.validated_data)
        if request.user.role != ROLE_SYSTEM_ADMIN:
            filters.pop("department_id", None)
        services, meta = paginate(request, filter_services(services_visible_to(request.user), **filters))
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


class StampTypeListView(APIView):
    permission_classes = [CanViewManagedServices]

    @extend_schema(
        tags=["services"],
        summary="FR-SRV-04 The stamp kinds and their unit prices (new Syrian pounds)",
        responses={200: envelope("StampTypeListResponse", {"stamp_types": StampTypeSerializer(many=True)})},
    )
    def get(self, request):
        stamps = StampTypeSerializer(StampTypeRepository.all(), many=True).data
        return success_response(data={"stamp_types": stamps}, message="Stamp types")


# ---------------------------------------------------------------------- public catalog
class CatalogListView(APIView):
    permission_classes = [permissions.AllowAny]

    @extend_schema(
        tags=["catalog"],
        operation_id="catalog_list",
        summary="UC-27 Browse the service catalog (public)",
        parameters=[CatalogQuerySerializer],
        responses={
            200: envelope("CatalogListResponse", {"services": CatalogServiceSerializer(many=True)}, paginated=True)
        },
    )
    def get(self, request):
        query = CatalogQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        services, meta = paginate(request, catalog_services(**query.validated_data))
        return success_response(
            data={"services": CatalogServiceSerializer(services, many=True).data}, message="Service catalog", meta=meta
        )


class CatalogDepartmentListView(APIView):
    permission_classes = [permissions.AllowAny]

    @extend_schema(
        tags=["catalog"],
        summary="The active departments with their number of services (public: landing page, UC-27 filter)",
        responses={
            200: envelope("CatalogDepartmentsResponse", {"departments": CatalogDepartmentSerializer(many=True)})
        },
    )
    def get(self, request):
        departments = CatalogDepartmentSerializer(catalog_departments(), many=True).data
        return success_response(data={"departments": departments}, message="Departments")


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
                        choices=[APPLY_AVAILABLE, APPLY_LOGIN_REQUIRED, APPLY_CITIZENS_ONLY],
                        help_text="What the Apply button leads to (UC-28 step 4, 4a, 4b).",
                    ),
                },
            )
        },
    )
    def get(self, request, service_id: int):
        service = get_catalog_service(service_id)
        if service is None:
            raise ResourceNotFound("The service is currently unavailable.", code="service_unavailable")
        if not request.user.is_authenticated:
            apply = APPLY_LOGIN_REQUIRED
        elif request.user.role != ROLE_CITIZEN:
            apply = APPLY_CITIZENS_ONLY
        else:
            apply = APPLY_AVAILABLE
        return success_response(
            data={"service": CatalogServiceDetailSerializer(service).data, "apply": apply}, message="Service details"
        )

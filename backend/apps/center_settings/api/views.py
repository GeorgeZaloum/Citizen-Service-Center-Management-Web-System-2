from drf_spectacular.utils import extend_schema
from rest_framework.views import APIView

from apps.center_settings.selectors import current_center_settings, current_integration_settings
from apps.center_settings.services import CenterSettingsService, IntegrationSettingsService
from shared.responses import envelope, success_response
from shared.utils import client_ip

from .permissions import CanManageIntegrations, CenterSettingsPermission
from .serializers import CenterSettingsSerializer, IntegrationSettingsSerializer, IntegrationSettingsWriteSerializer

RESPONSE = envelope("CenterSettingsResponse", {"center_settings": CenterSettingsSerializer()})
INTEGRATIONS_RESPONSE = envelope(
    "IntegrationSettingsResponse", {"integration_settings": IntegrationSettingsSerializer()}
)


class CenterSettingsView(APIView):
    permission_classes = [CenterSettingsPermission]

    @extend_schema(
        tags=["center-settings"],
        summary="Center information: name, address, contact numbers, working hours (public)",
        responses={200: RESPONSE},
    )
    def get(self, request):
        data = {"center_settings": CenterSettingsSerializer(current_center_settings()).data}
        return success_response(data=data, message="Center settings")

    @extend_schema(
        tags=["center-settings"],
        summary="UC-19 Configure the center information",
        request=CenterSettingsSerializer,
        responses={200: RESPONSE},
    )
    def put(self, request):
        serializer = CenterSettingsSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        settings_row = CenterSettingsService.update(
            actor=request.user, attrs=serializer.validated_data, ip=client_ip(request)
        )
        return success_response(
            data={"center_settings": CenterSettingsSerializer(settings_row).data}, message="Center settings updated"
        )


class IntegrationSettingsView(APIView):
    permission_classes = [CanManageIntegrations]

    @extend_schema(
        tags=["center-settings"],
        summary="FR-SET-03 Payment gateway and mail server settings (secrets are never returned)",
        responses={200: INTEGRATIONS_RESPONSE},
    )
    def get(self, request):
        data = {"integration_settings": IntegrationSettingsSerializer(current_integration_settings()).data}
        return success_response(data=data, message="Integration settings")

    @extend_schema(
        tags=["center-settings"],
        summary="FR-SET-03 Configure the Stripe Test Mode keys and the mail server",
        request=IntegrationSettingsWriteSerializer,
        responses={200: INTEGRATIONS_RESPONSE},
    )
    def put(self, request):
        serializer = IntegrationSettingsWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        row = IntegrationSettingsService.update(
            actor=request.user, attrs=serializer.validated_data, ip=client_ip(request)
        )
        return success_response(
            data={"integration_settings": IntegrationSettingsSerializer(row).data},
            message="Integration settings updated",
        )

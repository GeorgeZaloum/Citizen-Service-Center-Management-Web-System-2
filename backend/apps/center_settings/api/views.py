from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.views import APIView

from apps.center_settings.selectors import (
    CALENDAR_ENTRY_COLUMNS,
    calendar_entries,
    current_center_settings,
    current_integration_settings,
)
from apps.center_settings.services import (
    CalendarEntryService,
    CenterSettingsService,
    IntegrationSettingsService,
    WorkingCalendarService,
)
from shared.filters import filter_and_paginate
from shared.responses import envelope, success_response
from shared.utils import client_ip

from .permissions import CalendarPermission, CanManageIntegrations, CenterSettingsPermission
from .serializers import (
    CalendarEntrySerializer,
    CalendarEntryUpdateSerializer,
    CalendarEntryWriteSerializer,
    CalendarMonthQuerySerializer,
    CalendarMonthSerializer,
    CenterSettingsSerializer,
    ExpectedDateQuerySerializer,
    ExpectedDateSerializer,
    IntegrationSettingsSerializer,
    IntegrationSettingsWriteSerializer,
)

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


# ---------------------------------------------------------------------- working calendar
ENTRY_RESPONSE = envelope(
    "CalendarEntryResponse",
    {
        "entry": CalendarEntrySerializer(),
        "requests_rescheduled": serializers.IntegerField(help_text="Open requests whose due date moved."),
    },
)


class CalendarMonthView(APIView):
    permission_classes = [CalendarPermission]

    @extend_schema(
        tags=["calendar"],
        summary="The working calendar of a month: working days, weekends, holidays (public)",
        parameters=[CalendarMonthQuerySerializer],
        responses={200: envelope("CalendarMonthResponse", {"calendar": CalendarMonthSerializer()})},
    )
    def get(self, request):
        query = CalendarMonthQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        month = WorkingCalendarService.month(query.validated_data["year"], query.validated_data["month"])
        return success_response(data={"calendar": CalendarMonthSerializer(month).data}, message="Working calendar")


class ExpectedDateView(APIView):
    permission_classes = [CalendarPermission]

    @extend_schema(
        tags=["calendar"],
        summary="When N working days end, counting holidays, weekends and working hours (public)",
        parameters=[ExpectedDateQuerySerializer],
        responses={200: envelope("ExpectedDateResponse", {"expected": ExpectedDateSerializer()})},
    )
    def get(self, request):
        query = ExpectedDateQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        expected = WorkingCalendarService.expected_completion(**query.validated_data)
        return success_response(data={"expected": ExpectedDateSerializer(expected).data}, message="Expected date")


class CalendarEntryListView(APIView):
    permission_classes = [CalendarPermission]

    @extend_schema(
        tags=["calendar"],
        operation_id="calendar_entries_list",
        summary="Holidays and exceptional working days, filtered by any column",
        parameters=CALENDAR_ENTRY_COLUMNS.openapi_parameters(),
        responses={
            200: envelope("CalendarEntryListResponse", {"entries": CalendarEntrySerializer(many=True)}, paginated=True)
        },
    )
    def get(self, request):
        entries, meta = filter_and_paginate(request, calendar_entries(), CALENDAR_ENTRY_COLUMNS)
        return success_response(
            data={"entries": CalendarEntrySerializer(entries, many=True).data}, message="Calendar entries", meta=meta
        )

    @extend_schema(
        tags=["calendar"],
        summary="Add an official holiday, a feast or an exceptional working day",
        request=CalendarEntryWriteSerializer,
        responses={201: ENTRY_RESPONSE},
    )
    def post(self, request):
        serializer = CalendarEntryWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        entry, moved = CalendarEntryService.create(
            actor=request.user, attrs=serializer.validated_data, ip=client_ip(request)
        )
        return success_response(
            data={"entry": CalendarEntrySerializer(entry).data, "requests_rescheduled": moved},
            message="Calendar entry added",
            status_code=status.HTTP_201_CREATED,
        )


class CalendarEntryDetailView(APIView):
    permission_classes = [CalendarPermission]

    @extend_schema(tags=["calendar"], summary="A calendar entry", responses={200: ENTRY_RESPONSE})
    def get(self, request, entry_id: int):
        entry = CalendarEntryService.get_or_404(entry_id)
        return success_response(
            data={"entry": CalendarEntrySerializer(entry).data, "requests_rescheduled": 0}, message="Calendar entry"
        )

    @extend_schema(
        tags=["calendar"],
        summary="Change a calendar entry",
        request=CalendarEntryUpdateSerializer,
        responses={200: ENTRY_RESPONSE},
    )
    def patch(self, request, entry_id: int):
        serializer = CalendarEntryUpdateSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        entry = CalendarEntryService.get_or_404(entry_id)
        entry, moved = CalendarEntryService.update(
            actor=request.user, entry=entry, attrs=serializer.validated_data, ip=client_ip(request)
        )
        return success_response(
            data={"entry": CalendarEntrySerializer(entry).data, "requests_rescheduled": moved},
            message="Calendar entry updated",
        )

    @extend_schema(
        tags=["calendar"],
        summary="Remove a calendar entry",
        responses={200: envelope("CalendarEntryDeletedResponse", {"requests_rescheduled": serializers.IntegerField()})},
    )
    def delete(self, request, entry_id: int):
        entry = CalendarEntryService.get_or_404(entry_id)
        moved = CalendarEntryService.delete(actor=request.user, entry=entry, ip=client_ip(request))
        return success_response(data={"requests_rescheduled": moved}, message="Calendar entry removed")

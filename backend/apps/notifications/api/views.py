from drf_spectacular.utils import extend_schema
from rest_framework import permissions, serializers
from rest_framework.views import APIView

from apps.notifications.selectors import (
    NOTIFICATION_COLUMNS,
    current_delay_policy,
    filter_notifications,
    notifications_of,
    unread_count,
)
from apps.notifications.services import (
    DelayAlertPolicyService,
    MailCheckService,
    NotificationService,
    TemplateService,
)
from shared.constants import ROLE_CITIZEN
from shared.filters import filter_and_paginate
from shared.responses import envelope, success_response
from shared.utils import client_ip

from .permissions import CanEditTemplates, CanManageDelayPolicy, CanSendTestEmail
from .serializers import (
    DelayAlertPolicySerializer,
    NotificationQuerySerializer,
    NotificationSerializer,
    OpenNotificationSerializer,
    TemplateSerializer,
    TemplateUpdateSerializer,
    TestEmailSerializer,
)

UNREAD_RESPONSE = envelope("UnreadCountResponse", {"unread_count": serializers.IntegerField()})
TEMPLATE_RESPONSE = envelope("NotificationTemplateResponse", {"template": TemplateSerializer()})


class NotificationListView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["notifications"],
        operation_id="notifications_list",
        summary="UC-52 My notifications, newest first, with the unread count",
        parameters=[NotificationQuerySerializer, *NOTIFICATION_COLUMNS.openapi_parameters()],
        responses={
            200: envelope(
                "NotificationListResponse", {"notifications": NotificationSerializer(many=True)}, paginated=True
            )
        },
    )
    def get(self, request):
        query = NotificationQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        queryset = filter_notifications(notifications_of(request.user), **query.validated_data)
        rows, meta = filter_and_paginate(request, queryset, NOTIFICATION_COLUMNS)
        return success_response(
            data={
                "notifications": NotificationSerializer(rows, many=True).data,
                "unread_count": unread_count(request.user),
            },
            message="Notifications",
            meta=meta,
        )


class NotificationUnreadCountView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["notifications"], summary="UC-52 The number on the notifications icon", responses={200: UNREAD_RESPONSE}
    )
    def get(self, request):
        return success_response(data={"unread_count": unread_count(request.user)}, message="Unread count")


class NotificationReadAllView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["notifications"],
        summary="UC-52 3a Mark all my notifications as read",
        request=None,
        responses={200: UNREAD_RESPONSE},
    )
    def post(self, request):
        return success_response(
            data={"unread_count": NotificationService.mark_all_read(user=request.user)}, message="All marked as read"
        )


class NotificationOpenView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["notifications"],
        summary="UC-52, UC-53 Open a notification: marks it as read and gives its request if within the user's scope",
        request=None,
        responses={200: envelope("OpenNotificationResponse", {"opened": OpenNotificationSerializer()})},
    )
    def post(self, request, notification_id: int):
        opened = NotificationService.open(user=request.user, notification_id=notification_id)
        context = {"hide_staff": request.user.role == ROLE_CITIZEN}
        return success_response(
            data={"opened": OpenNotificationSerializer(opened, context=context).data}, message="Notification"
        )


class TemplateListView(APIView):
    permission_classes = [CanEditTemplates]

    @extend_schema(
        tags=["notifications"],
        operation_id="notification_templates_list",
        summary="UC-54 The email texts of every event",
        responses={200: envelope("NotificationTemplateListResponse", {"templates": TemplateSerializer(many=True)})},
    )
    def get(self, request):
        return success_response(
            data={"templates": TemplateSerializer(TemplateService.list_all(), many=True).data}, message="Templates"
        )


class TemplateDetailView(APIView):
    permission_classes = [CanEditTemplates]

    @extend_schema(
        tags=["notifications"], summary="UC-54 The email text of one event", responses={200: TEMPLATE_RESPONSE}
    )
    def get(self, request, event: str):
        return success_response(
            data={"template": TemplateSerializer(TemplateService.get(event)).data}, message="Template"
        )

    @extend_schema(
        tags=["notifications"],
        summary="UC-54 Edit the email text of an event (allowed placeholders only)",
        request=TemplateUpdateSerializer,
        responses={200: TEMPLATE_RESPONSE},
    )
    def put(self, request, event: str):
        serializer = TemplateUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        template = TemplateService.update(
            actor=request.user, event=event, **serializer.validated_data, ip=client_ip(request)
        )
        return success_response(data={"template": TemplateSerializer(template).data}, message="Template saved")


class TemplateRestoreView(APIView):
    permission_classes = [CanEditTemplates]

    @extend_schema(
        tags=["notifications"],
        summary="UC-54 3a Restore the default text of an event",
        request=None,
        responses={200: TEMPLATE_RESPONSE},
    )
    def post(self, request, event: str):
        template = TemplateService.restore_default(actor=request.user, event=event, ip=client_ip(request))
        return success_response(data={"template": TemplateSerializer(template).data}, message="Default restored")


class TestEmailView(APIView):
    permission_classes = [CanSendTestEmail]

    @extend_schema(
        tags=["notifications"],
        operation_id="notifications_test_email",
        summary="FR-SET-03 Send one test email through the saved mail server",
        request=TestEmailSerializer,
        responses={200: envelope("TestEmailResponse", {"to": serializers.EmailField()})},
    )
    def post(self, request):
        serializer = TestEmailSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        MailCheckService.send_test(to=serializer.validated_data["to"])
        return success_response(data={"to": serializer.validated_data["to"]}, message="Test email sent")


POLICY_RESPONSE = envelope("DelayAlertPolicyResponse", {"policy": DelayAlertPolicySerializer()})


class DelayAlertPolicyView(APIView):
    permission_classes = [CanManageDelayPolicy]

    @extend_schema(
        tags=["notifications"],
        summary="When the delay alerts go out: due soon, escalation to the administrator, reminders",
        responses={200: POLICY_RESPONSE},
    )
    def get(self, request):
        return success_response(
            data={"policy": DelayAlertPolicySerializer(current_delay_policy()).data}, message="Delay alert policy"
        )

    @extend_schema(
        tags=["notifications"],
        summary="Tune the delay alert ladder (working hours of the center's calendar)",
        request=DelayAlertPolicySerializer,
        responses={200: POLICY_RESPONSE},
    )
    def put(self, request):
        serializer = DelayAlertPolicySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        policy = DelayAlertPolicyService.update(
            actor=request.user, attrs=serializer.validated_data, ip=client_ip(request)
        )
        return success_response(
            data={"policy": DelayAlertPolicySerializer(policy).data}, message="Delay alert policy updated"
        )

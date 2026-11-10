from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.views import APIView

from apps.notifications.selectors import filter_notifications, notifications_of, unread_count
from apps.notifications.services import NotificationService, TemplateService
from shared.constants import ROLE_CITIZEN
from shared.pagination import paginate
from shared.responses import envelope, success_response
from shared.utils import client_ip

from .permissions import CanEditTemplates
from .serializers import (
    NotificationQuerySerializer,
    NotificationSerializer,
    OpenNotificationSerializer,
    TemplateSerializer,
    TemplateUpdateSerializer,
)

UNREAD_RESPONSE = envelope("UnreadCountResponse", {"unread_count": serializers.IntegerField()})
TEMPLATE_RESPONSE = envelope("NotificationTemplateResponse", {"template": TemplateSerializer()})


class NotificationListView(APIView):
    @extend_schema(
        tags=["notifications"],
        operation_id="notifications_list",
        summary="UC-52 My notifications, newest first, with the unread count",
        parameters=[NotificationQuerySerializer],
        responses={
            200: envelope(
                "NotificationListResponse", {"notifications": NotificationSerializer(many=True)}, paginated=True
            )
        },
    )
    def get(self, request):
        query = NotificationQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        rows, meta = paginate(request, filter_notifications(notifications_of(request.user), **query.validated_data))
        return success_response(
            data={
                "notifications": NotificationSerializer(rows, many=True).data,
                "unread_count": unread_count(request.user),
            },
            message="Notifications",
            meta=meta,
        )


class NotificationUnreadCountView(APIView):
    @extend_schema(
        tags=["notifications"], summary="UC-52 The number on the notifications icon", responses={200: UNREAD_RESPONSE}
    )
    def get(self, request):
        return success_response(data={"unread_count": unread_count(request.user)}, message="Unread count")


class NotificationReadAllView(APIView):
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

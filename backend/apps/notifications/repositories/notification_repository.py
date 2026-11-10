from django.utils import timezone

from apps.notifications.models import Notification


class NotificationRepository:
    @staticmethod
    def create(**kwargs) -> Notification:
        return Notification.objects.create(**kwargs)

    @staticmethod
    def get_own(user, notification_id: int) -> Notification | None:
        return Notification.objects.filter(user=user, id=notification_id).first()

    @staticmethod
    def save(notification: Notification, **attrs) -> Notification:
        for key, value in attrs.items():
            setattr(notification, key, value)
        notification.save(update_fields=list(attrs.keys()))
        return notification

    @staticmethod
    def mark_all_read(user) -> int:
        return Notification.objects.filter(user=user, read_at__isnull=True).update(read_at=timezone.now())

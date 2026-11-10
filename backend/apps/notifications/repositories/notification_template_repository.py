from apps.notifications.models import NotificationTemplate


class NotificationTemplateRepository:
    @staticmethod
    def get(event: str) -> NotificationTemplate | None:
        return NotificationTemplate.objects.filter(event=event).first()

    @staticmethod
    def all_by_event() -> dict:
        return {row.event: row for row in NotificationTemplate.objects.all()}

    @staticmethod
    def update_or_create(event: str, **defaults) -> NotificationTemplate:
        row, _created = NotificationTemplate.objects.update_or_create(event=event, defaults=defaults)
        return row

    @staticmethod
    def delete(event: str) -> None:
        NotificationTemplate.objects.filter(event=event).delete()

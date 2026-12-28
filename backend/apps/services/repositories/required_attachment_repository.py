from django.db.models import Max

from apps.services.models import RequiredAttachment


class RequiredAttachmentRepository:
    @staticmethod
    def get(service_id: int, attachment_id: int) -> RequiredAttachment | None:
        return RequiredAttachment.objects.filter(service_id=service_id, id=attachment_id).first()

    @staticmethod
    def of(service):
        """The required attachments in their display order."""
        return RequiredAttachment.objects.filter(service=service).order_by("order", "id")

    @staticmethod
    def name_taken(service_id: int, name: str, exclude_id=None) -> bool:
        return (
            RequiredAttachment.objects.filter(service_id=service_id, name__iexact=name.strip())
            .exclude(id=exclude_id)
            .exists()
        )

    @staticmethod
    def create(service, **kwargs) -> RequiredAttachment:
        last = RequiredAttachment.objects.filter(service=service).aggregate(last=Max("order"))["last"]
        return RequiredAttachment.objects.create(service=service, order=(last or 0) + 1, **kwargs)

    @staticmethod
    def save(attachment: RequiredAttachment, **attrs) -> RequiredAttachment:
        for key, value in attrs.items():
            setattr(attachment, key, value)
        attachment.save(update_fields=list(attrs.keys()))
        return attachment

    @staticmethod
    def delete(attachment: RequiredAttachment) -> None:
        attachment.delete()

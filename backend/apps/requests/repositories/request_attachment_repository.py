from apps.requests.models import RequestAttachment


class RequestAttachmentRepository:
    @staticmethod
    def get(request_id: int, attachment_id: int) -> RequestAttachment | None:
        return RequestAttachment.objects.filter(request_id=request_id, id=attachment_id).first()

    @staticmethod
    def for_requirement(request_id: int, requirement_id: int) -> RequestAttachment | None:
        return RequestAttachment.objects.filter(request_id=request_id, requirement_id=requirement_id).first()

    @staticmethod
    def for_item(document_request_id: int, item_index: int) -> RequestAttachment | None:
        return RequestAttachment.objects.filter(document_request_id=document_request_id, item_index=item_index).first()

    @staticmethod
    def create(**kwargs) -> RequestAttachment:
        return RequestAttachment.objects.create(**kwargs)

    @staticmethod
    def delete(attachment: RequestAttachment) -> None:
        """The stored file goes with its row."""
        attachment.file_path.delete(save=False)
        attachment.delete()

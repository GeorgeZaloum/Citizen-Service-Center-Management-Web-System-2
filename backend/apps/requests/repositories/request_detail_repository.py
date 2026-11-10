from apps.requests.models import DocumentRequest, InternalNote, RequestAttachment, RequestStatusChange


class RequestStatusChangeRepository:
    @staticmethod
    def create(**kwargs) -> RequestStatusChange:
        return RequestStatusChange.objects.create(**kwargs)


class DocumentRequestRepository:
    @staticmethod
    def create(**kwargs) -> DocumentRequest:
        return DocumentRequest.objects.create(**kwargs)

    @staticmethod
    def get(request_id: int, document_request_id: int) -> DocumentRequest | None:
        return DocumentRequest.objects.filter(request_id=request_id, id=document_request_id).first()

    @staticmethod
    def save(document_request: DocumentRequest, **attrs) -> DocumentRequest:
        for key, value in attrs.items():
            setattr(document_request, key, value)
        document_request.save(update_fields=list(attrs.keys()))
        return document_request


class InternalNoteRepository:
    @staticmethod
    def create(**kwargs) -> InternalNote:
        return InternalNote.objects.create(**kwargs)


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

from apps.requests.models import DocumentRequest


class DocumentRequestRepository:
    @staticmethod
    def create(**kwargs) -> DocumentRequest:
        return DocumentRequest.objects.create(**kwargs)

    @staticmethod
    def get(request_id: int, document_request_id: int) -> DocumentRequest | None:
        return DocumentRequest.objects.filter(request_id=request_id, id=document_request_id).first()

    @staticmethod
    def of(request_id: int):
        """The document requests of a request, the first one first."""
        return DocumentRequest.objects.filter(request_id=request_id).order_by("created_at", "id")

    @staticmethod
    def save(document_request: DocumentRequest, **attrs) -> DocumentRequest:
        for key, value in attrs.items():
            setattr(document_request, key, value)
        document_request.save(update_fields=list(attrs.keys()))
        return document_request

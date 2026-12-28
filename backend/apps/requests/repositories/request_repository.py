from apps.requests.models import Request


class RequestRepository:
    @staticmethod
    def get_by_id(request_id: int) -> Request | None:
        return Request.objects.filter(id=request_id).first()

    @staticmethod
    def lock(request_id: int) -> Request:
        """Held until the transaction ends: of two employees taking a request, the second sees the first's result."""
        return (
            Request.objects.select_for_update(of=("self",))
            .select_related("service_version", "assigned_to")
            .get(id=request_id)
        )

    @staticmethod
    def create(**kwargs) -> Request:
        return Request.objects.create(**kwargs)

    @staticmethod
    def assign_reference_number(request: Request) -> Request:
        """Unique and readable: REQ-<year>-<6-digit id> (FR-REQ-04)."""
        request.reference_number = f"REQ-{request.submitted_at:%Y}-{request.id:06d}"
        request.save(update_fields=["reference_number"])
        return request

    @staticmethod
    def save(request: Request, **attrs) -> Request:
        for key, value in attrs.items():
            setattr(request, key, value)
        request.save(update_fields=[*attrs.keys(), "updated_at"])
        return request

    @staticmethod
    def store_result_document(request: Request, file) -> Request:
        """The resulting PDF of a completed request (UC-32)."""
        file.seek(0)
        request.result_document.save(file.name, file, save=False)
        return RequestRepository.save(request, result_document=request.result_document)

    @staticmethod
    def delete(request: Request) -> None:
        request.delete()

from apps.feedback.models import Rating


class RatingRepository:
    """Create and read only: a rating is never modified or deleted (FR-FBK-02)."""

    @staticmethod
    def create(**kwargs) -> Rating:
        return Rating.objects.create(**kwargs)

    @staticmethod
    def get_for_request(request_id: int) -> Rating | None:
        return Rating.objects.filter(request_id=request_id).first()

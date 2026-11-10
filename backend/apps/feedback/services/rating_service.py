from django.db import IntegrityError, transaction

from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.feedback.models import Rating
from apps.feedback.repositories import RatingRepository
from apps.feedback.selectors import request_handler
from apps.requests.models import Request
from apps.requests.services import RequestSubmissionService
from shared.exceptions import BusinessRuleViolation, ValidationFailed


class RatingService:
    """UC-55 Rate Service and Employee (FR-FBK-01, FR-FBK-02)."""

    @staticmethod
    def is_available(request) -> bool:
        return request.status == Request.STATUS_COMPLETED and request_handler(request) is not None

    @staticmethod
    def get_for_citizen(*, citizen, request_id, ip=None):
        """The rating form or the saved rating (UC-55 2b): (request, rating or None)."""
        request = RequestSubmissionService.get_own_or_404(citizen=citizen, request_id=request_id, ip=ip)
        return request, RatingRepository.get_for_request(request.id)

    @staticmethod
    def rate(*, citizen, request_id, service_score, employee_score, comment="", ip=None):
        """Returns (rating, created). A second submission keeps the first rating (UC-55 2b, 4b)."""
        request = RequestSubmissionService.get_own_or_404(citizen=citizen, request_id=request_id, ip=ip)
        existing = RatingRepository.get_for_request(request.id)
        if existing is not None:
            return existing, False
        if not RatingService.is_available(request):
            raise BusinessRuleViolation("The rating is not available for this request.", code="rating_not_available")
        comment = (comment or "").strip()
        RatingService._validate(service_score, employee_score, comment)
        try:
            with transaction.atomic():
                rating = RatingRepository.create(
                    request=request,
                    citizen=citizen,
                    employee=request_handler(request),
                    service_id=request.service_id,
                    service_score=service_score,
                    employee_score=employee_score,
                    comment=comment,
                )
                AuditService.log(
                    action=ActivityLog.ACTION_RATING_SUBMITTED,
                    entity_type="rating",
                    entity_id=rating.id,
                    actor=citizen,
                    department_id=request.department_id,
                    new_value={
                        "request": request.reference_number,
                        "service_score": service_score,
                        "employee_score": employee_score,
                    },
                    ip=ip,
                )
        except IntegrityError:
            # The form was submitted twice at the same moment (UC-55 4b).
            return RatingRepository.get_for_request(request.id), False
        return rating, True

    @staticmethod
    def _validate(service_score, employee_score, comment):
        """UC-55 4a."""
        errors = {}
        for field, value in (("service_score", service_score), ("employee_score", employee_score)):
            valid = isinstance(value, int) and not isinstance(value, bool)
            if not valid or not Rating.SCORE_MIN <= value <= Rating.SCORE_MAX:
                errors[field] = [f"A whole number from {Rating.SCORE_MIN} to {Rating.SCORE_MAX} is required."]
        if len(comment) > Rating.COMMENT_MAX:
            errors["comment"] = [f"The comment must not exceed {Rating.COMMENT_MAX} characters."]
        if errors:
            raise ValidationFailed(code="invalid_rating", details=errors)

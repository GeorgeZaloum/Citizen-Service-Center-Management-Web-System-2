from datetime import timedelta

from django.utils import timezone

from apps.requests.models import Request, RequestStatusChange
from apps.requests.repositories import RequestRepository
from apps.requests.tests.helpers import make_request


def completed_request(service, citizen, employee, *, hours=5, days_ago=1):
    """A request taken by `employee` and completed `hours` later, `days_ago` days ago."""
    request = make_request(service, citizen, status=Request.STATUS_IN_PROGRESS, assigned_to=employee)
    closed_at = timezone.now() - timedelta(days=days_ago)
    taken_at = closed_at - timedelta(hours=hours)
    RequestStatusChange.objects.filter(request=request).update(created_at=taken_at)
    RequestStatusChange.objects.create(
        request=request,
        from_status=Request.STATUS_IN_PROGRESS,
        to_status=Request.STATUS_COMPLETED,
        changed_by=employee,
    )
    RequestStatusChange.objects.filter(request=request, to_status=Request.STATUS_COMPLETED).update(created_at=closed_at)
    RequestRepository.save(request, status=Request.STATUS_COMPLETED, closed_at=closed_at)
    Request.objects.filter(id=request.id).update(submitted_at=taken_at - timedelta(hours=1))
    request.refresh_from_db()
    return request

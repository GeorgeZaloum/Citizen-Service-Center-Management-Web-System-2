from django.db import transaction
from django.utils import timezone

from apps.notifications.models import Notification
from apps.notifications.selectors import staff_to_alert
from apps.requests.repositories import RequestRepository
from apps.requests.selectors import overdue_requests_to_alert

from .default_templates import STATUS_NAMES
from .notification_service import NotificationService
from .template_service import TemplateService


class OverdueAlertService:
    """FR-NTF-04: a scheduled check alerts the responsible employee and the department's managers, once per request."""

    @staticmethod
    def run(now=None) -> int:
        now = now or timezone.now()
        alerted = 0
        for request in overdue_requests_to_alert(now):
            OverdueAlertService._alert(request, now)
            alerted += 1
        return alerted

    @staticmethod
    @transaction.atomic
    def _alert(request, now):
        RequestRepository.save(request, overdue_alerted_at=now)
        for person in staff_to_alert(request):
            subject, body = TemplateService.render(
                Notification.EVENT_REQUEST_OVERDUE,
                {
                    "recipient_name": person.full_name,
                    "reference_number": request.reference_number,
                    "service_name": request.service.name,
                    "status": STATUS_NAMES.get(request.status, request.status),
                    "due_date": timezone.localtime(request.due_at).strftime("%Y-%m-%d"),
                },
            )
            transaction.on_commit(
                lambda person=person, subject=subject, body=body: NotificationService.deliver(
                    person, request, Notification.EVENT_REQUEST_OVERDUE, subject, body
                ),
                robust=True,
            )

from django.db import transaction
from django.utils import timezone

from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.notifications.clients import MailDeliveryError, MailSender
from apps.notifications.models import STATUS_NAMES, Notification
from apps.notifications.repositories import NotificationRepository
from apps.notifications.selectors import related_request, unread_count
from shared.exceptions import ResourceNotFound

from .template_service import TemplateService


class NotificationService:
    """Email and in-system notifications (FR-NTF-01 – FR-NTF-03, UC-51, UC-52).

    An email goes out after the operation commits, and a failed delivery never cancels the
    operation: it is recorded on the notification and in the activity log.
    """

    # ------------------------------------------------------------------ UC-51
    @staticmethod
    def notify_citizen(event, request, *, reason=""):
        """The email of a change of the request, with its in-system copy."""
        transaction.on_commit(lambda: NotificationService._deliver_to_citizen(event, request, reason), robust=True)

    @staticmethod
    def _deliver_to_citizen(event, request, reason):
        citizen = request.citizen
        subject, body = TemplateService.render(
            event,
            {
                "citizen_name": citizen.full_name,
                "reference_number": request.reference_number,
                "service_name": request.service.name,
                "status": STATUS_NAMES.get(request.status, request.status),
                "reason": reason,
            },
        )
        NotificationService.deliver(citizen, request, event, subject, body)

    @staticmethod
    def deliver(user, request, event, subject, body):
        notification = NotificationRepository.create(user=user, request=request, event=event, title=subject, body=body)
        try:
            MailSender.send(to=user.email, subject=subject, body=body)
        except MailDeliveryError as error:
            NotificationRepository.save(notification, email_status=Notification.EMAIL_FAILED, email_error=str(error))
            AuditService.log(
                action=ActivityLog.ACTION_NOTIFICATION_EMAIL_FAILED,
                entity_type="notification",
                entity_id=notification.id,
                department_id=request.department_id if request else None,
                new_value={"event": event, "reason": str(error)},
            )
        else:
            NotificationRepository.save(notification, email_status=Notification.EMAIL_SENT)
        return notification

    @staticmethod
    def notify_people(people, event, context, *, request=None, email=True, name_key="recipient_name"):
        """One message per person with their own name filled in, sent after the caller's transaction
        commits: by email with its in-system copy, or in the system only."""
        messages = []
        for person in people:
            subject, body = TemplateService.render(event, {**context, name_key: person.full_name})
            messages.append((person, subject, body))

        def send():
            for person, subject, body in messages:
                if email:
                    NotificationService.deliver(person, request, event, subject, body)
                else:
                    NotificationRepository.create(user=person, request=request, event=event, title=subject, body=body)

        transaction.on_commit(send, robust=True)
        return len(messages)

    @staticmethod
    def notify_in_system(users, request, event, title, body):
        """No email: an in-system notice for staff, in the caller's transaction (UC-47)."""
        for user in users:
            NotificationRepository.create(user=user, request=request, event=event, title=title, body=body)

    # ------------------------------------------------------------------ UC-52
    @staticmethod
    def get_own_or_404(*, user, notification_id):
        notification = NotificationRepository.get_own(user, notification_id)
        if notification is None:
            raise ResourceNotFound("Notification not found.")
        return notification

    @staticmethod
    def open(*, user, notification_id):
        """Marks it as read and gives the related request if it is still within the user's scope."""
        notification = NotificationService.get_own_or_404(user=user, notification_id=notification_id)
        if notification.read_at is None:
            NotificationRepository.save(notification, read_at=timezone.now())
        return {
            "notification": notification,
            "request": related_request(user, notification),
            "unread_count": unread_count(user),
        }

    @staticmethod
    def mark_all_read(*, user):
        NotificationRepository.mark_all_read(user)
        return unread_count(user)

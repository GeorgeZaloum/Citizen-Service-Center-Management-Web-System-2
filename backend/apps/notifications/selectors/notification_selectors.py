from django.db.models import QuerySet

from apps.accounts.models import User
from apps.notifications.models import Notification
from apps.requests.selectors import citizen_requests, requests_visible_to
from shared.constants import ACCOUNT_ACTIVE, ROLE_CITIZEN, ROLE_DEPT_MANAGER, ROLE_SYSTEM_ADMIN
from shared.filters import ChoiceColumn, ColumnFilterSet, DateColumn, TextColumn

NOTIFICATION_COLUMNS = ColumnFilterSet(
    {
        "event": ChoiceColumn("event", Notification.EVENT_CHOICES),
        "title": TextColumn("title", "body"),
        "reference_number": TextColumn("request__reference_number"),
        "email_status": ChoiceColumn("email_status", Notification.EMAIL_STATUS_CHOICES),
        "created_at": DateColumn("created_at"),
        "read_at": DateColumn("read_at"),
    }
)


def notifications_of(user) -> QuerySet[Notification]:
    """A user sees only their own notifications, newest first (FR-NTF-03)."""
    return Notification.objects.filter(user=user).order_by("-created_at", "-id")


def filter_notifications(queryset, *, unread=None) -> QuerySet[Notification]:
    if unread:
        queryset = queryset.filter(read_at__isnull=True)
    return queryset


def unread_count(user) -> int:
    return Notification.objects.filter(user=user, read_at__isnull=True).count()


def related_request(user, notification):
    """The request of a notification, if it is still within the user's scope (UC-52 4a)."""
    if notification.request_id is None:
        return None
    visible = citizen_requests(user) if user.role == ROLE_CITIZEN else requests_visible_to(user)
    return visible.filter(id=notification.request_id).first()


def current_delay_policy():
    from apps.notifications.models import DelayAlertPolicy
    from apps.notifications.repositories import DelayAlertPolicyRepository

    return DelayAlertPolicyRepository.get() or DelayAlertPolicy.defaults()


def responsible_employee(request):
    if request.assigned_to_id and request.assigned_to.status == ACCOUNT_ACTIVE:
        return request.assigned_to
    return None


def department_managers(department_id) -> list[User]:
    return list(
        User.objects.filter(department_id=department_id, role=ROLE_DEPT_MANAGER, status=ACCOUNT_ACTIVE).order_by("id")
    )


def active_system_admins() -> list[User]:
    return list(User.objects.filter(role=ROLE_SYSTEM_ADMIN, status=ACCOUNT_ACTIVE).order_by("id"))


def staff_to_alert(request, *, with_admins=False) -> list[User]:
    """FR-NTF-04: the responsible employee, if any, the active managers of the request's department,
    and on escalation the System Administrators too."""
    people = department_managers(request.department_id)
    employee = responsible_employee(request)
    if employee is not None:
        people.insert(0, employee)
    if with_admins:
        people += [admin for admin in active_system_admins() if admin not in people]
    return people

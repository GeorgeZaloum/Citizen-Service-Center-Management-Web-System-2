from django.db.models import QuerySet

from apps.accounts.models import User
from apps.notifications.models import Notification
from apps.requests.selectors import citizen_requests, requests_visible_to
from shared.constants import ACCOUNT_ACTIVE, ROLE_CITIZEN, ROLE_DEPT_MANAGER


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


def staff_to_alert(request) -> list[User]:
    """FR-NTF-04: the responsible employee, if any, and the active managers of the request's department."""
    managers = User.objects.filter(department_id=request.department_id, role=ROLE_DEPT_MANAGER, status=ACCOUNT_ACTIVE)
    people = list(managers.order_by("id"))
    if request.assigned_to_id and request.assigned_to.status == ACCOUNT_ACTIVE:
        people.insert(0, request.assigned_to)
    return people

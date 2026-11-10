from django.urls import path

from .views import (
    NotificationListView,
    NotificationOpenView,
    NotificationReadAllView,
    NotificationUnreadCountView,
    TemplateDetailView,
    TemplateListView,
    TemplateRestoreView,
)

urlpatterns = [
    path("", NotificationListView.as_view(), name="notifications-list"),
    path("unread-count/", NotificationUnreadCountView.as_view(), name="notifications-unread-count"),
    path("read-all/", NotificationReadAllView.as_view(), name="notifications-read-all"),
    path("<int:notification_id>/open/", NotificationOpenView.as_view(), name="notifications-open"),
    path("templates/", TemplateListView.as_view(), name="notification-templates"),
    path("templates/<str:event>/", TemplateDetailView.as_view(), name="notification-template"),
    path("templates/<str:event>/restore/", TemplateRestoreView.as_view(), name="notification-template-restore"),
]

from django.urls import path

from .views import ActivityLogFiltersView, ActivityLogListView

urlpatterns = [
    path("", ActivityLogListView.as_view(), name="activity-logs"),
    path("filters/", ActivityLogFiltersView.as_view(), name="activity-logs-filters"),
]

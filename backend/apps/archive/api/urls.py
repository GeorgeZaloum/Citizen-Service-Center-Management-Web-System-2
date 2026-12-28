from django.urls import path

from .views import (
    ArchiveDetailView,
    ArchiveListView,
    MonthlyArchiveDetailView,
    MonthlyArchiveDownloadView,
    MonthlyArchiveListView,
    MonthlyArchiveRunView,
    MonthlyArchiveScheduleView,
    MonthlyArchiveVerifyView,
)

urlpatterns = [
    path("", ArchiveListView.as_view(), name="archive-list"),
    path("monthly/", MonthlyArchiveListView.as_view(), name="monthly-archive-list"),
    path("monthly/run/", MonthlyArchiveRunView.as_view(), name="monthly-archive-run"),
    path("monthly/schedule/", MonthlyArchiveScheduleView.as_view(), name="monthly-archive-schedule"),
    path("monthly/<int:archive_id>/", MonthlyArchiveDetailView.as_view(), name="monthly-archive-detail"),
    path("monthly/<int:archive_id>/verify/", MonthlyArchiveVerifyView.as_view(), name="monthly-archive-verify"),
    path("monthly/<int:archive_id>/download/", MonthlyArchiveDownloadView.as_view(), name="monthly-archive-download"),
    path("<int:entry_id>/", ArchiveDetailView.as_view(), name="archive-detail"),
]

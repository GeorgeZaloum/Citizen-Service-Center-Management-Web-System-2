from django.urls import path

from .views import ArchiveDetailView, ArchiveListView

urlpatterns = [
    path("", ArchiveListView.as_view(), name="archive-list"),
    path("<int:entry_id>/", ArchiveDetailView.as_view(), name="archive-detail"),
]

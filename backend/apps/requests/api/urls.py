from django.urls import path

from .views import (
    MyRequestAttachmentsView,
    MyRequestAttachmentView,
    MyRequestCancelView,
    MyRequestDetailView,
    MyRequestDocumentFileView,
    MyRequestListView,
    MyRequestProvideDocumentsView,
    MyRequestResultDocumentView,
    MyRequestSubmitView,
    MyRequestTimelineView,
    MyRequestTrackView,
    RequestAssignableEmployeesView,
    RequestAttachmentFileView,
    RequestCompleteView,
    RequestDetailView,
    RequestDocumentsView,
    RequestIdentityDocumentView,
    RequestListView,
    RequestNoteView,
    RequestReassignView,
    RequestRejectView,
    RequestResultDocumentView,
    RequestTakeView,
)

urlpatterns = [
    # The citizen's own requests (Sprint 3)
    path("my/", MyRequestListView.as_view(), name="my-requests"),
    path("my/track/", MyRequestTrackView.as_view(), name="my-requests-track"),
    path("my/<int:request_id>/timeline/", MyRequestTimelineView.as_view(), name="my-requests-timeline"),
    path("my/<int:request_id>/", MyRequestDetailView.as_view(), name="my-requests-detail"),
    path("my/<int:request_id>/attachments/", MyRequestAttachmentsView.as_view(), name="my-requests-attachments"),
    path(
        "my/<int:request_id>/attachments/<int:attachment_id>/",
        MyRequestAttachmentView.as_view(),
        name="my-requests-attachment",
    ),
    path("my/<int:request_id>/submit/", MyRequestSubmitView.as_view(), name="my-requests-submit"),
    path("my/<int:request_id>/cancel/", MyRequestCancelView.as_view(), name="my-requests-cancel"),
    path(
        "my/<int:request_id>/document-requests/<int:document_request_id>/files/",
        MyRequestDocumentFileView.as_view(),
        name="my-requests-document-file",
    ),
    path(
        "my/<int:request_id>/document-requests/<int:document_request_id>/provide/",
        MyRequestProvideDocumentsView.as_view(),
        name="my-requests-provide-documents",
    ),
    path(
        "my/<int:request_id>/result-document/",
        MyRequestResultDocumentView.as_view(),
        name="my-requests-result-document",
    ),
    # The department's requests (Sprint 2)
    path("", RequestListView.as_view(), name="requests-list"),
    path("<int:request_id>/", RequestDetailView.as_view(), name="requests-detail"),
    path(
        "<int:request_id>/attachments/<int:attachment_id>/",
        RequestAttachmentFileView.as_view(),
        name="requests-attachment-file",
    ),
    path(
        "<int:request_id>/identity-documents/<str:side>/",
        RequestIdentityDocumentView.as_view(),
        name="requests-identity-document",
    ),
    path("<int:request_id>/result-document/", RequestResultDocumentView.as_view(), name="requests-result-document"),
    path("<int:request_id>/take/", RequestTakeView.as_view(), name="requests-take"),
    path(
        "<int:request_id>/assignable-employees/",
        RequestAssignableEmployeesView.as_view(),
        name="requests-assignable-employees",
    ),
    path("<int:request_id>/reassign/", RequestReassignView.as_view(), name="requests-reassign"),
    path("<int:request_id>/request-documents/", RequestDocumentsView.as_view(), name="requests-request-documents"),
    path("<int:request_id>/reject/", RequestRejectView.as_view(), name="requests-reject"),
    path("<int:request_id>/complete/", RequestCompleteView.as_view(), name="requests-complete"),
    path("<int:request_id>/notes/", RequestNoteView.as_view(), name="requests-notes"),
]

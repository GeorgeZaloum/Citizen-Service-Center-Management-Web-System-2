from django.urls import path

from .views import (
    ComplaintCloseView,
    ComplaintDetailView,
    ComplaintListView,
    ComplaintOpenView,
    MyComplaintDetailView,
    MyComplaintListView,
    MyComplaintOptionsView,
    MyRatingView,
)

urlpatterns = [
    # The citizen (UC-55 – UC-57)
    path("ratings/my/<int:request_id>/", MyRatingView.as_view(), name="my-rating"),
    path("complaints/my/", MyComplaintListView.as_view(), name="my-complaints"),
    path("complaints/my/options/<int:request_id>/", MyComplaintOptionsView.as_view(), name="my-complaint-options"),
    path("complaints/my/<int:complaint_id>/", MyComplaintDetailView.as_view(), name="my-complaint"),
    # The managers (UC-58, UC-59)
    path("complaints/", ComplaintListView.as_view(), name="complaints-list"),
    path("complaints/<int:complaint_id>/", ComplaintDetailView.as_view(), name="complaints-detail"),
    path("complaints/<int:complaint_id>/open/", ComplaintOpenView.as_view(), name="complaints-open"),
    path("complaints/<int:complaint_id>/close/", ComplaintCloseView.as_view(), name="complaints-close"),
]

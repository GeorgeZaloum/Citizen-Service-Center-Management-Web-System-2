from django.urls import path

from .views import GovernorateDetailView, GovernorateImageView, GovernorateListView, RegionListView

urlpatterns = [
    path("", RegionListView.as_view(), name="regions-list"),
    path("governorates/", GovernorateListView.as_view(), name="regions-governorates"),
    path("governorates/<slug:slug>/", GovernorateDetailView.as_view(), name="regions-governorate"),
    path("governorates/<slug:slug>/image/", GovernorateImageView.as_view(), name="regions-governorate-image"),
]

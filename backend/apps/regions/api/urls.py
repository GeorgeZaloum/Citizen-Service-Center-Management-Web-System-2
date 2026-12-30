from django.urls import path

from .views import GovernorateDetailView, GovernorateImageView, GovernorateListView, RegionDetailView, RegionListView

urlpatterns = [
    path("", RegionListView.as_view(), name="regions-list"),
    path("governorates/", GovernorateListView.as_view(), name="regions-governorates"),
    path("governorates/<slug:slug>/", GovernorateDetailView.as_view(), name="regions-governorate"),
    path("governorates/<slug:slug>/image/", GovernorateImageView.as_view(), name="regions-governorate-image"),
    path("<slug:slug>/", RegionDetailView.as_view(), name="regions-region"),
]

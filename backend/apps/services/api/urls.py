from django.urls import path

from .views import (
    CatalogDepartmentListView,
    CatalogDetailView,
    CatalogListView,
    ServiceAttachmentDetailView,
    ServiceAttachmentListView,
    ServiceDetailView,
    ServiceFieldDetailView,
    ServiceFieldListView,
    ServiceFieldOrderView,
    ServiceListCreateView,
    ServicePreviewView,
    ServicePublishView,
    ServiceStatusView,
    StampTypeListView,
)

urlpatterns = [
    path("stamp-types/", StampTypeListView.as_view(), name="stamp-types"),
    path("catalog/", CatalogListView.as_view(), name="catalog-list"),
    path("catalog/departments/", CatalogDepartmentListView.as_view(), name="catalog-departments"),
    path("catalog/<int:service_id>/", CatalogDetailView.as_view(), name="catalog-detail"),
    path("", ServiceListCreateView.as_view(), name="services-list-create"),
    path("<int:service_id>/", ServiceDetailView.as_view(), name="services-detail"),
    path("<int:service_id>/fields/", ServiceFieldListView.as_view(), name="services-fields"),
    path("<int:service_id>/fields/order/", ServiceFieldOrderView.as_view(), name="services-fields-order"),
    path("<int:service_id>/fields/<int:field_id>/", ServiceFieldDetailView.as_view(), name="services-field-detail"),
    path("<int:service_id>/attachments/", ServiceAttachmentListView.as_view(), name="services-attachments"),
    path(
        "<int:service_id>/attachments/<int:attachment_id>/",
        ServiceAttachmentDetailView.as_view(),
        name="services-attachment-detail",
    ),
    path("<int:service_id>/preview/", ServicePreviewView.as_view(), name="services-preview"),
    path("<int:service_id>/publish/", ServicePublishView.as_view(), name="services-publish"),
    path("<int:service_id>/status/", ServiceStatusView.as_view(), name="services-status"),
]

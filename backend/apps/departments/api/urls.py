from django.urls import path

from .views import (
    DepartmentArchiveView,
    DepartmentClosureCompleteView,
    DepartmentClosurePreviewView,
    DepartmentClosureView,
    DepartmentDetailView,
    DepartmentListCreateView,
    DepartmentNoticeView,
    DepartmentStatusView,
    FeaturedDepartmentsView,
    MyDepartmentClosureView,
    RemoveManagerView,
)

urlpatterns = [
    path("", DepartmentListCreateView.as_view(), name="departments-list-create"),
    path("featured/", FeaturedDepartmentsView.as_view(), name="departments-featured"),
    path("mine/closure/", MyDepartmentClosureView.as_view(), name="departments-my-closure"),
    path("<int:department_id>/", DepartmentDetailView.as_view(), name="departments-detail"),
    path("<int:department_id>/status/", DepartmentStatusView.as_view(), name="departments-status"),
    path("<int:department_id>/archive/", DepartmentArchiveView.as_view(), name="departments-archive"),
    path("<int:department_id>/closure/", DepartmentClosureView.as_view(), name="departments-closure"),
    path(
        "<int:department_id>/closure/preview/",
        DepartmentClosurePreviewView.as_view(),
        name="departments-closure-preview",
    ),
    path(
        "<int:department_id>/closure/complete/",
        DepartmentClosureCompleteView.as_view(),
        name="departments-closure-complete",
    ),
    path("<int:department_id>/notice/", DepartmentNoticeView.as_view(), name="departments-notice"),
    path(
        "<int:department_id>/managers/<int:user_id>/remove/",
        RemoveManagerView.as_view(),
        name="departments-remove-manager",
    ),
]

from django.urls import path

from .views import (
    DashboardView,
    ReportExportView,
    ReportFilterOptionsView,
    ReportRunView,
    RevenueView,
    StalledRequestsView,
)

urlpatterns = [
    path("filters/", ReportFilterOptionsView.as_view(), name="reports-filters"),
    path("dashboard/", DashboardView.as_view(), name="reports-dashboard"),
    path("stalled/", StalledRequestsView.as_view(), name="reports-stalled"),
    path("revenue/", RevenueView.as_view(), name="reports-revenue"),
    path("run/", ReportRunView.as_view(), name="reports-run"),
    path("export/", ReportExportView.as_view(), name="reports-export"),
]

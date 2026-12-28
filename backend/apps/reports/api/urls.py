from django.urls import path

from .views import (
    DashboardView,
    OversightStaffView,
    OversightSummaryView,
    OversightWorkView,
    ReportExportView,
    ReportFilterOptionsView,
    ReportRunView,
    RevenueView,
    StalledRequestsView,
    TrendsView,
)

urlpatterns = [
    path("filters/", ReportFilterOptionsView.as_view(), name="reports-filters"),
    path("dashboard/", DashboardView.as_view(), name="reports-dashboard"),
    path("stalled/", StalledRequestsView.as_view(), name="reports-stalled"),
    path("trends/", TrendsView.as_view(), name="reports-trends"),
    path("revenue/", RevenueView.as_view(), name="reports-revenue"),
    path("run/", ReportRunView.as_view(), name="reports-run"),
    path("export/", ReportExportView.as_view(), name="reports-export"),
    path("oversight/summary/", OversightSummaryView.as_view(), name="oversight-summary"),
    path("oversight/work/", OversightWorkView.as_view(), name="oversight-work"),
    path("oversight/staff/", OversightStaffView.as_view(), name="oversight-staff"),
]

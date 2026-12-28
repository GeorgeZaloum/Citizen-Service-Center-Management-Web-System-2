from django.urls import path

from .views import (
    CalendarEntryDetailView,
    CalendarEntryListView,
    CalendarMonthView,
    CenterSettingsView,
    ExpectedDateView,
    IntegrationSettingsView,
)

urlpatterns = [
    path("", CenterSettingsView.as_view(), name="center-settings"),
    path("integrations/", IntegrationSettingsView.as_view(), name="center-settings-integrations"),
    path("calendar/", CalendarMonthView.as_view(), name="calendar-month"),
    path("calendar/expected-date/", ExpectedDateView.as_view(), name="calendar-expected-date"),
    path("calendar/entries/", CalendarEntryListView.as_view(), name="calendar-entries"),
    path("calendar/entries/<int:entry_id>/", CalendarEntryDetailView.as_view(), name="calendar-entry"),
]

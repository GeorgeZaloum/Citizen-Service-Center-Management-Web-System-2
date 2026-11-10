from django.urls import path

from .views import CenterSettingsView, IntegrationSettingsView

urlpatterns = [
    path("", CenterSettingsView.as_view(), name="center-settings"),
    path("integrations/", IntegrationSettingsView.as_view(), name="center-settings-integrations"),
]

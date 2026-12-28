from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/auth/", include("apps.accounts.api.urls")),
    path("api/v1/departments/", include("apps.departments.api.urls")),
    path("api/v1/center-settings/", include("apps.center_settings.api.urls")),
    path("api/v1/services/", include("apps.services.api.urls")),
    path("api/v1/requests/", include("apps.requests.api.urls")),
    path("api/v1/payments/", include("apps.payments.api.urls")),
    path("api/v1/archive/", include("apps.archive.api.urls")),
    path("api/v1/notifications/", include("apps.notifications.api.urls")),
    path("api/v1/feedback/", include("apps.feedback.api.urls")),
    path("api/v1/reports/", include("apps.reports.api.urls")),
    path("api/v1/regions/", include("apps.regions.api.urls")),
    path("api/v1/activity-logs/", include("apps.audit.api.urls")),
    path("api/v1/translation/", include("apps.translation.api.urls")),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="swagger-ui"),
]

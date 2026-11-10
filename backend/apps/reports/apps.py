from django.apps import AppConfig


class ReportsConfig(AppConfig):
    """Indicators and reports (FR-KPI-01 – 07, FR-RPT-01, 02): read-only queries, no tables of their own."""

    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.reports"

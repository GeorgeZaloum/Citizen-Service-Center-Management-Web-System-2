from django.contrib import admin

from .models import ArchivedRequest


@admin.register(ArchivedRequest)
class ArchivedRequestAdmin(admin.ModelAdmin):
    """Read-only view for inspection during development; the archive is written once and never changed."""

    list_display = ("reference_number", "service_name", "department", "final_status", "closed_at")
    list_filter = ("final_status", "department")
    search_fields = ("reference_number", "citizen_name")

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

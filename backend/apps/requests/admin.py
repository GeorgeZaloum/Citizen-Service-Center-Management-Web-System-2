from django.contrib import admin

from .models import Request


@admin.register(Request)
class RequestAdmin(admin.ModelAdmin):
    """Read-only view for inspection during development; changes go through the API."""

    list_display = ("id", "reference_number", "service", "department", "status", "assigned_to", "submitted_at")
    list_filter = ("status", "department")
    search_fields = ("reference_number",)

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

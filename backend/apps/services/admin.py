from django.contrib import admin

from .models import Service, ServiceVersion, StampType


class _ReadOnlyAdmin(admin.ModelAdmin):
    """Read-only view for inspection during development; changes go through the API."""

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(Service)
class ServiceAdmin(_ReadOnlyAdmin):
    list_display = ("id", "name", "department", "status", "current_version", "fee", "stamp_value")
    list_filter = ("status", "department")
    search_fields = ("name",)


@admin.register(ServiceVersion)
class ServiceVersionAdmin(_ReadOnlyAdmin):
    list_display = ("id", "service", "number", "created_by", "created_at")


@admin.register(StampType)
class StampTypeAdmin(_ReadOnlyAdmin):
    list_display = ("id", "code", "name", "price", "order")

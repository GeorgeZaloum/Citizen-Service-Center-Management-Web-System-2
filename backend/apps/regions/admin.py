from django.contrib import admin

from .models import Governorate, Region


class _ReadOnlyAdmin(admin.ModelAdmin):
    """Read-only view for inspection during development; changes go through the API."""

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(Region)
class RegionAdmin(_ReadOnlyAdmin):
    list_display = ("order", "name", "slug")


@admin.register(Governorate)
class GovernorateAdmin(_ReadOnlyAdmin):
    list_display = ("name", "region", "wing", "feather_order", "image_license", "updated_at")
    list_filter = ("region", "wing")

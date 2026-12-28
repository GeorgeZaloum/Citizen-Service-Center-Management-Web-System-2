from rest_framework import permissions

from shared.permissions import IsSystemAdmin


class CenterSettingsPermission(permissions.BasePermission):
    """Everyone reads the center information (visitors included); only the System
    Administrator changes it."""

    def has_permission(self, request, view):
        if request.method in permissions.SAFE_METHODS:
            return True
        return IsSystemAdmin().has_permission(request, view)


class CanManageIntegrations(IsSystemAdmin):
    """Gateway keys and the mail server are read and changed by the System Administrator only (FR-SET-03)."""


class CalendarPermission(permissions.BasePermission):
    """Everyone reads the working calendar (a citizen plans a visit by it); only the System
    Administrator changes it."""

    def has_permission(self, request, view):
        if request.method in permissions.SAFE_METHODS:
            return True
        return IsSystemAdmin().has_permission(request, view)

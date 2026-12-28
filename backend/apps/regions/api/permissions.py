from rest_framework.permissions import SAFE_METHODS

from shared.permissions import IsSystemAdmin


class CanEditGovernorates(IsSystemAdmin):
    """Everyone reads the governorates (the landing page); only the System Administrator edits them."""

    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return True
        return super().has_permission(request, view)

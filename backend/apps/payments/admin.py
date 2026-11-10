from django.contrib import admin

from .models import Payment


@admin.register(Payment)
class PaymentAdmin(admin.ModelAdmin):
    """Read-only view for inspection during development; payments change only through the gateway."""

    list_display = ("id", "request", "department", "amount", "status", "gateway", "created_at", "paid_at")
    list_filter = ("status", "department")
    search_fields = ("receipt_number", "request__reference_number")

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

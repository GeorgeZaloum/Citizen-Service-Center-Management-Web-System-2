from django.contrib import admin

from .models import Complaint, Rating


@admin.register(Rating)
class RatingAdmin(admin.ModelAdmin):
    list_display = ("request", "service_score", "employee_score", "created_at")

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(Complaint)
class ComplaintAdmin(admin.ModelAdmin):
    list_display = ("number", "request", "subject_type", "routed_to", "status", "created_at")
    list_filter = ("status", "subject_type", "routed_to")

    def has_delete_permission(self, request, obj=None):
        return False

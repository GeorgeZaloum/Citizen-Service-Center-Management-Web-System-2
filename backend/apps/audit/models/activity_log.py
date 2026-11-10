from django.core.serializers.json import DjangoJSONEncoder
from django.db import models

from shared.exceptions import PermissionDeniedDomain


class ImmutableLogError(PermissionDeniedDomain):
    default_code = "audit_log_immutable"
    default_detail = "Activity log entries cannot be modified or deleted."


class ActivityLogQuerySet(models.QuerySet):
    """Bulk changes are refused like single ones (FR-LOG-05)."""

    def update(self, **kwargs):
        raise ImmutableLogError()

    def delete(self):
        raise ImmutableLogError()

    def bulk_update(self, objs, fields, batch_size=None):
        raise ImmutableLogError()


class ActivityLog(models.Model):
    """Append-only record of operations (ERD `activity_logs`).

    Nobody can change or delete an entry, the System Administrator included: the model
    and the queryset refuse it, and a PostgreSQL trigger refuses it even from raw SQL.
    `department_id` is a plain number (not a foreign key) so the history of a deleted
    department stays, and the work of a transferred account stays with its old department.
    """

    ACTION_CITIZEN_REGISTERED = "CITIZEN_REGISTERED"
    ACTION_LOGIN_SUCCEEDED = "LOGIN_SUCCEEDED"
    ACTION_ACCOUNT_LOCKED = "ACCOUNT_LOCKED"
    ACTION_LOGGED_OUT = "LOGGED_OUT"
    ACTION_PASSWORD_CHANGED = "PASSWORD_CHANGED"
    ACTION_PROFILE_UPDATED = "PROFILE_UPDATED"
    ACTION_PASSWORD_RESET = "PASSWORD_RESET"
    ACTION_STAFF_ACCOUNT_CREATED = "STAFF_ACCOUNT_CREATED"
    ACTION_STAFF_ACCOUNT_UPDATED = "STAFF_ACCOUNT_UPDATED"
    ACTION_ACCOUNT_DEACTIVATED = "ACCOUNT_DEACTIVATED"
    ACTION_ACCOUNT_ACTIVATED = "ACCOUNT_ACTIVATED"
    ACTION_ACCOUNT_TRANSFERRED = "ACCOUNT_TRANSFERRED"
    ACTION_DEPARTMENT_CREATED = "DEPARTMENT_CREATED"
    ACTION_DEPARTMENT_UPDATED = "DEPARTMENT_UPDATED"
    ACTION_DEPARTMENT_SUSPENDED = "DEPARTMENT_SUSPENDED"
    ACTION_DEPARTMENT_ACTIVATED = "DEPARTMENT_ACTIVATED"
    ACTION_DEPARTMENT_ARCHIVED = "DEPARTMENT_ARCHIVED"
    ACTION_DEPARTMENT_DELETED = "DEPARTMENT_DELETED"
    ACTION_MANAGER_REMOVED = "MANAGER_REMOVED"
    ACTION_CENTER_SETTINGS_UPDATED = "CENTER_SETTINGS_UPDATED"
    ACTION_SERVICE_CREATED = "SERVICE_CREATED"
    ACTION_SERVICE_UPDATED = "SERVICE_UPDATED"
    ACTION_SERVICE_FIELD_ADDED = "SERVICE_FIELD_ADDED"
    ACTION_SERVICE_FIELD_UPDATED = "SERVICE_FIELD_UPDATED"
    ACTION_SERVICE_FIELD_DELETED = "SERVICE_FIELD_DELETED"
    ACTION_SERVICE_ATTACHMENT_ADDED = "SERVICE_ATTACHMENT_ADDED"
    ACTION_SERVICE_ATTACHMENT_UPDATED = "SERVICE_ATTACHMENT_UPDATED"
    ACTION_SERVICE_ATTACHMENT_DELETED = "SERVICE_ATTACHMENT_DELETED"
    ACTION_SERVICE_PUBLISHED = "SERVICE_PUBLISHED"
    ACTION_SERVICE_SUSPENDED = "SERVICE_SUSPENDED"
    ACTION_SERVICE_ACTIVATED = "SERVICE_ACTIVATED"
    ACTION_REQUEST_CREATED = "REQUEST_CREATED"
    ACTION_REQUEST_FILE_VIEWED = "REQUEST_FILE_VIEWED"
    ACTION_REQUEST_DOCUMENTS_REQUESTED = "REQUEST_DOCUMENTS_REQUESTED"
    ACTION_REQUEST_REJECTED = "REQUEST_REJECTED"
    ACTION_REQUEST_COMPLETED = "REQUEST_COMPLETED"
    ACTION_REQUEST_NOTE_ADDED = "REQUEST_NOTE_ADDED"
    ACTION_REQUEST_DECISION_REFUSED = "REQUEST_DECISION_REFUSED"
    ACTION_PHOTO_UPDATED = "PHOTO_UPDATED"
    ACTION_PHOTO_REMOVED = "PHOTO_REMOVED"
    ACTION_IDENTITY_DOCUMENT_REPLACED = "IDENTITY_DOCUMENT_REPLACED"
    ACTION_STAMP_TYPES_SEEDED = "STAMP_TYPES_SEEDED"
    ACTION_REQUEST_DRAFT_CREATED = "REQUEST_DRAFT_CREATED"
    ACTION_REQUEST_DRAFT_DELETED = "REQUEST_DRAFT_DELETED"
    ACTION_REQUEST_CANCELLED = "REQUEST_CANCELLED"
    ACTION_REQUEST_DOCUMENTS_PROVIDED = "REQUEST_DOCUMENTS_PROVIDED"
    ACTION_REQUEST_ARCHIVED = "REQUEST_ARCHIVED"
    ACTION_PAYMENT_STARTED = "PAYMENT_STARTED"
    ACTION_PAYMENT_SUCCEEDED = "PAYMENT_SUCCEEDED"
    ACTION_PAYMENT_FAILED = "PAYMENT_FAILED"
    ACTION_PAYMENT_REFUNDED = "PAYMENT_REFUNDED"
    ACTION_PAYMENT_WEBHOOK_REJECTED = "PAYMENT_WEBHOOK_REJECTED"
    ACTION_INTEGRATION_SETTINGS_UPDATED = "INTEGRATION_SETTINGS_UPDATED"
    ACTION_REQUEST_TAKEN = "REQUEST_TAKEN"
    ACTION_REQUEST_TAKE_REFUSED = "REQUEST_TAKE_REFUSED"
    ACTION_REQUEST_REASSIGNED = "REQUEST_REASSIGNED"
    ACTION_REQUEST_RELEASED = "REQUEST_RELEASED"
    ACTION_NOTIFICATION_EMAIL_FAILED = "NOTIFICATION_EMAIL_FAILED"
    ACTION_NOTIFICATION_TEMPLATE_UPDATED = "NOTIFICATION_TEMPLATE_UPDATED"
    ACTION_RATING_SUBMITTED = "RATING_SUBMITTED"
    ACTION_COMPLAINT_SUBMITTED = "COMPLAINT_SUBMITTED"
    ACTION_COMPLAINT_REVIEW_STARTED = "COMPLAINT_REVIEW_STARTED"
    ACTION_COMPLAINT_CLOSED = "COMPLAINT_CLOSED"
    ACTION_REPORT_EXPORTED = "REPORT_EXPORTED"
    ACTION_REPORT_EXPORT_FAILED = "REPORT_EXPORT_FAILED"
    ACTION_UNAUTHORIZED_ACCESS = "UNAUTHORIZED_ACCESS_ATTEMPT"

    user = models.ForeignKey(
        "accounts.User", on_delete=models.PROTECT, null=True, blank=True, related_name="activity_logs"
    )
    action = models.CharField(max_length=100)
    entity_type = models.CharField(max_length=50)
    entity_id = models.BigIntegerField(null=True, blank=True)
    old_value = models.JSONField(null=True, blank=True, encoder=DjangoJSONEncoder)
    new_value = models.JSONField(null=True, blank=True, encoder=DjangoJSONEncoder)
    department_id = models.BigIntegerField(null=True, blank=True, db_index=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    objects = ActivityLogQuerySet.as_manager()

    class Meta:
        db_table = "activity_logs"
        ordering = ["-created_at", "-id"]

    def __str__(self):
        return f"ActivityLog<{self.action}:{self.entity_type}:{self.entity_id}>"

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise ImmutableLogError()
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ImmutableLogError()

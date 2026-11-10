from django.db import transaction

from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.services.models import ServiceField
from apps.services.repositories import RequiredAttachmentRepository, ServiceFieldRepository
from shared.exceptions import ResourceNotFound, ValidationFailed

from .service_version_service import ServiceVersionService

FIELD_ATTRS = ["label", "field_type", "is_required", "help_text", "options"]
ATTACHMENT_ATTRS = ["name", "description", "allowed_types", "max_size_mb", "is_required"]


class ServiceDefinitionService:
    """The form fields (UC-21) and required attachments (UC-22) of a service.

    Every change to a published service saves a new version (UC-24).
    """

    # ------------------------------------------------------------------ UC-21 fields
    @staticmethod
    @transaction.atomic
    def add_field(*, actor, service, attrs, ip=None):
        ServiceDefinitionService._check_field(service, attrs)
        field = ServiceFieldRepository.create(service, **ServiceDefinitionService._field_values(attrs))
        ServiceDefinitionService._changed(actor, service, ActivityLog.ACTION_SERVICE_FIELD_ADDED, field.id, attrs, ip)
        return field

    @staticmethod
    @transaction.atomic
    def update_field(*, actor, service, field_id, attrs, ip=None):
        field = ServiceDefinitionService._field_or_404(service, field_id)
        merged = {**{name: getattr(field, name) for name in FIELD_ATTRS}, **attrs}
        ServiceDefinitionService._check_field(service, merged, exclude_id=field.id)
        ServiceFieldRepository.save(field, **ServiceDefinitionService._field_values(merged))
        ServiceDefinitionService._changed(actor, service, ActivityLog.ACTION_SERVICE_FIELD_UPDATED, field.id, attrs, ip)
        return field

    @staticmethod
    @transaction.atomic
    def delete_field(*, actor, service, field_id, ip=None):
        field = ServiceDefinitionService._field_or_404(service, field_id)
        ServiceFieldRepository.delete(field)
        ServiceDefinitionService._changed(
            actor, service, ActivityLog.ACTION_SERVICE_FIELD_DELETED, field_id, {"label": field.label}, ip
        )

    @staticmethod
    @transaction.atomic
    def reorder_fields(*, actor, service, field_ids, ip=None):
        current = set(service.fields.values_list("id", flat=True))
        if set(field_ids) != current or len(field_ids) != len(current):
            raise ValidationFailed(details={"field_ids": ["Send every field of the service exactly once."]})
        ServiceFieldRepository.set_order(service.id, field_ids)
        ServiceDefinitionService._changed(
            actor, service, ActivityLog.ACTION_SERVICE_FIELD_UPDATED, None, {"order": field_ids}, ip
        )

    @staticmethod
    def _check_field(service, attrs, exclude_id=None):
        """UC-21 4a: unique label, and a drop-down list with at least two distinct options."""
        errors = {}
        if ServiceFieldRepository.label_taken(service.id, attrs["label"], exclude_id=exclude_id):
            errors["label"] = ["Another field of this service has the same label."]
        if attrs["field_type"] == ServiceField.TYPE_LIST:
            options = {option.strip().lower() for option in attrs.get("options") or [] if option.strip()}
            if len(options) < 2:
                errors["options"] = ["A drop-down list needs at least two distinct options."]
        if errors:
            raise ValidationFailed(details=errors)

    @staticmethod
    def _field_values(attrs):
        values = {name: attrs[name] for name in FIELD_ATTRS if name in attrs}
        values["label"] = values["label"].strip()
        is_list = values["field_type"] == ServiceField.TYPE_LIST
        values["options"] = (
            [option.strip() for option in values.get("options") or [] if option.strip()] if is_list else []
        )
        return values

    @staticmethod
    def _field_or_404(service, field_id):
        field = ServiceFieldRepository.get(service.id, field_id)
        if field is None:
            raise ResourceNotFound("Field not found.")
        return field

    # ------------------------------------------------------------------ UC-22 attachments
    @staticmethod
    @transaction.atomic
    def add_attachment(*, actor, service, attrs, ip=None):
        ServiceDefinitionService._check_attachment(service, attrs)
        attachment = RequiredAttachmentRepository.create(service, **ServiceDefinitionService._attachment_values(attrs))
        ServiceDefinitionService._changed(
            actor, service, ActivityLog.ACTION_SERVICE_ATTACHMENT_ADDED, attachment.id, attrs, ip
        )
        return attachment

    @staticmethod
    @transaction.atomic
    def update_attachment(*, actor, service, attachment_id, attrs, ip=None):
        attachment = ServiceDefinitionService._attachment_or_404(service, attachment_id)
        merged = {**{name: getattr(attachment, name) for name in ATTACHMENT_ATTRS}, **attrs}
        ServiceDefinitionService._check_attachment(service, merged, exclude_id=attachment.id)
        RequiredAttachmentRepository.save(attachment, **ServiceDefinitionService._attachment_values(merged))
        ServiceDefinitionService._changed(
            actor, service, ActivityLog.ACTION_SERVICE_ATTACHMENT_UPDATED, attachment.id, attrs, ip
        )
        return attachment

    @staticmethod
    @transaction.atomic
    def delete_attachment(*, actor, service, attachment_id, ip=None):
        attachment = ServiceDefinitionService._attachment_or_404(service, attachment_id)
        RequiredAttachmentRepository.delete(attachment)
        ServiceDefinitionService._changed(
            actor, service, ActivityLog.ACTION_SERVICE_ATTACHMENT_DELETED, attachment_id, {"name": attachment.name}, ip
        )

    @staticmethod
    def _check_attachment(service, attrs, exclude_id=None):
        if RequiredAttachmentRepository.name_taken(service.id, attrs["name"], exclude_id=exclude_id):
            raise ValidationFailed(details={"name": ["Another attachment of this service has the same name."]})

    @staticmethod
    def _attachment_values(attrs):
        values = {name: attrs[name] for name in ATTACHMENT_ATTRS if name in attrs}
        values["name"] = values["name"].strip()
        values["allowed_types"] = sorted(set(values["allowed_types"]))
        return values

    @staticmethod
    def _attachment_or_404(service, attachment_id):
        attachment = RequiredAttachmentRepository.get(service.id, attachment_id)
        if attachment is None:
            raise ResourceNotFound("Attachment not found.")
        return attachment

    # ------------------------------------------------------------------ shared
    @staticmethod
    def _changed(actor, service, action, entity_id, attrs, ip):
        version = ServiceVersionService.after_change(service=service, actor=actor)
        AuditService.log(
            action=action,
            entity_type="service",
            entity_id=service.id,
            actor=actor,
            department_id=service.department_id,
            new_value={"item_id": entity_id, **attrs, "version": version.number if version else None},
            ip=ip,
        )

import re

from django.db import transaction

from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.notifications.models import ALLOWED_PLACEHOLDERS, DEFAULTS, SAMPLE_CONTEXT
from apps.notifications.repositories import NotificationTemplateRepository
from shared.exceptions import ResourceNotFound, ValidationFailed

SUBJECT_MAX = 200
BODY_MAX = 5000
PLACEHOLDER = re.compile(r"\{(\w*)\}")


class TemplateService:
    """The texts of the email messages (FR-SET-02, UC-54). Emails already sent do not change."""

    @staticmethod
    def texts_of(event: str, rows=None) -> dict:
        row = rows.get(event) if rows is not None else NotificationTemplateRepository.get(event)
        subject, body = (row.subject, row.body) if row else DEFAULTS[event]
        return {
            "event": event,
            "subject": subject,
            "body": body,
            "allowed_placeholders": ALLOWED_PLACEHOLDERS[event],
            "is_default": row is None,
            "updated_at": row.updated_at if row else None,
            "preview": {"subject": fill(subject, SAMPLE_CONTEXT), "body": fill(body, SAMPLE_CONTEXT)},
            "sample_values": {name: str(SAMPLE_CONTEXT[name]) for name in ALLOWED_PLACEHOLDERS[event]},
        }

    @staticmethod
    def list_all() -> list[dict]:
        rows = NotificationTemplateRepository.all_by_event()
        return [TemplateService.texts_of(event, rows) for event in DEFAULTS]

    @staticmethod
    def get(event: str) -> dict:
        TemplateService._ensure_known(event)
        return TemplateService.texts_of(event)

    @staticmethod
    def render(event: str, context: dict) -> tuple[str, str]:
        texts = TemplateService.texts_of(event)
        return fill(texts["subject"], context), fill(texts["body"], context)

    @staticmethod
    @transaction.atomic
    def update(*, actor, event, subject, body, ip=None) -> dict:
        TemplateService._ensure_known(event)
        subject, body = subject.strip(), body.strip()
        TemplateService._validate(event, subject, body)
        before = TemplateService.texts_of(event)
        NotificationTemplateRepository.update_or_create(event, subject=subject, body=body, updated_by=actor)
        TemplateService._log(actor, event, before, {"subject": subject, "body": body}, ip)
        return TemplateService.texts_of(event)

    @staticmethod
    @transaction.atomic
    def restore_default(*, actor, event, ip=None) -> dict:
        """UC-54 3a."""
        TemplateService._ensure_known(event)
        before = TemplateService.texts_of(event)
        NotificationTemplateRepository.delete(event)
        subject, body = DEFAULTS[event]
        TemplateService._log(actor, event, before, {"subject": subject, "body": body, "restored_default": True}, ip)
        return TemplateService.texts_of(event)

    @staticmethod
    def _validate(event, subject, body):
        """UC-54 4a. A subject is one line, so it cannot add headers to the message."""
        errors = {}
        if not subject or len(subject) > SUBJECT_MAX or "\n" in subject or "\r" in subject:
            errors["subject"] = [f"The subject must be one line of 1 to {SUBJECT_MAX} characters."]
        if not body or len(body) > BODY_MAX:
            errors["body"] = [f"The body must contain 1 to {BODY_MAX} characters."]
        allowed = set(ALLOWED_PLACEHOLDERS[event])
        for field, text in (("subject", subject), ("body", body)):
            unknown = sorted(set(PLACEHOLDER.findall(text)) - allowed)
            if unknown:
                errors.setdefault(field, []).append(f"Placeholders not allowed for this event: {', '.join(unknown)}.")
        if errors:
            raise ValidationFailed(code="invalid_notification_template", details=errors)

    @staticmethod
    def _ensure_known(event):
        if event not in DEFAULTS:
            raise ResourceNotFound("Notification template not found.")

    @staticmethod
    def _log(actor, event, before, new_value, ip):
        AuditService.log(
            action=ActivityLog.ACTION_NOTIFICATION_TEMPLATE_UPDATED,
            entity_type="notification_template",
            actor=actor,
            old_value={"event": event, "subject": before["subject"], "body": before["body"]},
            new_value={"event": event, **new_value},
            ip=ip,
        )


def fill(text: str, context: dict) -> str:
    """Only exact placeholders are replaced: values are never read as templates."""
    return PLACEHOLDER.sub(lambda match: str(context.get(match.group(1), match.group(0))), text)

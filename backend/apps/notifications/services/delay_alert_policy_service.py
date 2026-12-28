from django.db import transaction

from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.notifications.repositories import DelayAlertPolicyRepository
from apps.notifications.selectors import current_delay_policy
from shared.utils import changed_values, snapshot

POLICY_FIELDS = ["due_soon_hours", "escalate_after_hours", "repeat_every_hours"]


class DelayAlertPolicyService:
    """The System Administrator tunes the delay ladder (DelayAlertService)."""

    @staticmethod
    @transaction.atomic
    def update(*, actor, attrs, ip=None):
        policy = current_delay_policy()
        before = snapshot(policy, POLICY_FIELDS)
        for field in POLICY_FIELDS:
            setattr(policy, field, attrs[field])
        policy.updated_by = actor
        old_value, new_value = changed_values(before, snapshot(policy, POLICY_FIELDS))
        DelayAlertPolicyRepository.save(policy)
        if new_value:
            AuditService.log(
                action=ActivityLog.ACTION_DELAY_POLICY_UPDATED,
                entity_type="delay_alert_policy",
                entity_id=policy.pk,
                actor=actor,
                old_value=old_value,
                new_value=new_value,
                ip=ip,
            )
        return policy

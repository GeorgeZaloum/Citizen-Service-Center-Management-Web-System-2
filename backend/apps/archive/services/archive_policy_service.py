from django.db import transaction

from apps.archive.models import ArchivePolicy
from apps.archive.repositories import ArchivePolicyRepository
from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from shared.exceptions import ValidationFailed
from shared.utils import changed_values, snapshot

POLICY_FIELDS = ["enabled", "quiet_start", "quiet_end", "idle_minutes", "max_recent_actions"]


class ArchivePolicyService:
    """The System Administrator sets when the monthly archive may run."""

    @staticmethod
    def current() -> ArchivePolicy:
        return ArchivePolicyRepository.get() or ArchivePolicy.defaults()

    @staticmethod
    @transaction.atomic
    def update(*, actor, attrs, ip=None):
        if attrs["quiet_end"] <= attrs["quiet_start"]:
            raise ValidationFailed(details={"quiet_end": ["The quiet window must end after it starts."]})
        policy = ArchivePolicyService.current()
        before = snapshot(policy, POLICY_FIELDS)
        for field in POLICY_FIELDS:
            setattr(policy, field, attrs[field])
        policy.updated_by = actor
        ArchivePolicyRepository.save(policy)
        old_value, new_value = changed_values(before, snapshot(policy, POLICY_FIELDS))
        if new_value:
            AuditService.log(
                action=ActivityLog.ACTION_ARCHIVE_POLICY_UPDATED,
                entity_type="archive_policy",
                entity_id=policy.pk,
                actor=actor,
                old_value=old_value,
                new_value=new_value,
                ip=ip,
            )
        return policy

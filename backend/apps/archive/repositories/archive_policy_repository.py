from apps.archive.models import ArchivePolicy
from apps.archive.models.archive_policy import SINGLETON_ID


class ArchivePolicyRepository:
    @staticmethod
    def get():
        return ArchivePolicy.objects.filter(id=SINGLETON_ID).first()

    @staticmethod
    def save(policy: ArchivePolicy) -> ArchivePolicy:
        policy.save()
        return policy

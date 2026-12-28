from apps.notifications.models import DelayAlertPolicy
from apps.notifications.models.delay_alert_policy import SINGLETON_ID


class DelayAlertPolicyRepository:
    @staticmethod
    def get():
        return DelayAlertPolicy.objects.filter(id=SINGLETON_ID).first()

    @staticmethod
    def save(policy: DelayAlertPolicy) -> DelayAlertPolicy:
        policy.save()
        return policy

from apps.center_settings.models import SINGLETON_ID, IntegrationSettings


class IntegrationSettingsRepository:
    @staticmethod
    def get():
        """The single row, or None before the System Administrator first saves it."""
        return IntegrationSettings.objects.filter(id=SINGLETON_ID).first()

    @staticmethod
    def save(row: IntegrationSettings) -> IntegrationSettings:
        row.save()
        return row

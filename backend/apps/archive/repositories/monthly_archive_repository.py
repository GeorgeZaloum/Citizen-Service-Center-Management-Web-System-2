from apps.archive.models import MonthlyArchive


class MonthlyArchiveRepository:
    @staticmethod
    def get_or_create_running(period, **fields):
        archive, created = MonthlyArchive.objects.get_or_create(period=period, defaults=fields)
        return archive, created

    @staticmethod
    def lock(period):
        return MonthlyArchive.objects.select_for_update().filter(period=period).first()

    @staticmethod
    def save(archive: MonthlyArchive, **changes) -> MonthlyArchive:
        for field, value in changes.items():
            setattr(archive, field, value)
        archive.save()
        return archive

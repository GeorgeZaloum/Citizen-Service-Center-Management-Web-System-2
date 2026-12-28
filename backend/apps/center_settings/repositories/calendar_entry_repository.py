from apps.center_settings.models import CalendarEntry


class CalendarEntryRepository:
    @staticmethod
    def create(**fields) -> CalendarEntry:
        return CalendarEntry.objects.create(**fields)

    @staticmethod
    def get_by_id(entry_id: int):
        return CalendarEntry.objects.filter(id=entry_id).first()

    @staticmethod
    def save(entry: CalendarEntry, **changes) -> CalendarEntry:
        for field, value in changes.items():
            setattr(entry, field, value)
        entry.save()
        return entry

    @staticmethod
    def delete(entry: CalendarEntry) -> None:
        entry.delete()

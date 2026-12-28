from apps.requests.models import InternalNote


class InternalNoteRepository:
    @staticmethod
    def create(**kwargs) -> InternalNote:
        return InternalNote.objects.create(**kwargs)

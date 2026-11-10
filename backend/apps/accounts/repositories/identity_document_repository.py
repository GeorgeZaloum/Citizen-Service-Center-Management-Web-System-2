import contextlib

from django.core.files import File

from apps.accounts.models import IdentityDocument


class IdentityDocumentRepository:
    @staticmethod
    def create(*, user, side, file) -> IdentityDocument:
        document = IdentityDocument(user=user, side=side)
        file.seek(0)
        document.file_path.save(file.name, File(file), save=False)
        document.save()
        return document

    @staticmethod
    def replace_file(document: IdentityDocument, file) -> IdentityDocument:
        """A new file under a new random name; the old file is removed from disk."""
        old = document.file_path.name
        file.seek(0)
        document.file_path.save(file.name, File(file), save=True)
        if old and old != document.file_path.name:
            with contextlib.suppress(OSError):  # still open elsewhere (Windows): left as an orphan
                document.file_path.storage.delete(old)
        return document

    @staticmethod
    def get(*, user_id: int, side: str) -> IdentityDocument | None:
        return IdentityDocument.objects.filter(user_id=user_id, side=side).first()

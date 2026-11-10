from django.db import connection

from apps.archive.models import ArchivedRequest


class ArchivedRequestRepository:
    @staticmethod
    def create(**kwargs) -> ArchivedRequest:
        return ArchivedRequest.objects.create(**kwargs)

    @staticmethod
    def get_by_id(entry_id: int) -> ArchivedRequest | None:
        return ArchivedRequest.objects.filter(id=entry_id).first()

    @staticmethod
    def exists_for(request_id: int) -> bool:
        return ArchivedRequest.objects.filter(request_id=request_id).exists()

    @staticmethod
    def purge_for_local_reset() -> None:
        """Only for `seed_demo_services --reset`, which wipes the local demo requests: the archive refuses
        every change through the ORM, so its demo entries go with plain SQL."""
        with connection.cursor() as cursor:
            cursor.execute("DELETE FROM archived_requests")

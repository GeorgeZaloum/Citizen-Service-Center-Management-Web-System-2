from django.core.management.base import BaseCommand
from django.db import transaction

from apps.archive.repositories import ArchivedRequestRepository
from apps.archive.services import ArchiveService
from apps.requests.models import Request


class Command(BaseCommand):
    """Requests completed or rejected before Sprint 3 built the archive. Safe to run again."""

    help = "Archive the completed and rejected requests that are not in the archive yet."

    @transaction.atomic
    def handle(self, *args, **options):
        closed = Request.objects.filter(status__in=[Request.STATUS_COMPLETED, Request.STATUS_REJECTED]).select_related(
            "citizen", "service", "service_version", "assigned_to"
        )
        archived = 0
        for request in closed.order_by("closed_at", "id"):
            if not ArchivedRequestRepository.exists_for(request.id):
                ArchiveService.archive_request(request=request)
                archived += 1
        self.stdout.write(self.style.SUCCESS(f"archived {archived} closed request(s)"))

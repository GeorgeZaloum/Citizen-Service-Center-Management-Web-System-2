from django.core.management.base import BaseCommand

from apps.archive.services import MonthlyArchiveService


class Command(BaseCommand):
    """Called by run_scheduled_jobs, or alone. It archives only inside a rest window (a day off,
    at the quiet hour, the system idle); outside it, it says why and does nothing."""

    help = "Build the monthly archive packages that are due, if the system is at rest."

    def handle(self, *args, **options):
        result = MonthlyArchiveService.run_scheduled()
        if not result["ran"]:
            self.stdout.write(f"monthly archive: nothing done ({result['reason']})")
            return
        for archive in result["archives"]:
            if archive is not None:
                self.stdout.write(self.style.SUCCESS(f"monthly archive {archive.label}: {archive.status}"))

from django.core.management.base import BaseCommand

from apps.archive.services import MonthlyArchiveService
from apps.departments.services import DepartmentClosureService
from apps.notifications.services import DelayAlertService


class Command(BaseCommand):
    """The single entry for the operating system's scheduler (Windows Task Scheduler or cron),
    every 15 minutes. There is no background worker: each job is idempotent and safe to run often.

    1. Delay alerts (the ladder: due soon, overdue, escalated to the System Administrator).
    2. Department closures (reminders, deadline passed, completion when no request is left open).
    3. Monthly archive (does nothing outside a rest window: a day off, the quiet hour, the system idle).
    """

    help = "Run the periodic jobs: delay alerts, department closures, the monthly archive."

    def handle(self, *args, **options):
        self.stdout.write(f"delay alerts: {DelayAlertService.run()} sent")
        closures = DepartmentClosureService.run()
        self.stdout.write(
            f"department closures: {closures['completed']} completed, {closures['reminded']} reminded, "
            f"{closures['overdue']} past their deadline"
        )
        archive = MonthlyArchiveService.run_scheduled()
        if archive["ran"]:
            done = ", ".join(f"{item.label} {item.status}" for item in archive["archives"] if item is not None)
            self.stdout.write(self.style.SUCCESS(f"monthly archive: {done}"))
        else:
            self.stdout.write(f"monthly archive: nothing done ({archive['reason']})")

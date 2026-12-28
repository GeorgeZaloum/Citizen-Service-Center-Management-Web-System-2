from django.core.management.base import BaseCommand

from apps.notifications.services import DelayAlertService


class Command(BaseCommand):
    """Run on a schedule (Windows Task Scheduler or cron), for example every 15 minutes, or through
    run_scheduled_jobs. Each level of the ladder is sent once; reminders follow the delay policy."""

    help = "Send the delay alerts: due soon, overdue, and escalated to the System Administrator."

    def handle(self, *args, **options):
        self.stdout.write(self.style.SUCCESS(f"sent {DelayAlertService.run()} delay alert(s)"))

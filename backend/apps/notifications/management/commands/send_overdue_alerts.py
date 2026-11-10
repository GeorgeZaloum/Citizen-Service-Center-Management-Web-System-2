from django.core.management.base import BaseCommand

from apps.notifications.services import OverdueAlertService


class Command(BaseCommand):
    """Run on a schedule (Windows Task Scheduler or cron), for example once an hour. Each request is alerted once."""

    help = "Alert the responsible employee and the department's managers about requests past their due date."

    def handle(self, *args, **options):
        self.stdout.write(self.style.SUCCESS(f"alerted {OverdueAlertService.run()} overdue request(s)"))

from django.core.management.base import BaseCommand

from apps.requests.services import RequestDeadlineService


class Command(BaseCommand):
    """Once after upgrading to the working calendar, or whenever in doubt: the due date of every open
    request is computed again (clock start, paused time, holidays, closure deadlines)."""

    help = "Compute the due date of every open request again on the working calendar."

    def handle(self, *args, **options):
        moved = RequestDeadlineService.recalculate_open(reason="recalculate_due_dates")
        self.stdout.write(self.style.SUCCESS(f"{moved} open request(s) got a new due date"))

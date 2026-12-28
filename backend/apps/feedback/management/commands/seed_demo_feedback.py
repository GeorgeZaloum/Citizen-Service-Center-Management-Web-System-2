from datetime import datetime, time

from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from apps.center_settings.repositories import CenterSettingsRepository
from apps.center_settings.services import WorkingCalendarService
from apps.feedback.models import Complaint, Rating
from apps.feedback.selectors import complaint_subjects
from apps.feedback.services import ComplaintService, RatingService
from apps.payments.selectors import is_payment_settled
from apps.requests.models import Request
from apps.requests.services import RequestDecisionService

SCORES = [(5, 5, "خدمة سريعة وتعامل ممتاز."), (4, 3, ""), (3, 4, "تأخر بسيط في الرد."), (5, 4, ""), (2, 2, "")]
EMPLOYEE_COMPLAINT = "تأخر الموظف في الرد على طلبي أكثر من أسبوع رغم أن جميع المستندات كانت مكتملة."
MANAGER_COMPLAINT = "راجعت القسم أكثر من مرة ولم أحصل على أي توضيح من إدارة القسم بشأن تأخر طلبي."


class Command(BaseCommand):
    """Sample ratings and complaints for the Sprint 5 dashboards, through the real services.

    1. Completes `--complete` paid IN_PROGRESS requests per department (with a collection appointment
       tomorrow, as UC-32 does), so the indicators have completion times.
    2. Rates every completed request not rated yet (UC-55).
    3. If there is no complaint yet: one against the employee holding a request (to the department's
       managers) and one against the department's manager (to the System Administrator) (UC-56).
    Safe to run again.
    """

    help = "Create sample ratings and complaints (after seed_demo_requests)."

    def add_arguments(self, parser):
        parser.add_argument("--complete", type=int, default=1, help="Requests to complete per department (default 1).")

    def handle(self, *args, **options):
        held = Request.objects.filter(status=Request.STATUS_IN_PROGRESS, assigned_to__isnull=False).select_related(
            "assigned_to", "service", "citizen"
        )
        if not held.exists() and not Request.objects.filter(status=Request.STATUS_COMPLETED).exists():
            raise CommandError("Run `python manage.py seed_demo_requests` first: no request is being processed.")
        self._complete(held, options["complete"])
        self._rate()
        self._complain()

    def _complete(self, held, per_department):
        appointment = self._appointment()
        done = {}
        for request in held.order_by("department_id", "submitted_at", "id"):
            if done.get(request.department_id, 0) >= per_department or not is_payment_settled(request):
                continue
            RequestDecisionService.complete(
                actor=request.assigned_to,
                request=request,
                appointment_at=appointment,
                appointment_notes="إحضار الهوية الشخصية عند الاستلام.",
            )
            done[request.department_id] = done.get(request.department_id, 0) + 1
            self.stdout.write(f"completed {request.reference_number}")

    @staticmethod
    def _appointment():
        """The next working day, one hour after the center opens (inside the working hours, UC-32 4b)."""
        center = CenterSettingsRepository.get()
        start = center.work_start if center else time(9, 0)
        day = WorkingCalendarService.next_working_day()
        return timezone.make_aware(datetime.combine(day, time(min(start.hour + 1, 23), start.minute)))

    def _rate(self):
        completed = Request.objects.filter(status=Request.STATUS_COMPLETED, rating__isnull=True).order_by("id")
        for number, request in enumerate(completed):
            if not RatingService.is_available(request):
                continue
            service_score, employee_score, comment = SCORES[number % len(SCORES)]
            RatingService.rate(
                citizen=request.citizen,
                request_id=request.id,
                service_score=service_score,
                employee_score=employee_score,
                comment=comment,
            )
            self.stdout.write(f"rated    {request.reference_number} ({service_score}/{employee_score})")
        self.stdout.write(f"ratings  {Rating.objects.count()} in total")

    def _complain(self):
        if Complaint.objects.exists():
            self.stdout.write(f"exists   {Complaint.objects.count()} complaints")
            return
        candidates = Request.objects.filter(status__in=Request.OPEN_STATUSES, assigned_to__isnull=False).order_by("id")
        wanted = [(Complaint.SUBJECT_EMPLOYEE, EMPLOYEE_COMPLAINT), (Complaint.SUBJECT_DEPT_MANAGER, MANAGER_COMPLAINT)]
        for request in candidates:
            if not wanted:
                break
            subject, text = wanted[0]
            if subject not in complaint_subjects(request):
                continue
            complaint = ComplaintService.submit(
                citizen=request.citizen, request_id=request.id, subject_type=subject, text=text
            )
            wanted.pop(0)
            self.stdout.write(f"complaint {complaint.number} on {request.reference_number} -> {complaint.routed_to}")

import random
from datetime import datetime, time, timedelta

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from apps.accounts.models import User
from apps.feedback.models import Complaint, Rating
from apps.payments.models import Payment
from apps.requests.models import Request, RequestStatusChange
from apps.services.models import Service, ServiceVersion
from shared.constants import ACCOUNT_ACTIVE, ROLE_CITIZEN, ROLE_EMPLOYEE

MARK = "demo_history"
COMMENTS = ["خدمة سريعة وتعامل ممتاز.", "", "تأخر بسيط في الرد.", "", "الإجراءات واضحة.", ""]
COMPLAINT = "تأخر إنجاز الطلب عن الموعد المتوقع دون توضيح."


class Command(BaseCommand):
    """Closed sample requests spread over the past months, so the line charts have a history.

    Every request is COMPLETED or REJECTED (never open: the work queues stay as they are), paid by a
    "demo" payment, and most completed ones are rated; a few carry a closed complaint. They are
    marked in `form_data` and removed with --reset (except any that were archived since, because
    the archive is immutable). Demo data only: the dates are set directly, not through the services.
    """

    help = "Create a history of closed demo requests for the line charts (after seed_demo_services)."

    def add_arguments(self, parser):
        parser.add_argument("--days", type=int, default=180, help="How far back the history goes (default 180).")
        parser.add_argument("--per-day", type=float, default=1.6, help="Average requests per day (default 1.6).")
        parser.add_argument("--seed", type=int, default=2026, help="Random seed, for the same history every time.")
        parser.add_argument("--reset", action="store_true", help="Remove the history created by this command.")

    def handle(self, *args, **options):
        if options["reset"]:
            return self._reset()
        if Request.objects.filter(**{f"form_data__{MARK}": True}).exists():
            self.stdout.write("History exists already; run with --reset first to rebuild it.")
            return
        services = list(
            Service.objects.filter(status=Service.STATUS_ACTIVE, current_version__gt=0).select_related("department")
        )
        citizens = list(User.objects.filter(role=ROLE_CITIZEN, status=ACCOUNT_ACTIVE).order_by("id"))
        if not services or not citizens:
            raise CommandError("Run seed_local_data and seed_demo_services first: no published service or citizen.")
        employees = {}
        for user in User.objects.filter(role=ROLE_EMPLOYEE, status=ACCOUNT_ACTIVE, department__isnull=False):
            employees.setdefault(user.department_id, []).append(user)
        services = [s for s in services if employees.get(s.department_id)]
        if not services:
            raise CommandError("No department with a published service has an active employee.")
        with transaction.atomic():
            created = self._create(services, citizens, employees, options)
        self.stdout.write(self.style.SUCCESS(f"Created {created} closed demo requests over {options['days']} days."))

    def _create(self, services, citizens, employees, options):
        rng = random.Random(options["seed"])
        versions = {s.id: ServiceVersion.objects.filter(service=s, number=s.current_version).first() for s in services}
        today = timezone.localdate()
        created = 0
        for back in range(options["days"], 1, -1):
            day = today - timedelta(days=back)
            if day.weekday() == 4:  # Friday: the center is closed
                continue
            # A slow rise over the months, a quieter Saturday, and some noise.
            growth = 0.6 + 0.8 * (1 - back / options["days"])
            expected = options["per_day"] * growth * (0.6 if day.weekday() == 5 else 1)
            for _ in range(self._poisson(rng, expected)):
                service = rng.choice(services)
                if not versions[service.id]:
                    continue
                self._one(rng, day, service, versions[service.id], rng.choice(citizens), employees)
                created += 1
        return created

    @staticmethod
    def _poisson(rng, mean):
        count, limit, product = 0, pow(2.718281828, -mean), rng.random()
        while product > limit:
            count += 1
            product *= rng.random()
        return count

    def _one(self, rng, day, service, version, citizen, employees):
        employee = rng.choice(employees[service.department_id])
        submitted = timezone.make_aware(datetime.combine(day, time(rng.randint(8, 13), rng.randint(0, 59))))
        taken = submitted + timedelta(hours=rng.uniform(0.5, 20))
        rejected = rng.random() < 0.12
        closed = taken + timedelta(hours=rng.lognormvariate(2.6, 0.7))  # median ≈ 13 h, a long tail
        closed = min(closed, timezone.now() - timedelta(hours=1))
        request = Request.objects.create(
            citizen=citizen,
            service=service,
            service_version=version,
            department_id=service.department_id,
            status=Request.STATUS_REJECTED if rejected else Request.STATUS_COMPLETED,
            assigned_to=employee,
            form_data={MARK: True},
            rejection_reason="المستندات المرفقة غير مطابقة لشروط الخدمة." if rejected else "",
            created_at=submitted,
            submitted_at=submitted,
            closed_at=closed,
            due_at=submitted + timedelta(days=3),
        )
        Request.objects.filter(id=request.id).update(reference_number=f"REQ-{submitted:%Y}-{request.id:06d}")
        steps = [
            (Request.STATUS_DRAFT, Request.STATUS_NEW, citizen, submitted),
            (Request.STATUS_NEW, Request.STATUS_IN_PROGRESS, employee, taken),
            (Request.STATUS_IN_PROGRESS, request.status, employee, closed),
        ]
        for from_status, to_status, actor, moment in steps:
            change = RequestStatusChange.objects.create(
                request=request, from_status=from_status, to_status=to_status, changed_by=actor
            )
            RequestStatusChange.objects.filter(id=change.id).update(created_at=moment)

        if service.total_cost:
            paid = submitted + timedelta(minutes=rng.randint(3, 90))
            payment = Payment.objects.create(
                request=request,
                department_id=service.department_id,
                citizen=citizen,
                amount=service.total_cost,
                gateway="demo",
                status=Payment.STATUS_REFUNDED if rejected else Payment.STATUS_SUCCEEDED,
                paid_at=paid,
                refunded_at=closed if rejected else None,
                receipt_number=f"RCPT-H-{request.id:06d}",
            )
            Payment.objects.filter(id=payment.id).update(created_at=paid)

        if not rejected and rng.random() < 0.7:
            # Faster requests tend to score higher.
            hours = (closed - taken).total_seconds() / 3600
            base = 4.6 - min(hours, 72) / 40
            score = max(1, min(5, round(rng.gauss(base, 0.8))))
            rating = Rating.objects.create(
                request=request,
                citizen=citizen,
                employee=employee,
                service=service,
                service_score=score,
                employee_score=max(1, min(5, score + rng.choice([-1, 0, 0, 1]))),
                comment=rng.choice(COMMENTS),
            )
            Rating.objects.filter(id=rating.id).update(created_at=closed + timedelta(hours=rng.uniform(1, 30)))
            if score <= 2 and rng.random() < 0.5:
                complaint = Complaint.objects.create(
                    request=request,
                    citizen=citizen,
                    department_id=service.department_id,
                    subject_type=Complaint.SUBJECT_EMPLOYEE,
                    subject_user=employee,
                    routed_to=Complaint.LEVEL_DEPT_MANAGER,
                    text=COMPLAINT,
                    status=Complaint.STATUS_CLOSED,
                    action_taken="تمت مراجعة الطلب مع الموظف وتوضيح سبب التأخير للمواطن.",
                    closed_at=closed + timedelta(days=2),
                )
                at = closed + timedelta(hours=rng.uniform(2, 40))
                Complaint.objects.filter(id=complaint.id).update(
                    created_at=at, number=f"CMP-{at:%Y}-{complaint.id:06d}"
                )

    def _reset(self):
        history = Request.objects.filter(**{f"form_data__{MARK}": True})
        archived = history.filter(archive_entry__isnull=False)
        removable = history.exclude(id__in=archived.values("id"))
        with transaction.atomic():
            Complaint.objects.filter(request__in=removable).delete()
            Rating.objects.filter(request__in=removable).delete()
            Payment.objects.filter(request__in=removable).delete()
            count = removable.count()
            removable.delete()
        self.stdout.write(self.style.SUCCESS(f"Removed {count} demo history requests."))
        if archived.exists():
            self.stdout.write(f"{archived.count()} were archived since and stay (the archive is immutable).")

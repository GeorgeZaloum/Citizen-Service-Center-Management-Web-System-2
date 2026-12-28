import io

from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from apps.accounts.models import User
from apps.payments.models import Payment
from apps.payments.repositories import PaymentRepository
from apps.payments.selectors import amount_due, is_payment_settled
from apps.requests.models import Request
from apps.requests.repositories import RequestAttachmentRepository, RequestRepository, RequestStatusChangeRepository
from apps.requests.services import RequestDeadlineService, RequestService
from apps.services.management.demo_catalog import DEMO_CATALOG
from apps.services.models import Service
from shared.constants import ACCOUNT_ACTIVE, ROLE_CITIZEN, ROLE_EMPLOYEE

# Per service: the statuses of its sample requests. IN_PROGRESS ones are assigned to the
# department's first employee, so the decisions (UC-30 – UC-32) can be tried right away.
SAMPLE_STATUSES = [Request.STATUS_IN_PROGRESS, Request.STATUS_IN_PROGRESS, Request.STATUS_NEW]

# Sample answer of each demo field, by service name and field label (demo_catalog.py).
SAMPLE_ANSWERS = {
    service["name"]: {label: sample for label, _type, _required, _options, sample in service["fields"]}
    for services in DEMO_CATALOG.values()
    for service in services
}


class Command(BaseCommand):
    """Sample requests on the demo services, for trying the employee's decisions before taking a
    request exists (Sprint 4). Safe to run again: a service that already has requests is skipped.

    A sample request already IN_PROGRESS gets a confirmed demo payment (gateway "demo", no Stripe
    call), because processing waits for the payment (FR-PAY-03). NEW ones stay unpaid, so the citizen
    can pay them on the Stripe Test Mode page. Sample requests created before Sprint 3 get theirs too.
    """

    help = "Create sample requests on the published services (after seed_demo_services)."

    @transaction.atomic
    def handle(self, *args, **options):
        citizens = list(User.objects.filter(role=ROLE_CITIZEN, status=ACCOUNT_ACTIVE).order_by("id")[:2])
        if not citizens:
            raise CommandError("Run `python manage.py seed_local_data` first: the demo citizens are missing.")
        services = Service.objects.filter(status=Service.STATUS_ACTIVE).select_related("department").order_by("id")
        if not services.exists():
            raise CommandError("Run `python manage.py seed_demo_services` first: there is no published service.")
        for service in services:
            if service.requests.exists():
                self.stdout.write(f"exists   requests of {service.name}")
                continue
            employee = (
                User.objects.filter(department=service.department, role=ROLE_EMPLOYEE, status=ACCOUNT_ACTIVE)
                .order_by("id")
                .first()
            )
            for number, status in enumerate(SAMPLE_STATUSES):
                request = self._request(service, citizens[number % len(citizens)], status, employee)
                self.stdout.write(
                    self.style.SUCCESS(f"created  {request.reference_number} {status:<11} {service.name}")
                )
        self._pay_sample_requests_in_progress()
        # The demo payments start the clocks: measure every open request on the working calendar.
        moved = RequestDeadlineService.recalculate_open(reason="seed_demo_requests")
        self.stdout.write(f"due dates measured again: {moved}")

    def _pay_sample_requests_in_progress(self):
        in_progress = Request.objects.filter(
            status__in=[Request.STATUS_IN_PROGRESS, Request.STATUS_AWAITING_DOCUMENTS]
        ).select_related("service_version")
        for request in in_progress.prefetch_related("payments"):
            if is_payment_settled(request):
                continue
            payment = PaymentRepository.create(
                request=request,
                department_id=request.department_id,
                citizen_id=request.citizen_id,
                amount=amount_due(request),
                gateway="demo",
                status=Payment.STATUS_SUCCEEDED,
                paid_at=timezone.now(),
            )
            PaymentRepository.assign_receipt_number(payment)
            self.stdout.write(self.style.SUCCESS(f"paid     {request.reference_number} {payment.amount} SYP (demo)"))

    def _request(self, service, citizen, status, employee):
        samples = SAMPLE_ANSWERS.get(service.name, {})
        form_data = {str(field.id): samples.get(field.label, _sample_answer(field)) for field in service.fields.all()}
        request = RequestService.create_request(citizen=citizen, service=service, form_data=form_data)
        for attachment in service.required_attachments.filter(is_required=True):
            RequestAttachmentRepository.create(
                request=request, name=attachment.name, file_path=_sample_pdf(), requirement_id=attachment.id
            )
        if status == Request.STATUS_IN_PROGRESS and employee is not None:
            # Taking the request (FR-PRC-02) is built in Sprint 4.
            RequestRepository.save(request, status=status, assigned_to=employee)
            RequestStatusChangeRepository.create(
                request=request, from_status=Request.STATUS_NEW, to_status=status, changed_by=employee
            )
        return request


def _sample_answer(field):
    if field.options:
        return field.options[0]
    return {"NUMBER": 3, "DATE": "2027-01-31"}.get(field.field_type, "قيمة تجريبية")


def _sample_pdf():
    """A placeholder document, never a real one."""
    content = b"%PDF-1.4\n% demo document\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n"
    return SimpleUploadedFile("document.pdf", io.BytesIO(content).getvalue(), content_type="application/pdf")

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.accounts.models import User
from apps.archive.repositories import ArchivedRequestRepository
from apps.departments.models import Department
from apps.feedback.models import Complaint, Rating
from apps.payments.models import Payment
from apps.requests.models import Request
from apps.services.management.demo_catalog import DEMO_CATALOG
from apps.services.models import Service, ServiceVersion
from apps.services.repositories import ServiceRepository, StampTypeRepository
from apps.services.services import ServiceDefinitionService, ServiceService
from shared.constants import ACCOUNT_ACTIVE, ROLE_DEPT_MANAGER


class Command(BaseCommand):
    """Published demo services, built by each department's demo manager through the services
    themselves (UC-20 – UC-23). Run `seed_data` and `seed_local_data` first. Safe to run again.

    --reset first deletes every service and every request (with their files, payments and archive
    entries) of this local database, to rebuild the demo data from scratch. Activity-log entries are kept.
    """

    help = "Create published demo services for the basic departments (after seed_local_data)."

    def add_arguments(self, parser):
        parser.add_argument("--reset", action="store_true", help="Delete all services and requests first.")

    @transaction.atomic
    def handle(self, *args, **options):
        if options["reset"]:
            self._reset()
        stamp_types = StampTypeRepository.by_codes(
            [code for items in DEMO_CATALOG.values() for s in items for code in s["stamps"]]
        )
        for department_name, services in DEMO_CATALOG.items():
            department = Department.objects.filter(name=department_name, status=Department.STATUS_ACTIVE).first()
            if department is None:
                continue
            manager = User.objects.filter(department=department, role=ROLE_DEPT_MANAGER, status=ACCOUNT_ACTIVE).first()
            if manager is None:
                raise CommandError("Run `python manage.py seed_local_data` first: the department managers are missing.")
            for definition in services:
                self._service(manager, department, definition, stamp_types)

    def _reset(self):
        files = 0
        for request in Request.objects.prefetch_related("attachments"):
            for attachment in request.attachments.all():
                attachment.file_path.delete(save=False)
                files += 1
            if request.result_document:
                request.result_document.delete(save=False)
                files += 1
        requests = Request.objects.count()
        ArchivedRequestRepository.purge_for_local_reset()
        # Sprint 5: ratings and complaints protect their requests, so they go first.
        Complaint.objects.all().delete()
        Rating.objects.all().delete()
        Payment.objects.all().delete()
        Request.objects.all().delete()
        ServiceVersion.objects.all().delete()
        services = Service.objects.count()
        Service.objects.all().delete()
        self.stdout.write(self.style.WARNING(f"deleted  {requests} requests ({files} files) and {services} services"))

    def _service(self, manager, department, definition, stamp_types):
        name = definition["name"]
        if ServiceRepository.find_by_name(department.id, name):
            self.stdout.write(f"exists   service {name}")
            return
        missing = [code for code in definition["stamps"] if code not in stamp_types]
        if missing:
            raise CommandError(f"Run `python manage.py seed_data` first: stamp kind {missing[0]} is missing.")
        service = ServiceService.create_service(
            actor=manager,
            name=name,
            description=definition["description"],
            completion_days=definition["days"],
            fee=definition["fee"],
            stamps=[
                {"stamp_type_id": stamp_types[code].id, "quantity": quantity}
                for code, quantity in definition["stamps"].items()
            ],
        )
        for label, field_type, required, options, _sample in definition["fields"]:
            ServiceDefinitionService.add_field(
                actor=manager,
                service=service,
                attrs={"label": label, "field_type": field_type, "is_required": required, "options": options},
            )
        for attachment_name, description, types, size, required in definition["attachments"]:
            ServiceDefinitionService.add_attachment(
                actor=manager,
                service=service,
                attrs={
                    "name": attachment_name,
                    "description": description,
                    "allowed_types": types,
                    "max_size_mb": size,
                    "is_required": required,
                },
            )
        service.refresh_from_db()
        # The English comes from the reviewed translation memory (seed_assets/translation_memory.json).
        ServiceService.update_service(actor=manager, service=service, attrs={"translation_reviewed": True})
        ServiceService.publish(actor=manager, service=service)
        self.stdout.write(self.style.SUCCESS(f"created  service {name} ({department.name}), {service.total_cost} SYP"))

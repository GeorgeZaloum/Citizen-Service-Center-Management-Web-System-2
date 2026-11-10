from io import StringIO

from django.core.management import CommandError, call_command
from django.test import TestCase, override_settings
from django.utils import timezone

from apps.accounts.tests.test_seed_commands import ADMIN
from apps.archive.models import ArchivedRequest
from apps.payments.models import Payment
from apps.payments.selectors import is_payment_settled
from apps.requests.models import Request
from apps.services.models import Service, ServiceVersion


def run(command):
    output = StringIO()
    call_command(command, stdout=output)
    return output.getvalue()


@override_settings(SEED_ADMIN=ADMIN)
class DemoSeedCommandTests(TestCase):
    def test_demo_services_and_requests_are_created_once(self):
        run("seed_data")
        run("seed_local_data")
        run("seed_demo_services")
        self.assertEqual(Service.objects.filter(status=Service.STATUS_ACTIVE).count(), 8)
        self.assertEqual(ServiceVersion.objects.count(), 8)
        rental = Service.objects.get(name="تسجيل عقد إيجار")
        # 2 fiscal (3) + 1 local (1) + 1 Red Crescent (2) + 1 martyr (2) = 11, plus the fee of 15.
        self.assertEqual((rental.stamp_value, rental.total_cost), (11, 26))
        self.assertEqual(rental.required_attachments.count(), 7)
        run("seed_demo_requests")
        self.assertEqual(Request.objects.count(), 24)
        in_progress = Request.objects.filter(status=Request.STATUS_IN_PROGRESS)
        self.assertEqual(in_progress.count(), 16)
        rental_request = Request.objects.filter(service=rental).first()
        self.assertIn("سكني", rental_request.form_data.values())
        self.assertTrue(all(r.assigned_to.department_id == r.department_id for r in in_progress))
        # Processing waits for the payment (FR-PAY-03): sample requests in progress are paid, new ones are not.
        self.assertTrue(all(is_payment_settled(r) for r in in_progress))
        self.assertEqual(Payment.objects.filter(gateway="demo", status=Payment.STATUS_SUCCEEDED).count(), 16)
        self.assertFalse(Payment.objects.filter(request__status=Request.STATUS_NEW).exists())
        self.assertTrue(rental_request.attachments.filter(requirement_id__isnull=False).exists())

        self.assertNotIn("created", run("seed_demo_services") + run("seed_demo_requests"))
        self.assertEqual((Service.objects.count(), Request.objects.count(), Payment.objects.count()), (8, 24, 16))

    def test_reset_rebuilds_the_demo_services_and_requests(self):
        run("seed_data")
        run("seed_local_data")
        run("seed_demo_services")
        run("seed_demo_requests")
        request = Request.objects.filter(status=Request.STATUS_IN_PROGRESS).first()
        Request.objects.filter(id=request.id).update(status=Request.STATUS_COMPLETED, closed_at=timezone.now())
        call_command("archive_closed_requests", stdout=StringIO())
        output = StringIO()
        call_command("seed_demo_services", "--reset", stdout=output)
        self.assertIn("deleted  24 requests", output.getvalue())
        self.assertEqual((Service.objects.count(), Request.objects.count()), (8, 0))
        self.assertFalse(Payment.objects.exists() or ArchivedRequest.objects.exists())

    def test_demo_seeds_need_the_previous_commands(self):
        with self.assertRaisesMessage(CommandError, "seed_local_data"):
            run("seed_demo_requests")
        run("seed_data")
        run("seed_local_data")
        with self.assertRaisesMessage(CommandError, "seed_demo_services"):
            run("seed_demo_requests")

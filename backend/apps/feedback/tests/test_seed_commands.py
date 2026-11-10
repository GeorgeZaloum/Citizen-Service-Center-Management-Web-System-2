from io import StringIO

from django.core.management import call_command
from django.test import TestCase

from apps.accounts.tests.helpers import make_department, make_user
from apps.feedback.models import Complaint, Rating
from apps.payments.models import Payment
from apps.requests.models import Request
from apps.requests.tests.helpers import make_request
from apps.services.tests.helpers import make_service
from shared.constants import ROLE_CITIZEN, ROLE_DEPT_MANAGER, ROLE_EMPLOYEE, ROLE_SYSTEM_ADMIN


class SeedDemoFeedbackTests(TestCase):
    def test_completes_rates_and_complains_through_the_services_and_is_safe_to_run_again(self):
        department = make_department("Civil Registry")
        employee = make_user(ROLE_EMPLOYEE, department=department)
        make_user(ROLE_DEPT_MANAGER, department=department)
        make_user(ROLE_SYSTEM_ADMIN)
        citizen = make_user(ROLE_CITIZEN)
        service = make_service(department)
        requests = [make_request(service, citizen, assigned_to=employee) for _ in range(3)]
        for request in requests:
            Payment.objects.create(
                request=request,
                department=department,
                citizen=citizen,
                amount=5,
                gateway="demo",
                status=Payment.STATUS_SUCCEEDED,
            )

        call_command("seed_demo_feedback", stdout=StringIO())
        call_command("seed_demo_feedback", stdout=StringIO())

        self.assertEqual(Request.objects.filter(status=Request.STATUS_COMPLETED).count(), 2)
        self.assertEqual(Rating.objects.count(), 2)
        self.assertEqual(
            sorted(Complaint.objects.values_list("routed_to", flat=True)),
            [Complaint.LEVEL_DEPT_MANAGER, Complaint.LEVEL_SYSTEM_ADMIN],
        )

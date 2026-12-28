from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.tests.helpers import error_code, logged_in_client, make_department, make_user
from apps.audit.models import ActivityLog
from apps.requests.models import Request
from apps.requests.services import RequestAssignmentService, RequestDecisionService
from apps.services.tests.helpers import make_service
from shared.constants import ROLE_CITIZEN, ROLE_EMPLOYEE

from .helpers import make_request


class TrackingTestCase(APITestCase):
    def setUp(self):
        self.department = make_department("Municipality")
        self.employee = make_user(ROLE_EMPLOYEE, department=self.department, full_name="Samer Haddad")
        self.citizen = make_user(ROLE_CITIZEN)
        self.other = make_user(ROLE_CITIZEN)
        self.service = make_service(self.department, name="Rental Contract", completion_days=3)
        self.request = make_request(self.service, self.citizen, status=Request.STATUS_NEW)
        self.client = logged_in_client(self.citizen)

    def track(self, number, client=None):
        return (client or self.client).get(reverse("my-requests-track"), {"reference_number": number})

    def timeline(self, request=None, client=None):
        return (client or self.client).get(reverse("my-requests-timeline", args=[(request or self.request).id]))


class TrackRequestTests(TrackingTestCase):
    """UC-49 Track Request by Reference Number."""

    def test_my_request_shows_its_state_and_required_action(self):
        paid = make_request(make_service(self.department, fee=15), self.citizen, status=Request.STATUS_NEW)
        response = self.track(paid.reference_number)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()["data"]["request"]
        self.assertEqual(data["status"], Request.STATUS_NEW)
        self.assertEqual(data["payment_state"], "UNPAID")
        self.assertIn("PAY", data["actions"])
        # The clock of a paid service starts with the confirmed payment (the professor's note on accuracy).
        self.assertIsNone(data["due_at"])

    def test_4a_a_wrong_format_is_refused(self):
        for number in ("123", "REQ-26-1", "req-2026-000001", ""):
            self.assertEqual(self.track(number).status_code, status.HTTP_400_BAD_REQUEST, number)

    def test_4b_an_unknown_number_and_another_citizens_number_get_the_same_answer(self):
        unknown = self.track("REQ-2026-999999")
        foreign = self.track(self.request.reference_number, client=logged_in_client(self.other))
        self.assertEqual((unknown.status_code, foreign.status_code), (404, 404))
        self.assertEqual(unknown.json(), foreign.json())
        self.assertEqual(ActivityLog.objects.filter(action=ActivityLog.ACTION_UNAUTHORIZED_ACCESS).count(), 1)

    def test_only_citizens_track(self):
        response = self.track(self.request.reference_number, client=logged_in_client(self.employee))
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)


class TimelineTests(TrackingTestCase):
    """UC-50 View Request Timeline."""

    def test_the_stages_in_order_with_the_reasons_and_without_staff(self):
        RequestAssignmentService.take(actor=self.employee, request_id=self.request.id)
        self.request.refresh_from_db()
        RequestDecisionService.request_documents(
            actor=self.employee,
            request=self.request,
            items=[{"name": "Lease", "description": ""}],
            reason="The copy is not clear.",
        )
        RequestDecisionService.reject(actor=self.employee, request=self.request, reason="The contract has expired.")
        response = self.timeline()
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()["data"]["timeline"]
        self.assertEqual(
            [stage["status"] for stage in data["stages"]],
            [
                Request.STATUS_NEW,
                Request.STATUS_IN_PROGRESS,
                Request.STATUS_AWAITING_DOCUMENTS,
                Request.STATUS_REJECTED,
            ],
        )
        self.assertEqual(data["current_status"], Request.STATUS_REJECTED)
        self.assertEqual(data["stages"][2]["items"][0]["name"], "Lease")
        self.assertEqual(data["stages"][2]["note"], "The copy is not clear.")
        self.assertEqual(data["stages"][3]["note"], "The contract has expired.")
        self.assertNotIn("Samer", str(response.json()))
        self.assertNotIn("changed_by", data["stages"][0])

    def test_2a_another_citizens_request_is_not_found_and_recorded(self):
        response = self.timeline(client=logged_in_client(self.other))
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(error_code(response), "not_found")
        self.assertEqual(ActivityLog.objects.filter(action=ActivityLog.ACTION_UNAUTHORIZED_ACCESS).count(), 1)

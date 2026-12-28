from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.tests.helpers import error_code, logged_in_client, make_department, make_user
from apps.center_settings.models import CalendarEntry
from apps.payments.models import Payment
from apps.requests.models import Request, RequestStatusChange
from apps.requests.services import RequestDeadlineService, RequestDecisionService, RequestService, RequestStatusService
from apps.requests.tests.helpers import make_request
from apps.services.tests.helpers import make_service
from shared.constants import ROLE_CITIZEN, ROLE_DEPT_MANAGER, ROLE_EMPLOYEE
from shared.exceptions import ValidationFailed
from shared.utils import WorkSchedule

DAMASCUS = ZoneInfo("Asia/Damascus")
SUNDAY = date(2026, 11, 1)


def at(day, hour, minute=0):
    return datetime(day.year, day.month, day.day, hour, minute, tzinfo=DAMASCUS)


def plain_schedule():
    return WorkSchedule(work_start=time(8, 0), work_end=time(15, 0), weekend={4, 5}, tz=DAMASCUS)


class DueDateTests(APITestCase):
    """The due date in working time: clock start, pause for the citizen's documents, closure cap."""

    def setUp(self):
        self.department = make_department()
        self.citizen = make_user(ROLE_CITIZEN)
        self.employee = make_user(ROLE_EMPLOYEE, department=self.department)

    def submit(self, service, moment):
        field_id = str(service.fields.first().id)
        return RequestService.create_request(
            citizen=self.citizen, service=service, form_data={field_id: "x"}, submitted_at=moment
        )

    def test_a_free_service_counts_from_submission(self):
        request = self.submit(make_service(self.department, completion_days=2), at(SUNDAY, 10))
        due, paused_at = RequestDeadlineService.compute(request, schedule=plain_schedule(), caps={})
        self.assertEqual((due, paused_at), (at(SUNDAY + timedelta(days=2), 10), None))

    def test_a_paid_service_counts_from_the_confirmed_payment(self):
        service = make_service(self.department, completion_days=1, fee=10)
        request = self.submit(service, at(SUNDAY, 10))
        self.assertEqual(RequestDeadlineService.compute(request, schedule=plain_schedule(), caps={}), (None, None))
        Payment.objects.create(
            request=request,
            department=self.department,
            citizen=self.citizen,
            amount=10,
            gateway="demo",
            status=Payment.STATUS_SUCCEEDED,
            paid_at=at(SUNDAY + timedelta(days=1), 9),
        )
        request = Request.objects.get(id=request.id)
        due, _ = RequestDeadlineService.compute(request, schedule=plain_schedule(), caps={})
        self.assertEqual(due, at(SUNDAY + timedelta(days=2), 9))

    def test_waiting_for_the_citizens_documents_stops_the_clock(self):
        request = self.submit(make_service(self.department, completion_days=1), at(SUNDAY, 8))
        asked = RequestStatusChange.objects.create(
            request=request, from_status=Request.STATUS_IN_PROGRESS, to_status=Request.STATUS_AWAITING_DOCUMENTS
        )
        RequestStatusChange.objects.filter(id=asked.id).update(created_at=at(SUNDAY, 10))
        request = Request.objects.get(id=request.id)
        due, paused_at = RequestDeadlineService.compute(request, schedule=plain_schedule(), caps={})
        self.assertEqual(paused_at, at(SUNDAY, 10))
        back = RequestStatusChange.objects.create(
            request=request, from_status=Request.STATUS_AWAITING_DOCUMENTS, to_status=Request.STATUS_IN_PROGRESS
        )
        # Waited a whole working day (Sunday 10:00 to Monday 10:00): the due date moves one working day.
        RequestStatusChange.objects.filter(id=back.id).update(created_at=at(SUNDAY + timedelta(days=1), 10))
        request = Request.objects.get(id=request.id)
        due, paused_at = RequestDeadlineService.compute(request, schedule=plain_schedule(), caps={})
        self.assertEqual((due, paused_at), (at(SUNDAY + timedelta(days=1), 15), None))

    def test_a_closure_deadline_caps_the_due_date(self):
        request = self.submit(make_service(self.department, completion_days=10), at(SUNDAY, 8))
        cap = at(SUNDAY + timedelta(days=2), 15)
        due, _ = RequestDeadlineService.compute(request, schedule=plain_schedule(), caps={self.department.id: cap})
        self.assertEqual(due, cap)

    def test_moving_to_awaiting_documents_pauses_and_resuming_clears_the_pause(self):
        request = make_request(make_service(self.department), self.citizen, assigned_to=self.employee)
        RequestStatusService.move(self.employee, request, Request.STATUS_AWAITING_DOCUMENTS, "DOCS", "", None)
        request.refresh_from_db()
        self.assertIsNotNone(request.sla_paused_at)
        self.assertFalse(request.is_overdue)
        RequestStatusService.move(self.citizen, request, Request.STATUS_IN_PROGRESS, "BACK", "", None)
        request.refresh_from_db()
        self.assertIsNone(request.sla_paused_at)


class AppointmentOnHolidayTests(APITestCase):
    def test_a_collection_appointment_never_falls_on_a_holiday(self):
        day = timezone.localdate() + timedelta(days=14)
        while day.weekday() in (4, 5):
            day += timedelta(days=1)
        CalendarEntry.objects.create(name="Holiday", start_date=day, end_date=day)
        with self.assertRaises(ValidationFailed) as raised:
            RequestDecisionService._check_appointment(datetime.combine(day, time(10, 0), tzinfo=DAMASCUS))
        self.assertIn("official holiday", str(raised.exception.details["appointment_at"]))


class RequestColumnFilterTests(APITestCase):
    """Every column of the requests table filters, except the expected date (sort only)."""

    def setUp(self):
        self.department = make_department()
        self.manager = make_user(ROLE_DEPT_MANAGER, department=self.department)
        self.employee = make_user(ROLE_EMPLOYEE, department=self.department, full_name="Samer Haddad")
        service = make_service(self.department, name="Residence certificate")
        citizen = make_user(ROLE_CITIZEN, full_name="Rana Khoury")
        self.new = make_request(service, citizen, status=Request.STATUS_NEW)
        self.held = make_request(service, citizen, assigned_to=self.employee)
        self.waiting = make_request(
            service, citizen, status=Request.STATUS_AWAITING_DOCUMENTS, assigned_to=self.employee
        )
        self.client = logged_in_client(self.manager)
        self.url = reverse("requests-list")

    def ids(self, **params):
        response = self.client.get(self.url, params)
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        return [row["id"] for row in response.json()["data"]["requests"]]

    def test_several_statuses_at_once(self):
        self.assertEqual(set(self.ids(status="NEW,AWAITING_DOCUMENTS")), {self.new.id, self.waiting.id})

    def test_employee_and_unassigned(self):
        self.assertEqual(set(self.ids(assigned_to=str(self.employee.id))), {self.held.id, self.waiting.id})
        self.assertEqual(self.ids(assigned_to="none"), [self.new.id])

    def test_text_columns_and_dates(self):
        self.assertEqual(len(self.ids(citizen="rana", service="residence")), 3)
        today = timezone.localdate().isoformat()
        self.assertEqual(len(self.ids(submitted_at_from=today, submitted_at_to=today)), 3)
        self.assertEqual(self.ids(reference_number=self.held.reference_number), [self.held.id])

    def test_sorting_by_a_column(self):
        self.assertEqual(self.ids(ordering="-reference_number")[0], self.waiting.id)

    def test_the_expected_date_sorts_but_never_filters(self):
        meta = self.client.get(self.url).json()["meta"]["filters"]
        due = next(column for column in meta["columns"] if column["key"] == "due_at")
        self.assertEqual((due["params"], due["sortable"]), ([], True))
        self.assertEqual(len(self.ids(due_at_from="2099-01-01")), 3)

    def test_invalid_filters_are_reported_together(self):
        response = self.client.get(self.url, {"status": "LOST", "submitted_at_from": "yesterday", "ordering": "x"})
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(error_code(response), "invalid_filter")
        self.assertLessEqual({"status", "submitted_at_from", "ordering"}, set(response.json()["error"]["details"]))

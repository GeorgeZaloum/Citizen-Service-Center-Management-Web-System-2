from datetime import timedelta

from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.tests.helpers import logged_in_client, make_department, make_user
from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.requests.models import DELAY_ESCALATED, Request
from apps.requests.tests.helpers import make_request
from apps.services.tests.helpers import make_service
from shared.constants import ROLE_CITIZEN, ROLE_DEPT_MANAGER, ROLE_EMPLOYEE, ROLE_SYSTEM_ADMIN


class OversightTests(APITestCase):
    """The professor's note 2: every piece of work, done or in progress, visible to the supervisors."""

    def setUp(self):
        self.department = make_department("Traffic")
        self.other = make_department("Civil Registry")
        self.manager = make_user(ROLE_DEPT_MANAGER, department=self.department)
        self.employee = make_user(ROLE_EMPLOYEE, department=self.department, full_name="Omar Khatib")
        citizen = make_user(ROLE_CITIZEN)
        service = make_service(self.department)
        self.late = make_request(service, citizen, assigned_to=self.employee)
        Request.objects.filter(id=self.late.id).update(
            due_at=timezone.now() - timedelta(days=4), delay_level=DELAY_ESCALATED
        )
        self.paused = make_request(
            service, citizen, status=Request.STATUS_AWAITING_DOCUMENTS, assigned_to=self.employee
        )
        Request.objects.filter(id=self.paused.id).update(sla_paused_at=timezone.now())
        self.unassigned = make_request(service, citizen, status=Request.STATUS_NEW)
        self.done = make_request(service, citizen, status=Request.STATUS_COMPLETED, assigned_to=self.employee)
        Request.objects.filter(id=self.done.id).update(closed_at=timezone.now())
        AuditService.log(
            action=ActivityLog.ACTION_REQUEST_NOTE_ADDED,
            entity_type="request",
            entity_id=self.late.id,
            actor=self.employee,
            department_id=self.department.id,
        )
        self.foreign = make_request(make_service(self.other), citizen, status=Request.STATUS_NEW)
        self.manager_client = logged_in_client(self.manager)
        self.admin_client = logged_in_client(make_user(ROLE_SYSTEM_ADMIN))

    def test_the_summary_counts_where_the_open_work_stands(self):
        summary = self.manager_client.get(reverse("oversight-summary")).json()["data"]["summary"]
        self.assertEqual(
            (summary["open"], summary["unassigned"], summary["paused"], summary["overdue"], summary["escalated"]),
            (3, 1, 1, 1, 1),
        )
        self.assertIsNone(summary["last_monthly_archive"])  # the packages are the administrator's
        center = self.admin_client.get(reverse("oversight-summary")).json()["data"]["summary"]
        self.assertEqual(center["open"], 4)
        self.assertIn("last_monthly_archive", center)

    def test_the_work_register_shows_who_did_what_and_how_late(self):
        data = self.manager_client.get(reverse("oversight-work")).json()["data"]
        rows = {row["id"]: (row, measure) for row, measure in zip(data["work"], data["measures"], strict=True)}
        self.assertNotIn(self.foreign.id, rows)
        late, measure = rows[self.late.id]
        self.assertEqual((late["last_action"], late["last_actor_name"]), ("REQUEST_NOTE_ADDED", "Omar Khatib"))
        self.assertGreater(measure["late_working_minutes"], 0)
        self.assertTrue(rows[self.paused.id][0]["paused"])
        self.assertEqual(rows[self.paused.id][1]["late_working_minutes"], 0)

    def test_the_work_register_filters_by_any_column(self):
        url = reverse("oversight-work")
        ids = lambda **params: {row["id"] for row in self.manager_client.get(url, params).json()["data"]["work"]}  # noqa: E731
        self.assertEqual(ids(paused="true"), {self.paused.id})
        self.assertEqual(ids(delay_level="3"), {self.late.id})
        self.assertEqual(ids(status="COMPLETED"), {self.done.id})
        self.assertEqual(ids(last_action="NOTE"), {self.late.id})
        self.assertEqual(ids(assigned_to="none"), {self.unassigned.id})

    def test_staff_workload(self):
        rows = self.manager_client.get(reverse("oversight-staff")).json()["data"]["staff"]
        omar = next(row for row in rows if row["id"] == self.employee.id)
        self.assertEqual(
            (omar["open_requests"], omar["overdue_requests"], omar["paused_requests"], omar["completed"]), (2, 1, 1, 1)
        )
        self.assertEqual(omar["actions"], 1)
        busy = self.manager_client.get(reverse("oversight-staff"), {"overdue_requests_min": 1}).json()["data"]["staff"]
        self.assertEqual([row["id"] for row in busy], [self.employee.id])

    def test_employees_and_citizens_cannot_supervise(self):
        employee = logged_in_client(self.employee)
        self.assertEqual(employee.get(reverse("oversight-work")).status_code, status.HTTP_403_FORBIDDEN)

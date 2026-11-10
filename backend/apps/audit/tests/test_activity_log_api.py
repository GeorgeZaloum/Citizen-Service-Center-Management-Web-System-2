from datetime import timedelta

from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.tests.helpers import error_code, logged_in_client, make_department, make_user
from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.feedback.models import Complaint
from apps.requests.tests.helpers import make_request
from apps.services.tests.helpers import make_service
from shared.constants import ROLE_CITIZEN, ROLE_DEPT_MANAGER, ROLE_EMPLOYEE, ROLE_SYSTEM_ADMIN

A = ActivityLog


def log(actor, action, department, *, entity_type="request", entity_id=1, ip="10.0.0.5"):
    return AuditService.log(
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        actor=actor,
        department_id=department.id,
        old_value={"status": "NEW"},
        new_value={"status": "IN_PROGRESS"},
        ip=ip,
    )


class ActivityLogTestCase(APITestCase):
    def setUp(self):
        self.department = make_department("Civil Registry")
        self.other_department = make_department("Traffic")
        self.employee = make_user(ROLE_EMPLOYEE, department=self.department, full_name="Samer Haddad")
        self.manager = make_user(ROLE_DEPT_MANAGER, department=self.department)
        self.admin = make_user(ROLE_SYSTEM_ADMIN)
        self.citizen = make_user(ROLE_CITIZEN)
        self.stranger = make_user(ROLE_EMPLOYEE, department=self.other_department)
        ActivityLog.objects.all()  # entries created by the helpers above are not part of the scenarios
        self.taken = log(self.employee, A.ACTION_REQUEST_TAKEN, self.department)
        self.rejected = log(self.employee, A.ACTION_REQUEST_REJECTED, self.department)
        self.by_citizen = log(self.citizen, A.ACTION_REQUEST_CREATED, self.department)
        self.elsewhere = log(self.stranger, A.ACTION_REQUEST_TAKEN, self.other_department)
        self.manager_client = logged_in_client(self.manager)
        self.admin_client = logged_in_client(self.admin)

    def entries(self, client=None, **params):
        response = (client or self.manager_client).get(reverse("activity-logs"), params)
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        return response.json()["data"]["entries"]


class DepartmentActivityLogTests(ActivityLogTestCase):
    """UC-66 View Department Staff Activity Log."""

    def test_the_staff_work_of_the_department_newest_first_without_ip_addresses(self):
        rows = self.entries()
        ids = [row["id"] for row in rows]
        self.assertEqual(ids[:2], [self.rejected.id, self.taken.id])
        self.assertNotIn(self.by_citizen.id, ids)
        self.assertNotIn(self.elsewhere.id, ids)
        self.assertEqual((rows[0]["user_name"], rows[0]["department_name"]), ("Samer Haddad", "Civil Registry"))
        self.assertEqual(rows[0]["new_value"], {"status": "IN_PROGRESS"})
        self.assertIsNone(rows[0]["ip_address"])

    def test_filters_by_employee_action_and_period(self):
        rows = self.entries(user=self.employee.id, action=A.ACTION_REQUEST_TAKEN)
        self.assertEqual([row["id"] for row in rows], [self.taken.id])
        old = (timezone.localdate() - timedelta(days=30)).isoformat()
        self.assertEqual(self.entries(date_from=old, date_to=old), [])

    def test_a_transferred_employee_keeps_the_work_done_here(self):
        self.employee.department = self.other_department
        self.employee.save()
        ids = [row["id"] for row in self.entries(user=self.employee.id)]
        self.assertIn(self.taken.id, ids)

    def test_4a_invalid_period(self):
        response = self.manager_client.get(
            reverse("activity-logs"), {"date_from": "2026-05-02", "date_to": "2026-05-01"}
        )
        self.assertEqual(error_code(response), "invalid_period")

    def test_4b_an_employee_of_another_department_is_refused_and_recorded(self):
        response = self.manager_client.get(reverse("activity-logs"), {"user": self.stranger.id})
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(
            ActivityLog.objects.filter(action=A.ACTION_UNAUTHORIZED_ACCESS, entity_type="activity_log").exists()
        )

    def test_operations_on_complaints_against_the_manager_are_not_shown(self):
        service = make_service(self.department)
        request = make_request(service, self.citizen, assigned_to=self.employee)
        against = Complaint.objects.create(
            request=request,
            citizen=self.citizen,
            department=self.department,
            subject_type=Complaint.SUBJECT_DEPT_MANAGER,
            routed_to=Complaint.LEVEL_SYSTEM_ADMIN,
            text="x" * 30,
        )
        other_manager = make_user(ROLE_DEPT_MANAGER, department=self.department)
        hidden = log(
            other_manager, A.ACTION_COMPLAINT_CLOSED, self.department, entity_type="complaint", entity_id=against.id
        )
        self.assertNotIn(hidden.id, [row["id"] for row in self.entries()])

    def test_employees_and_citizens_have_no_access(self):
        for user in (self.employee, self.citizen):
            response = logged_in_client(user).get(reverse("activity-logs"))
            self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_no_entry_can_be_changed_or_deleted_through_the_api(self):
        url = reverse("activity-logs")
        for method in (self.admin_client.post, self.admin_client.put, self.admin_client.delete):
            self.assertEqual(method(url, {}, format="json").status_code, status.HTTP_405_METHOD_NOT_ALLOWED)


class ComprehensiveActivityLogTests(ActivityLogTestCase):
    """UC-67 View Comprehensive Activity Log."""

    def test_every_user_and_department_with_ip_addresses(self):
        rows = self.entries(self.admin_client)
        ids = {row["id"] for row in rows}
        self.assertTrue({self.taken.id, self.by_citizen.id, self.elsewhere.id} <= ids)
        row = next(r for r in rows if r["id"] == self.elsewhere.id)
        self.assertEqual(
            (row["ip_address"], row["department_name"], row["user_role"]), ("10.0.0.5", "Traffic", "EMPLOYEE")
        )

    def test_filters_by_department_and_4b_no_match(self):
        rows = self.entries(self.admin_client, department=self.other_department.id)
        self.assertEqual([row["id"] for row in rows], [self.elsewhere.id])
        self.assertEqual(self.entries(self.admin_client, action="NO_SUCH_ACTION"), [])

    def test_unauthorized_attempts_appear_with_their_action_type(self):
        self.manager_client.get(reverse("activity-logs"), {"user": self.stranger.id})
        rows = self.entries(self.admin_client, action=A.ACTION_UNAUTHORIZED_ACCESS)
        self.assertEqual(len(rows), 1)

    def test_the_filter_values(self):
        filters = self.admin_client.get(reverse("activity-logs-filters")).json()["data"]["filters"]
        self.assertIn(A.ACTION_COMPLAINT_CLOSED, filters["actions"])
        self.assertEqual(len(filters["departments"]), 2)
        manager_filters = self.manager_client.get(reverse("activity-logs-filters")).json()["data"]["filters"]
        self.assertIsNone(manager_filters["departments"])
        self.assertNotIn(self.stranger.id, [u["id"] for u in manager_filters["users"]])

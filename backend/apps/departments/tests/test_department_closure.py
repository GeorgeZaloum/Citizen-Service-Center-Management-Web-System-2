from datetime import timedelta

from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from apps.accounts.models import User
from apps.accounts.tests.helpers import error_code, logged_in_client, make_department, make_user
from apps.audit.models import ActivityLog
from apps.departments.models import Department, DepartmentClosure, DepartmentNotice
from apps.departments.services import DepartmentClosureService
from apps.notifications.models import Notification
from apps.requests.models import Request
from apps.requests.services import RequestSubmissionService
from apps.requests.tests.helpers import make_request
from apps.services.tests.helpers import make_service
from shared.constants import (
    ACCOUNT_ACTIVE,
    ACCOUNT_DISABLED,
    ROLE_CITIZEN,
    ROLE_DEPT_MANAGER,
    ROLE_EMPLOYEE,
    ROLE_SYSTEM_ADMIN,
)

N = Notification
NOTICE = {
    "kind": "MERGED",
    "title": "Merged into Finance",
    "message": "The procedures of this department moved to the Finance department; apply there.",
    "catalog_mode": "GUIDE",
}


def working_day_in(days):
    day = timezone.localdate() + timedelta(days=days)
    while day.weekday() in (4, 5):
        day += timedelta(days=1)
    return day


class ClosureTestCase(APITestCase):
    def setUp(self):
        self.admin = make_user(ROLE_SYSTEM_ADMIN)
        self.client = logged_in_client(self.admin)
        self.department = make_department("Municipality")
        self.finance = make_department("Finance")
        self.manager = make_user(ROLE_DEPT_MANAGER, department=self.department)
        self.employee = make_user(ROLE_EMPLOYEE, department=self.department)
        self.citizen = make_user(ROLE_CITIZEN)
        self.service = make_service(self.department, name="Lease registration", completion_days=30)
        self.open = make_request(self.service, self.citizen, assigned_to=self.employee)
        self.url = reverse("departments-closure", args=[self.department.id])

    def schedule(self, days=10, **extra):
        payload = {
            "deadline": working_day_in(days).isoformat(),
            "reason": "Merged with Finance by decision 12/2026.",
            "staff_destination_id": self.finance.id,
            "notice": {**NOTICE, "redirect_department_id": self.finance.id},
            **extra,
        }
        with self.captureOnCommitCallbacks(execute=True):
            return self.client.post(self.url, payload, format="json")


class ScheduleClosureTests(ClosureTestCase):
    """The professor's note 4: a deadline for the open requests, everyone concerned is told."""

    def test_preview_shows_what_closing_involves(self):
        preview = self.client.get(reverse("departments-closure-preview", args=[self.department.id])).json()
        preview = preview["data"]["preview"]
        self.assertEqual((preview["open_requests"], preview["citizens_affected"], preview["staff"]), (1, 1, 2))
        self.assertEqual(preview["by_employee"][0]["employee_id"], self.employee.id)
        self.assertIsNotNone(preview["suggested_deadline"])

    def test_scheduling_freezes_applications_caps_due_dates_and_tells_everyone(self):
        response = self.schedule()
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        self.department.refresh_from_db()
        self.assertEqual(self.department.status, Department.STATUS_CLOSING)
        closure = DepartmentClosure.objects.get()
        self.open.refresh_from_db()
        self.assertLessEqual(self.open.due_at, closure.deadline)
        staff = set(N.objects.filter(event=N.EVENT_DEPARTMENT_CLOSING_STAFF).values_list("user_id", flat=True))
        self.assertEqual(staff, {self.manager.id, self.employee.id})
        citizen_alert = N.objects.get(event=N.EVENT_DEPARTMENT_CLOSING, user=self.citizen)
        self.assertEqual(citizen_alert.request_id, self.open.id)
        self.assertIn("Finance", citizen_alert.body)
        self.assertTrue(ActivityLog.objects.filter(action=ActivityLog.ACTION_DEPARTMENT_CLOSURE_SCHEDULED).exists())

    def test_the_staff_see_the_deadline_banner(self):
        self.schedule()
        banner = logged_in_client(self.employee).get(reverse("departments-my-closure")).json()["data"]["closure"]
        self.assertEqual((banner["open_requests"], banner["my_open_requests"]), (1, 1))
        self.assertEqual(banner["staff_destination"]["name"], "Finance")
        other = logged_in_client(make_user(ROLE_EMPLOYEE, department=self.finance))
        self.assertIsNone(other.get(reverse("departments-my-closure")).json()["data"]["closure"])

    def test_a_closing_department_takes_no_new_application(self):
        self.schedule()
        draft = Request.objects.create(
            citizen=self.citizen,
            service=self.service,
            service_version=self.open.service_version,
            department=self.department,
            status=Request.STATUS_DRAFT,
        )
        with self.assertRaises(Exception) as raised:
            RequestSubmissionService.submit(citizen=self.citizen, request=Request.objects.get(id=draft.id))
        self.assertEqual(raised.exception.code, "service_unavailable")
        self.assertEqual(raised.exception.details["notice"]["title"], NOTICE["title"])

    def test_refusals(self):
        too_soon = self.schedule(days=-3)  # always in the past, whatever the weekday
        self.assertEqual(error_code(too_soon), "closure_deadline_too_soon")
        self.schedule()
        again = self.schedule()
        self.assertEqual(error_code(again), "department_not_closable")
        status_change = self.client.patch(
            reverse("departments-status", args=[self.department.id]), {"status": "SUSPENDED"}, format="json"
        )
        self.assertEqual(error_code(status_change), "department_closing")

    def test_a_merged_notice_needs_the_department_that_took_over(self):
        response = self.schedule(notice=NOTICE)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("redirect_department_id", response.json()["error"]["details"])
        self.assertEqual(Department.objects.get(id=self.department.id).status, Department.STATUS_ACTIVE)

    def test_moving_the_deadline_tells_everyone_again_and_cancelling_restores_the_department(self):
        self.schedule()
        with self.captureOnCommitCallbacks(execute=True):
            moved = self.client.patch(self.url, {"deadline": working_day_in(20).isoformat()}, format="json")
        self.assertEqual(moved.status_code, status.HTTP_200_OK)
        self.assertEqual(N.objects.filter(event=N.EVENT_DEPARTMENT_CLOSING, user=self.citizen).count(), 2)
        with self.captureOnCommitCallbacks(execute=True):
            self.client.delete(self.url)
        self.department.refresh_from_db()
        self.assertEqual(self.department.status, Department.STATUS_ACTIVE)
        self.assertEqual(DepartmentClosure.objects.get().status, DepartmentClosure.STATUS_CANCELLED)
        self.assertTrue(N.objects.filter(event=N.EVENT_CLOSURE_CANCELLED, user=self.employee).exists())


class ClosureRunTests(ClosureTestCase):
    """The scheduled job: reminders before the deadline, the alert after it, the completion."""

    def run_job(self, now=None):
        with self.captureOnCommitCallbacks(execute=True):
            return DepartmentClosureService.run(now=now)

    def test_reminders_as_the_deadline_nears(self):
        self.schedule(days=10)
        self.assertEqual(self.run_job()["reminded"], 0)
        closure = DepartmentClosure.objects.get()
        self.assertEqual(self.run_job(now=closure.deadline - timedelta(hours=2))["reminded"], 1)
        self.assertTrue(N.objects.filter(event=N.EVENT_CLOSURE_REMINDER, user=self.citizen).exists())

    def test_a_passed_deadline_with_open_requests_alerts_the_administrator_once(self):
        self.schedule()
        closure = DepartmentClosure.objects.get()
        later = closure.deadline + timedelta(hours=1)
        self.assertEqual(self.run_job(now=later)["overdue"], 1)
        self.assertEqual(self.run_job(now=later)["overdue"], 0)
        self.assertTrue(N.objects.filter(event=N.EVENT_CLOSURE_REMINDER, user=self.admin).exists())

    def test_the_last_closed_request_completes_the_closure_and_moves_the_staff(self):
        self.schedule()
        Request.objects.filter(id=self.open.id).update(status=Request.STATUS_COMPLETED, closed_at=timezone.now())
        self.assertEqual(self.run_job()["completed"], 1)
        self.department.refresh_from_db()
        self.assertEqual(self.department.status, Department.STATUS_ARCHIVED)
        moved = User.objects.filter(id__in=[self.manager.id, self.employee.id])
        self.assertEqual(set(moved.values_list("department_id", flat=True)), {self.finance.id})
        self.assertTrue(N.objects.filter(event=N.EVENT_DEPARTMENT_CLOSED, user=self.admin).exists())

    def test_without_a_destination_the_staff_are_deactivated(self):
        self.schedule(staff_destination_id=None)
        Request.objects.filter(id=self.open.id).update(status=Request.STATUS_COMPLETED, closed_at=timezone.now())
        self.run_job()
        self.assertEqual(User.objects.get(id=self.employee.id).status, ACCOUNT_DISABLED)
        manager = User.objects.get(id=self.manager.id)
        self.assertEqual((manager.status, manager.department_id), (ACCOUNT_DISABLED, None))
        self.assertEqual(User.objects.get(id=self.admin.id).status, ACCOUNT_ACTIVE)


class NoticeAndCatalogTests(ClosureTestCase):
    """The professor's note 5: a citizen looking for a familiar procedure finds where to go."""

    def notice(self, **fields):
        url = reverse("departments-notice", args=[self.department.id])
        return self.client.put(url, {**NOTICE, "redirect_department_id": self.finance.id, **fields}, format="json")

    def suspend(self):
        self.client.patch(reverse("departments-status", args=[self.department.id]), {"status": "SUSPENDED"})

    def test_a_guide_notice_keeps_the_services_readable_but_not_applicable(self):
        self.suspend()
        self.assertEqual(self.notice().status_code, status.HTTP_200_OK)
        catalog = APIClient().get(reverse("catalog-list"), {"search": "Lease"}).json()["data"]["services"]
        self.assertEqual(len(catalog), 1)
        self.assertFalse(catalog[0]["available"])
        self.assertEqual(catalog[0]["department_notice"]["redirect_department"]["name"], "Finance")
        detail = APIClient().get(reverse("catalog-detail", args=[self.service.id])).json()["data"]
        self.assertEqual(detail["apply"], "DEPARTMENT_UNAVAILABLE")
        departments = APIClient().get(reverse("catalog-departments")).json()["data"]["departments"]
        municipality = next(row for row in departments if row["id"] == self.department.id)
        self.assertEqual((municipality["available"], municipality["notice"]["kind"]), (False, "MERGED"))

    def test_a_hidden_notice_hides_the_services_and_still_explains(self):
        self.suspend()
        self.notice(catalog_mode="HIDDEN", kind="MAINTENANCE", redirect_department_id=None)
        self.assertEqual(APIClient().get(reverse("catalog-list"), {"search": "Lease"}).json()["data"]["services"], [])
        response = APIClient().get(reverse("catalog-detail", args=[self.service.id]))
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(error_code(response), "department_unavailable")
        self.assertEqual(response.json()["error"]["details"]["notice"]["kind"], "MAINTENANCE")
        page = APIClient().get(reverse("catalog-department", args=[self.department.id])).json()["data"]
        self.assertEqual((page["department"]["notice"]["kind"], page["services"]), ("MAINTENANCE", []))

    def test_an_active_department_shows_no_notice_and_an_expired_one_disappears(self):
        self.notice()
        catalog = APIClient().get(reverse("catalog-list")).json()["data"]["services"]
        self.assertTrue(all(row["available"] and row["department_notice"] is None for row in catalog))
        self.suspend()
        DepartmentNotice.objects.update(show_until=timezone.localdate() - timedelta(days=1))
        self.assertEqual(APIClient().get(reverse("catalog-list")).json()["data"]["services"], [])

    def test_a_department_with_a_notice_is_archived_rather_than_deleted(self):
        Request.objects.filter(id=self.open.id).delete()
        User.objects.filter(department=self.department).update(status=ACCOUNT_DISABLED)
        self.suspend()
        self.notice()
        url = reverse("departments-detail", args=[self.department.id])
        deleted = self.client.delete(url, {"confirm_name": "Municipality"}, format="json")
        self.assertEqual(error_code(deleted), "department_has_notice")
        archived = self.client.post(reverse("departments-archive", args=[self.department.id]))
        self.assertEqual(archived.status_code, status.HTTP_200_OK)
        departments = APIClient().get(reverse("catalog-departments")).json()["data"]["departments"]
        self.assertIn(self.department.id, [row["id"] for row in departments])

    def test_notice_validation(self):
        response = self.notice(message="short", redirect_department_id=self.department.id)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertLessEqual({"message", "redirect_department_id"}, set(response.json()["error"]["details"]))

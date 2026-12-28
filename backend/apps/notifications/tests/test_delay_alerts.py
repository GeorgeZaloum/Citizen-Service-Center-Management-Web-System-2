from datetime import datetime
from zoneinfo import ZoneInfo

from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.tests.helpers import logged_in_client, make_department, make_user
from apps.audit.models import ActivityLog
from apps.notifications.models import DelayAlertPolicy, Notification
from apps.notifications.services import DelayAlertService
from apps.requests.models import DELAY_DUE_SOON, DELAY_ESCALATED, DELAY_OVERDUE, Request
from apps.requests.tests.helpers import make_request
from apps.services.tests.helpers import make_service
from shared.constants import ROLE_CITIZEN, ROLE_DEPT_MANAGER, ROLE_EMPLOYEE, ROLE_SYSTEM_ADMIN

N = Notification
DAMASCUS = ZoneInfo("Asia/Damascus")
# Wednesday 4 November 2026 at noon; the center works Sunday – Thursday, 08:00 – 15:00.
NOON_WEDNESDAY = datetime(2026, 11, 4, 12, 0, tzinfo=DAMASCUS)


def moment(day, hour, minute=0):
    return datetime(2026, 11, day, hour, minute, tzinfo=DAMASCUS)


class DelayLadderTests(APITestCase):
    """The professor's note 3: the late employee, their department's manager, and the System Administrator."""

    def setUp(self):
        department = make_department()
        self.employee = make_user(ROLE_EMPLOYEE, department=department)
        self.manager = make_user(ROLE_DEPT_MANAGER, department=department)
        self.admin = make_user(ROLE_SYSTEM_ADMIN)
        self.request = make_request(make_service(department), make_user(ROLE_CITIZEN), assigned_to=self.employee)

    def due(self, when, **fields):
        Request.objects.filter(id=self.request.id).update(due_at=when, **fields)

    def run_at(self, now):
        with self.captureOnCommitCallbacks(execute=True):
            return DelayAlertService.run(now=now)

    def recipients(self, event):
        return set(N.objects.filter(event=event).values_list("user_id", flat=True))

    def test_due_soon_warns_the_employee_only(self):
        self.due(moment(4, 14))
        self.assertEqual(self.run_at(NOON_WEDNESDAY), 1)
        self.assertEqual(self.recipients(N.EVENT_REQUEST_DUE_SOON), {self.employee.id})
        self.request.refresh_from_db()
        self.assertEqual(self.request.delay_level, DELAY_DUE_SOON)

    def test_overdue_alerts_the_employee_and_the_manager(self):
        self.due(moment(4, 10))
        self.run_at(NOON_WEDNESDAY)
        self.assertEqual(self.recipients(N.EVENT_REQUEST_OVERDUE), {self.employee.id, self.manager.id})
        self.assertFalse(N.objects.filter(user=self.admin).exists())

    def test_late_beyond_the_policy_reaches_the_system_administrator(self):
        self.due(moment(1, 12))  # Sunday noon: three working days late on Wednesday noon
        self.run_at(NOON_WEDNESDAY)
        self.assertEqual(self.recipients(N.EVENT_REQUEST_ESCALATED), {self.employee.id, self.manager.id, self.admin.id})
        body = N.objects.get(event=N.EVENT_REQUEST_ESCALATED, user=self.admin).body
        self.assertIn("3 أيام عمل", body)
        log = ActivityLog.objects.get(action=ActivityLog.ACTION_REQUEST_DELAY_ALERTED)
        self.assertEqual(log.new_value["level"], DELAY_ESCALATED)

    def test_the_ladder_climbs_one_step_at_a_time_and_never_repeats_a_step(self):
        self.due(moment(4, 14))
        self.run_at(NOON_WEDNESDAY)
        self.assertEqual(self.run_at(NOON_WEDNESDAY), 0)
        self.run_at(moment(4, 14, 30))
        self.request.refresh_from_db()
        self.assertEqual((self.request.delay_level, self.request.delay_alert_count), (DELAY_OVERDUE, 2))

    def test_a_weekend_adds_no_lateness(self):
        self.due(moment(5, 14))  # Thursday 14:00
        self.run_at(moment(7, 12))  # Saturday noon: one working hour late, not a day
        self.request.refresh_from_db()
        self.assertEqual(self.request.delay_level, DELAY_OVERDUE)

    def test_reminders_follow_the_policy_and_spare_the_administrator(self):
        DelayAlertPolicy.objects.create(escalate_after_hours=500, repeat_every_hours=7)
        self.due(moment(4, 10))
        self.run_at(NOON_WEDNESDAY)
        self.assertEqual(self.run_at(moment(4, 14)), 0)
        self.assertEqual(self.run_at(moment(5, 12)), 1)
        self.assertEqual(N.objects.filter(event=N.EVENT_REQUEST_OVERDUE).count(), 4)
        self.assertFalse(N.objects.filter(user=self.admin).exists())

    def test_a_request_waiting_for_the_citizen_is_never_alerted(self):
        self.due(moment(1, 12), status=Request.STATUS_AWAITING_DOCUMENTS, sla_paused_at=moment(1, 9))
        self.assertEqual(self.run_at(NOON_WEDNESDAY), 0)

    def test_an_unpaid_request_has_no_running_clock(self):
        self.due(None)
        self.assertEqual(self.run_at(NOON_WEDNESDAY), 0)


class DelayPolicyApiTests(APITestCase):
    def setUp(self):
        self.url = reverse("notifications-delay-policy")
        self.admin = logged_in_client(make_user(ROLE_SYSTEM_ADMIN))

    def test_the_administrator_tunes_the_ladder_and_it_is_recorded(self):
        self.assertEqual(self.admin.get(self.url).json()["data"]["policy"]["escalate_after_hours"], 7)
        data = {"due_soon_hours": 3, "escalate_after_hours": 14, "repeat_every_hours": 0}
        response = self.admin.put(self.url, data, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(DelayAlertPolicy.objects.get().escalate_after_hours, 14)
        self.assertTrue(ActivityLog.objects.filter(action=ActivityLog.ACTION_DELAY_POLICY_UPDATED).exists())

    def test_nobody_else_sees_it(self):
        manager = logged_in_client(make_user(ROLE_DEPT_MANAGER, department=make_department()))
        self.assertEqual(manager.get(self.url).status_code, status.HTTP_403_FORBIDDEN)

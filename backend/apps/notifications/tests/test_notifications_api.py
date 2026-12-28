from datetime import datetime, time, timedelta
from email.header import decode_header, make_header
from io import StringIO
from unittest.mock import patch

from django.core import mail
from django.core.mail import get_connection
from django.core.management import call_command
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.tests.helpers import error_code, logged_in_client, make_department, make_user
from apps.audit.models import ActivityLog
from apps.center_settings.models import IntegrationSettings
from apps.center_settings.services import WorkingCalendarService
from apps.notifications.models import DelayAlertPolicy, Notification, NotificationTemplate
from apps.requests.models import Request
from apps.requests.services import RequestAssignmentService, RequestDecisionService, RequestSubmissionService
from apps.requests.tests.helpers import make_request, pdf_file
from apps.services.tests.helpers import make_service
from shared.constants import ROLE_CITIZEN, ROLE_DEPT_MANAGER, ROLE_EMPLOYEE, ROLE_SYSTEM_ADMIN
from shared.exceptions import ValidationFailed

N = Notification


def configure_mail():
    IntegrationSettings(smtp_host="smtp.test", smtp_port=587, smtp_from_email="center@test.sy").save()


class NotificationTestCase(APITestCase):
    def setUp(self):
        self.department = make_department("Municipality")
        self.employee = make_user(ROLE_EMPLOYEE, department=self.department, full_name="Samer Haddad")
        self.manager = make_user(ROLE_DEPT_MANAGER, department=self.department)
        self.admin = make_user(ROLE_SYSTEM_ADMIN)
        self.citizen = make_user(ROLE_CITIZEN, full_name="Rana Khoury", email="rana@test.sy")
        self.service = make_service(self.department, name="Rental Contract", completion_days=2)
        self.request = make_request(self.service, self.citizen, status=Request.STATUS_NEW)

    def do(self, operation):
        """Runs an operation and its after-commit notifications, as a real request does."""
        with self.captureOnCommitCallbacks(execute=True):
            return operation()

    def notice(self, event):
        return Notification.objects.get(user=self.citizen, event=event)


class SendEmailNotificationTests(NotificationTestCase):
    """UC-51 Send Request Email Notification."""

    def setUp(self):
        super().setUp()
        configure_mail()

    def assert_sent(self, event, *contains):
        notification = self.notice(event)
        self.assertEqual(notification.email_status, N.EMAIL_SENT)
        message = mail.outbox[-1]
        self.assertEqual((message.to, message.from_email), (["rana@test.sy"], "center@test.sy"))
        for text in contains:
            self.assertIn(text, message.subject + message.body)

    def test_submitting_sends_the_reference_number(self):
        draft = make_request(self.service, self.citizen, status=Request.STATUS_NEW)
        Request.objects.filter(id=draft.id).update(status=Request.STATUS_DRAFT, reference_number=None)
        draft.refresh_from_db()
        with patch.object(RequestSubmissionService, "_ensure_complete"):
            self.do(lambda: RequestSubmissionService.submit(citizen=self.citizen, request=draft))
        draft.refresh_from_db()
        self.assert_sent(N.EVENT_REQUEST_SUBMITTED, draft.reference_number, "Rental Contract", "Rana Khoury")

    def test_taking_sends_the_new_status(self):
        self.do(lambda: RequestAssignmentService.take(actor=self.employee, request_id=self.request.id))
        self.assert_sent(N.EVENT_REQUEST_TAKEN, self.request.reference_number, "قيد المعالجة")

    def test_decisions_send_their_reason(self):
        held = make_request(self.service, self.citizen, assigned_to=self.employee)
        self.do(
            lambda: RequestDecisionService.request_documents(
                actor=self.employee,
                request=held,
                items=[{"name": "Lease", "description": ""}],
                reason="The copy is not clear.",
            )
        )
        self.assert_sent(N.EVENT_DOCUMENTS_REQUESTED, "The copy is not clear.")
        self.do(
            lambda: RequestDecisionService.reject(actor=self.employee, request=held, reason="The contract has expired.")
        )
        self.assert_sent(N.EVENT_REQUEST_REJECTED, "The contract has expired.")

    def test_completing_notifies_the_citizen(self):
        held = make_request(self.service, self.citizen, assigned_to=self.employee)
        day = WorkingCalendarService.next_working_day()
        tomorrow = timezone.make_aware(datetime.combine(day, time(10, 0)))
        self.do(lambda: RequestDecisionService.complete(actor=self.employee, request=held, appointment_at=tomorrow))
        self.assert_sent(N.EVENT_REQUEST_COMPLETED, held.reference_number)

    def test_cancelling_notifies_the_citizen(self):
        self.do(
            lambda: RequestSubmissionService.cancel(citizen=self.citizen, request=self.request, reason="Not needed.")
        )
        self.assert_sent(N.EVENT_REQUEST_CANCELLED, self.request.reference_number)

    def test_providing_documents_sends_nothing_because_the_citizen_did_it(self):
        held = make_request(self.service, self.citizen, assigned_to=self.employee)
        RequestDecisionService.request_documents(
            actor=self.employee,
            request=held,
            items=[{"name": "Lease", "description": ""}],
            reason="The copy is not clear.",
        )
        asked = held.document_requests.get()
        RequestSubmissionService.upload_requested_document(
            request=held, document_request_id=asked.id, item_index=0, file=pdf_file()
        )
        self.do(
            lambda: RequestSubmissionService.provide_documents(
                citizen=self.citizen, request=held, document_request_id=asked.id
            )
        )
        held.refresh_from_db()
        self.assertEqual(held.status, Request.STATUS_IN_PROGRESS)
        self.assertEqual(mail.outbox, [])

    def test_a_failed_operation_sends_nothing(self):
        held = make_request(self.service, self.citizen, assigned_to=self.employee)
        with self.assertRaises(ValidationFailed), self.captureOnCommitCallbacks(execute=True):
            RequestDecisionService.reject(actor=self.employee, request=held, reason="short")
        self.assertEqual(mail.outbox, [])
        self.assertFalse(Notification.objects.filter(request=held).exists())


class DeliveryFailureTests(NotificationTestCase):
    """UC-51 2a A mail failure never cancels the operation."""

    def assert_failed_but_done(self, reason):
        self.request.refresh_from_db()
        self.assertEqual(self.request.status, Request.STATUS_IN_PROGRESS)
        notification = self.notice(N.EVENT_REQUEST_TAKEN)
        self.assertEqual(notification.email_status, N.EMAIL_FAILED)
        self.assertIn(reason, notification.email_error)
        entry = ActivityLog.objects.get(action=ActivityLog.ACTION_NOTIFICATION_EMAIL_FAILED)
        self.assertEqual(entry.entity_id, notification.id)

    def test_2a_the_mail_server_is_not_configured(self):
        self.do(lambda: RequestAssignmentService.take(actor=self.employee, request_id=self.request.id))
        self.assert_failed_but_done("not configured")

    def test_2a_the_mail_server_cannot_be_reached(self):
        configure_mail()
        with patch("django.core.mail.backends.locmem.EmailBackend.send_messages", side_effect=OSError("unreachable")):
            self.do(lambda: RequestAssignmentService.take(actor=self.employee, request_id=self.request.id))
        self.assert_failed_but_done("unreachable")


class InSystemNotificationTests(NotificationTestCase):
    """UC-52 View In-System Notifications."""

    def setUp(self):
        super().setUp()
        self.client = logged_in_client(self.citizen)
        self.first = N.objects.create(
            user=self.citizen, request=self.request, event=N.EVENT_REQUEST_TAKEN, title="A", body="a"
        )
        self.second = N.objects.create(
            user=self.citizen, request=self.request, event=N.EVENT_REQUEST_COMPLETED, title="B", body="b"
        )
        N.objects.create(user=self.manager, event=N.EVENT_REQUEST_OVERDUE, title="Other", body="other")

    def test_only_mine_newest_first_with_the_unread_count(self):
        data = self.client.get(reverse("notifications-list")).json()["data"]
        self.assertEqual([row["id"] for row in data["notifications"]], [self.second.id, self.first.id])
        self.assertEqual(data["unread_count"], 2)
        self.assertFalse(data["notifications"][0]["is_read"])
        self.assertNotIn("email_status", data["notifications"][0])
        self.assertEqual(self.client.get(reverse("notifications-unread-count")).json()["data"]["unread_count"], 2)

    def test_2a_no_notifications(self):
        data = logged_in_client(self.admin).get(reverse("notifications-list")).json()["data"]
        self.assertEqual((data["notifications"], data["unread_count"]), ([], 0))

    def test_opening_marks_it_read_and_gives_the_request(self):
        opened = self.client.post(reverse("notifications-open", args=[self.first.id])).json()["data"]["opened"]
        self.assertTrue(opened["notification"]["is_read"])
        self.assertEqual(opened["unread_count"], 1)
        self.assertEqual(opened["request"]["id"], self.request.id)
        self.assertIsNone(opened["request"]["assigned_to_name"])

    def test_3a_mark_all_as_read(self):
        data = self.client.post(reverse("notifications-read-all")).json()["data"]
        self.assertEqual(data["unread_count"], 0)
        self.assertFalse(N.objects.filter(user=self.citizen, read_at__isnull=True).exists())
        self.assertTrue(N.objects.filter(user=self.manager, read_at__isnull=True).exists())

    def test_4a_a_request_out_of_scope_is_not_available(self):
        other_department = make_department("Traffic")
        notice = N.objects.create(
            user=self.employee, request=self.request, event=N.EVENT_REQUEST_REASSIGNED, title="T", body="b"
        )
        self.employee.department = other_department
        self.employee.save()
        response = logged_in_client(self.employee).post(reverse("notifications-open", args=[notice.id]))
        opened = response.json()["data"]["opened"]
        self.assertTrue(opened["notification"]["is_read"])
        self.assertIsNone(opened["request"])

    def test_another_users_notification_is_not_found(self):
        foreign = N.objects.get(user=self.manager)
        self.assertEqual(self.client.post(reverse("notifications-open", args=[foreign.id])).status_code, 404)
        foreign.refresh_from_db()
        self.assertIsNone(foreign.read_at)

    def test_login_is_required(self):
        self.client.logout()
        self.assertEqual(self.client.get(reverse("notifications-list")).status_code, status.HTTP_401_UNAUTHORIZED)


class OverdueAlertTests(NotificationTestCase):
    """UC-53 View Overdue Request Alert, and FR-NTF-04's scheduled check: the "overdue" step of the
    delay ladder (the escalation to the System Administrator is tested in test_delay_alerts)."""

    def setUp(self):
        super().setUp()
        configure_mail()
        DelayAlertPolicy.objects.create(escalate_after_hours=500, repeat_every_hours=0)
        self.held = make_request(self.service, self.citizen, assigned_to=self.employee)
        Request.objects.filter(id=self.held.id).update(due_at=timezone.now() - timedelta(days=3))
        self.held.refresh_from_db()

    def run_check(self):
        out = StringIO()
        with self.captureOnCommitCallbacks(execute=True):
            call_command("send_overdue_alerts", stdout=out)
        return out.getvalue()

    def test_the_employee_and_the_managers_are_alerted_by_email_and_inside_the_system(self):
        self.assertIn("sent 1", self.run_check())
        alerts = N.objects.filter(event=N.EVENT_REQUEST_OVERDUE, request=self.held)
        self.assertEqual(set(alerts.values_list("user_id", flat=True)), {self.employee.id, self.manager.id})
        self.assertEqual({message.to[0] for message in mail.outbox}, {self.employee.email, self.manager.email})
        self.assertEqual({alert.email_status for alert in alerts}, {N.EMAIL_SENT})

    def test_each_request_is_alerted_once(self):
        self.run_check()
        self.assertIn("sent 0", self.run_check())
        self.assertEqual(N.objects.filter(event=N.EVENT_REQUEST_OVERDUE).count(), 2)

    def test_requests_not_due_or_closed_are_not_alerted(self):
        Request.objects.filter(id=self.held.id).update(status=Request.STATUS_COMPLETED)
        self.assertIn("sent 0", self.run_check())
        self.assertFalse(Notification.objects.filter(event=N.EVENT_REQUEST_OVERDUE).exists())

    def test_an_unassigned_request_alerts_the_managers(self):
        Request.objects.filter(id=self.held.id).update(assigned_to=None)
        self.run_check()
        alert = N.objects.get(event=N.EVENT_REQUEST_OVERDUE)
        self.assertEqual(alert.user_id, self.manager.id)

    def test_opening_the_alert_shows_how_late_the_request_is(self):
        self.run_check()
        alert = N.objects.get(event=N.EVENT_REQUEST_OVERDUE, user=self.employee)
        opened = (
            logged_in_client(self.employee)
            .post(reverse("notifications-open", args=[alert.id]))
            .json()["data"]["opened"]
        )
        self.assertEqual(opened["request"]["reference_number"], self.held.reference_number)
        self.assertEqual(opened["request"]["days_overdue"], 3)
        self.assertEqual(opened["request"]["assigned_to_name"], "Samer Haddad")
        self.assertTrue(opened["request"]["is_open"])

    def test_2a_a_request_closed_after_the_alert_shows_its_final_status(self):
        self.run_check()
        Request.objects.filter(id=self.held.id).update(status=Request.STATUS_COMPLETED)
        alert = N.objects.get(event=N.EVENT_REQUEST_OVERDUE, user=self.manager)
        opened = (
            logged_in_client(self.manager).post(reverse("notifications-open", args=[alert.id])).json()["data"]["opened"]
        )
        self.assertEqual((opened["request"]["status"], opened["request"]["is_open"]), (Request.STATUS_COMPLETED, False))
        self.assertEqual(opened["request"]["days_overdue"], 0)


class NotificationTemplateTests(NotificationTestCase):
    """UC-54 Edit Notification Templates."""

    def setUp(self):
        super().setUp()
        self.client = logged_in_client(self.admin)
        self.url = reverse("notification-template", args=[N.EVENT_REQUEST_TAKEN])

    def save(self, subject="Update on {reference_number}", body="Hello {citizen_name}: {status}"):
        return self.client.put(self.url, {"subject": subject, "body": body}, format="json")

    def test_every_email_event_is_listed_with_its_placeholders(self):
        templates = self.client.get(reverse("notification-templates")).json()["data"]["templates"]
        # Seven request events, since Sprint 5 the outcome of a complaint (FR-CMP-05), and since the
        # professor's notes the delay ladder (2), the department closure (5) and the monthly archive (2).
        self.assertEqual(len(templates), 17)
        taken = next(row for row in templates if row["event"] == N.EVENT_REQUEST_TAKEN)
        self.assertIn("citizen_name", taken["allowed_placeholders"])
        self.assertTrue(taken["is_default"])
        closed = next(row for row in templates if row["event"] == N.EVENT_COMPLAINT_CLOSED)
        self.assertIn("action", closed["allowed_placeholders"])

    def test_saving_applies_to_new_emails_with_a_preview_and_the_old_and_new_text_logged(self):
        response = self.save()
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        template = response.json()["data"]["template"]
        self.assertFalse(template["is_default"])
        self.assertNotIn("{", template["preview"]["subject"])
        entry = ActivityLog.objects.get(action=ActivityLog.ACTION_NOTIFICATION_TEMPLATE_UPDATED)
        self.assertEqual(entry.new_value["subject"], "Update on {reference_number}")
        self.assertIn("{reference_number}", entry.old_value["subject"])
        configure_mail()
        self.do(lambda: RequestAssignmentService.take(actor=self.employee, request_id=self.request.id))
        self.assertEqual(mail.outbox[-1].subject, f"Update on {self.request.reference_number}")

    def test_3a_restoring_the_default(self):
        self.save()
        response = self.client.post(reverse("notification-template-restore", args=[N.EVENT_REQUEST_TAKEN]))
        self.assertTrue(response.json()["data"]["template"]["is_default"])
        self.assertFalse(NotificationTemplate.objects.exists())
        self.assertEqual(ActivityLog.objects.filter(action=ActivityLog.ACTION_NOTIFICATION_TEMPLATE_UPDATED).count(), 2)

    def test_4a_missing_too_long_or_unknown_placeholders_are_refused(self):
        for data in (
            {"subject": "", "body": "x"},
            {"subject": "x", "body": ""},
            {"subject": "x" * 201, "body": "x"},
            {"subject": "two\nlines", "body": "x"},
            {"subject": "x", "body": "{password}"},
            {"subject": "{secret}", "body": "x"},
            {"subject": "x", "body": "{recipient_name}"},
        ):
            response = self.client.put(self.url, data, format="json")
            self.assertEqual((response.status_code, error_code(response)), (400, "invalid_notification_template"), data)
        self.assertFalse(NotificationTemplate.objects.exists())

    def test_values_are_not_read_as_placeholders(self):
        configure_mail()
        self.citizen.full_name = "{reason}"
        self.citizen.save()
        self.do(lambda: RequestAssignmentService.take(actor=self.employee, request_id=self.request.id))
        self.assertIn("{reason}", mail.outbox[-1].body)

    def test_an_unknown_event_is_not_found_and_only_the_administrator_edits(self):
        self.assertEqual(self.client.get(reverse("notification-template", args=["NOPE"])).status_code, 404)
        for user in (self.manager, self.employee, self.citizen):
            client = logged_in_client(user)
            self.assertEqual(client.get(self.url).status_code, status.HTTP_403_FORBIDDEN)
            self.assertEqual(client.put(self.url, {"subject": "x", "body": "y"}, format="json").status_code, 403)


class TestEmailTests(APITestCase):
    """FR-SET-03 The administrator checks the saved mail server with one test email."""

    url = reverse("notifications-test-email")

    def setUp(self):
        self.client = logged_in_client(make_user(ROLE_SYSTEM_ADMIN))

    def test_the_test_email_goes_out_with_the_sender_name(self):
        IntegrationSettings(
            smtp_host="smtp.test", smtp_from_email="center@test.sy", smtp_from_name="مركز خدمات المواطنين"
        ).save()
        response = self.client.post(self.url, {"to": "admin@test.sy"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        message = mail.outbox[-1]
        self.assertEqual(message.to, ["admin@test.sy"])
        self.assertEqual(str(make_header(decode_header(message.from_email))), "مركز خدمات المواطنين <center@test.sy>")

    def test_an_empty_user_name_logs_in_with_the_sender_address(self):
        IntegrationSettings(smtp_host="smtp.test", smtp_from_email="center@test.sy").save()
        with patch("apps.notifications.clients.mail_sender.get_connection", wraps=get_connection) as connect:
            self.client.post(self.url, {"to": "admin@test.sy"}, format="json")
        self.assertEqual(connect.call_args.kwargs["username"], "center@test.sy")

    def test_a_failure_is_reported_with_its_reason(self):
        response = self.client.post(self.url, {"to": "admin@test.sy"}, format="json")
        self.assertEqual((response.status_code, error_code(response)), (502, "test_email_failed"))
        self.assertIn("not configured", response.json()["error"]["details"]["reason"])

    def test_only_the_administrator_sends_a_test_and_the_address_is_checked(self):
        self.assertEqual(self.client.post(self.url, {"to": "not-an-email"}, format="json").status_code, 400)
        client = logged_in_client(make_user(ROLE_CITIZEN))
        self.assertEqual(client.post(self.url, {"to": "a@test.sy"}, format="json").status_code, 403)

    def test_templates_carry_sample_values_for_a_live_preview(self):
        template = self.client.get(reverse("notification-templates")).json()["data"]["templates"][0]
        self.assertEqual(set(template["sample_values"]), set(template["allowed_placeholders"]))

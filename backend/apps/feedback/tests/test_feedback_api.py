from django.core import mail
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.tests.helpers import error_code, logged_in_client, make_department, make_user
from apps.audit.models import ActivityLog
from apps.center_settings.models import IntegrationSettings
from apps.feedback.models import Complaint, Rating
from apps.notifications.models import Notification
from apps.requests.models import Request
from apps.requests.tests.helpers import make_request
from apps.services.tests.helpers import make_service
from shared.constants import ROLE_CITIZEN, ROLE_DEPT_MANAGER, ROLE_EMPLOYEE, ROLE_SYSTEM_ADMIN

from .helpers import completed_request

C = Complaint
LONG_TEXT = "The employee did not answer my calls for a week."


class FeedbackTestCase(APITestCase):
    def setUp(self):
        self.department = make_department("Civil Registry")
        self.employee = make_user(ROLE_EMPLOYEE, department=self.department, full_name="Samer Haddad")
        self.manager = make_user(ROLE_DEPT_MANAGER, department=self.department, full_name="Lina Saleh")
        self.admin = make_user(ROLE_SYSTEM_ADMIN)
        self.citizen = make_user(ROLE_CITIZEN, full_name="Rana Khoury", email="rana@test.sy")
        self.other_citizen = make_user(ROLE_CITIZEN)
        self.service = make_service(self.department, name="Family Statement")
        self.completed = completed_request(self.service, self.citizen, self.employee)
        self.held = make_request(self.service, self.citizen, assigned_to=self.employee)
        self.citizen_client = logged_in_client(self.citizen)

    def unauthorized_entries(self, entity_type):
        return ActivityLog.objects.filter(action=ActivityLog.ACTION_UNAUTHORIZED_ACCESS, entity_type=entity_type)

    def complain(self, request=None, subject=C.SUBJECT_EMPLOYEE, text=LONG_TEXT, client=None):
        request = request or self.held
        return (client or self.citizen_client).post(
            reverse("my-complaints"),
            {"request_id": request.id, "subject_type": subject, "text": text},
            format="json",
        )


class RateServiceTests(FeedbackTestCase):
    """UC-55 Rate Service and Employee."""

    def rate(self, request=None, service_score=4, employee_score=5, comment="Quick and clear."):
        request = request or self.completed
        return self.citizen_client.post(
            reverse("my-rating", args=[request.id]),
            {"service_score": service_score, "employee_score": employee_score, "comment": comment},
            format="json",
        )

    def test_the_form_is_offered_on_a_completed_request_without_the_employee_name(self):
        response = self.citizen_client.get(reverse("my-rating", args=[self.completed.id]))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        state = response.json()["data"]["rating_state"]
        self.assertEqual(state, {"available": True, "rating": None})
        detail = self.citizen_client.get(reverse("my-requests-detail", args=[self.completed.id])).json()["data"]
        self.assertIn("RATE", detail["request"]["actions"])
        self.assertNotIn("Samer", str(detail))

    def test_rating_saves_one_rating_linked_to_the_service_and_employee_and_logs_it(self):
        response = self.rate()
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        rating = Rating.objects.get(request=self.completed)
        self.assertEqual((rating.service_score, rating.employee_score), (4, 5))
        self.assertEqual((rating.employee, rating.service), (self.employee, self.service))
        state = response.json()["data"]["rating_state"]
        self.assertFalse(state["available"])
        self.assertEqual(state["rating"]["comment"], "Quick and clear.")
        entry = ActivityLog.objects.get(action=ActivityLog.ACTION_RATING_SUBMITTED)
        self.assertEqual((entry.user, entry.department_id), (self.citizen, self.department.id))
        detail = self.citizen_client.get(reverse("my-requests-detail", args=[self.completed.id])).json()["data"]
        self.assertNotIn("RATE", detail["request"]["actions"])

    def test_2a_a_request_that_is_not_completed_cannot_be_rated(self):
        response = self.rate(self.held)
        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(error_code(response), "rating_not_available")
        self.assertFalse(Rating.objects.exists())

    def test_2a_another_citizens_request_looks_not_found_and_is_recorded(self):
        other = completed_request(self.service, self.other_citizen, self.employee)
        response = self.rate(other)
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(self.unauthorized_entries("request").filter(entity_id=other.id).exists())

    def test_2b_4b_a_second_rating_keeps_the_first_unchanged(self):
        self.rate()
        response = self.rate(service_score=1, employee_score=1, comment="Changed my mind")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.json()["data"]["rating_state"]["rating"]["service_score"], 4)
        self.assertEqual(Rating.objects.count(), 1)
        self.assertEqual(Rating.objects.get().service_score, 4)

    def test_4a_scores_outside_1_to_5_or_a_long_comment_are_refused(self):
        response = self.rate(service_score=6, employee_score=0, comment="x" * 501)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(error_code(response), "invalid_rating")
        details = response.json()["error"]["details"]
        self.assertTrue({"service_score", "employee_score", "comment"} <= set(details))
        self.assertFalse(Rating.objects.exists())

    def test_a_rating_cannot_be_changed_or_deleted_through_the_api(self):
        self.rate()
        url = reverse("my-rating", args=[self.completed.id])
        for method in (self.citizen_client.put, self.citizen_client.patch, self.citizen_client.delete):
            self.assertEqual(method(url, {}, format="json").status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

    def test_staff_cannot_rate(self):
        response = logged_in_client(self.employee).post(
            reverse("my-rating", args=[self.completed.id]), {"service_score": 5, "employee_score": 5}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)


class SubmitComplaintTests(FeedbackTestCase):
    """UC-56 Submit Complaint."""

    def test_the_options_offer_the_subjects_by_role(self):
        response = self.citizen_client.get(reverse("my-complaint-options", args=[self.held.id]))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        subjects = {s["subject_type"]: s["available"] for s in response.json()["data"]["options"]["subjects"]}
        self.assertEqual(subjects, {C.SUBJECT_EMPLOYEE: True, C.SUBJECT_DEPT_MANAGER: True})
        self.assertNotIn("Samer", response.content.decode())

    def test_the_employee_subject_needs_an_employee_who_held_the_request(self):
        new = make_request(self.service, self.citizen, status=Request.STATUS_NEW)
        options = self.citizen_client.get(reverse("my-complaint-options", args=[new.id])).json()["data"]["options"]
        subjects = {s["subject_type"]: s["available"] for s in options["subjects"]}
        self.assertFalse(subjects[C.SUBJECT_EMPLOYEE])
        response = self.complain(new)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("subject_type", response.json()["error"]["details"])

    def test_a_complaint_against_the_employee_goes_to_the_department_managers_hidden_from_the_employee(self):
        response = self.complain()
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        complaint = Complaint.objects.get()
        self.assertRegex(complaint.number, r"^CMP-\d{4}-\d{6}$")
        self.assertEqual(response.json()["data"]["complaint"]["number"], complaint.number)
        self.assertEqual(
            (complaint.status, complaint.routed_to, complaint.subject_user),
            (C.STATUS_OPEN, C.LEVEL_DEPT_MANAGER, self.employee),
        )
        received = Notification.objects.filter(event=Notification.EVENT_COMPLAINT_RECEIVED)
        self.assertEqual(list(received.values_list("user", flat=True)), [self.manager.id])
        entry = ActivityLog.objects.get(action=ActivityLog.ACTION_COMPLAINT_SUBMITTED)
        self.assertEqual(entry.new_value["routed_to"], C.LEVEL_DEPT_MANAGER)

    def test_a_complaint_against_the_manager_goes_to_the_system_administrator(self):
        self.complain(subject=C.SUBJECT_DEPT_MANAGER)
        complaint = Complaint.objects.get()
        self.assertEqual((complaint.routed_to, complaint.subject_user), (C.LEVEL_SYSTEM_ADMIN, None))
        received = Notification.objects.filter(event=Notification.EVENT_COMPLAINT_RECEIVED)
        self.assertEqual(list(received.values_list("user", flat=True)), [self.admin.id])

    def test_without_a_department_manager_a_complaint_against_the_employee_goes_to_the_administrator(self):
        alone = make_department("Traffic")
        employee = make_user(ROLE_EMPLOYEE, department=alone)
        request = make_request(make_service(alone), self.citizen, assigned_to=employee)
        self.assertEqual(self.complain(request).status_code, status.HTTP_201_CREATED)
        self.assertEqual(Complaint.objects.get().routed_to, C.LEVEL_SYSTEM_ADMIN)
        response = self.complain(request, subject=C.SUBJECT_DEPT_MANAGER)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_2a_a_draft_or_another_citizens_request_looks_not_found_and_is_recorded(self):
        draft = make_request(self.service, self.citizen, status=Request.STATUS_NEW)
        Request.objects.filter(id=draft.id).update(status=Request.STATUS_DRAFT, reference_number=None)
        other = make_request(self.service, self.other_citizen, assigned_to=self.employee)
        for request in (draft, other):
            self.assertEqual(self.complain(request).status_code, status.HTTP_404_NOT_FOUND)
            self.assertTrue(self.unauthorized_entries("request").filter(entity_id=request.id).exists())
        self.assertFalse(Complaint.objects.exists())

    def test_4a_the_text_must_be_20_to_2000_characters(self):
        for text in ("Too short", "x" * 2001):
            response = self.complain(text=text)
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertEqual(error_code(response), "invalid_complaint")
            self.assertIn("text", response.json()["error"]["details"])

    def test_4b_one_open_complaint_per_request_and_subject(self):
        self.complain()
        response = self.complain()
        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(error_code(response), "complaint_already_open")
        self.assertEqual(response.json()["error"]["details"]["number"], Complaint.objects.get().number)
        # Another subject on the same request is allowed.
        self.assertEqual(self.complain(subject=C.SUBJECT_DEPT_MANAGER).status_code, status.HTTP_201_CREATED)

    def test_after_closing_a_new_complaint_may_follow(self):
        self.complain()
        Complaint.objects.update(status=C.STATUS_CLOSED)
        self.assertEqual(self.complain().status_code, status.HTTP_201_CREATED)


class FollowMyComplaintsTests(FeedbackTestCase):
    """UC-57 Follow My Complaints."""

    def test_the_citizen_sees_only_their_complaints_newest_first_without_staff_names(self):
        self.complain()
        self.complain(subject=C.SUBJECT_DEPT_MANAGER)
        other_request = make_request(self.service, self.other_citizen, assigned_to=self.employee)
        self.complain(other_request, client=logged_in_client(self.other_citizen))
        rows = self.citizen_client.get(reverse("my-complaints")).json()["data"]["complaints"]
        self.assertEqual([r["subject_type"] for r in rows], [C.SUBJECT_DEPT_MANAGER, C.SUBJECT_EMPLOYEE])
        self.assertEqual(rows[0]["reference_number"], self.held.reference_number)
        self.assertNotIn("Samer", str(rows))

    def test_2a_no_complaints(self):
        response = self.citizen_client.get(reverse("my-complaints"))
        self.assertEqual(response.json()["data"]["complaints"], [])

    def test_the_closed_complaint_shows_the_action_but_not_who_closed_it(self):
        self.complain()
        complaint = Complaint.objects.get()
        Complaint.objects.update(
            status=C.STATUS_CLOSED, action_taken="We spoke with the employee.", handled_by=self.manager
        )
        data = self.citizen_client.get(reverse("my-complaint", args=[complaint.id])).json()["data"]["complaint"]
        self.assertEqual((data["status"], data["action_taken"]), (C.STATUS_CLOSED, "We spoke with the employee."))
        self.assertNotIn("Lina", str(data))

    def test_4a_another_citizens_complaint_looks_not_found_and_is_recorded(self):
        other_request = make_request(self.service, self.other_citizen, assigned_to=self.employee)
        self.complain(other_request, client=logged_in_client(self.other_citizen))
        complaint = Complaint.objects.get()
        response = self.citizen_client.get(reverse("my-complaint", args=[complaint.id]))
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(self.unauthorized_entries("complaint").filter(entity_id=complaint.id).exists())


class HandleComplaintTests(FeedbackTestCase):
    """UC-58 Handle Complaint."""

    def setUp(self):
        super().setUp()
        self.complain()
        self.complaint = Complaint.objects.get()
        self.manager_client = logged_in_client(self.manager)
        IntegrationSettings(smtp_host="smtp.test", smtp_port=587, smtp_from_email="center@test.sy").save()

    def close(self, action="We reviewed the request with the employee and sped it up.", client=None, complaint=None):
        complaint = complaint or self.complaint
        with self.captureOnCommitCallbacks(execute=True):
            return (client or self.manager_client).post(
                reverse("complaints-close", args=[complaint.id]), {"action": action}, format="json"
            )

    def test_opening_moves_it_to_in_review_with_the_request_history_and_the_rating(self):
        Rating.objects.create(
            request=self.completed,
            citizen=self.citizen,
            employee=self.employee,
            service=self.service,
            service_score=3,
            employee_score=2,
        )
        response = self.manager_client.post(reverse("complaints-open", args=[self.complaint.id]))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()["data"]["complaint"]
        self.assertEqual(data["status"], C.STATUS_IN_REVIEW)
        self.assertTrue(data["can_handle"])
        self.assertEqual(data["subject_name"], "Samer Haddad")
        self.assertEqual(data["request"]["reference_number"], self.held.reference_number)
        self.assertTrue(data["request"]["timeline"])
        self.assertTrue(ActivityLog.objects.filter(action=ActivityLog.ACTION_COMPLAINT_REVIEW_STARTED).exists())

    def test_closing_records_the_action_and_notifies_the_citizen_by_email_and_in_the_system(self):
        response = self.close()
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.complaint.refresh_from_db()
        self.assertEqual((self.complaint.status, self.complaint.handled_by), (C.STATUS_CLOSED, self.manager))
        self.assertIsNotNone(self.complaint.closed_at)
        notice = Notification.objects.get(user=self.citizen, event=Notification.EVENT_COMPLAINT_CLOSED)
        self.assertEqual(notice.email_status, Notification.EMAIL_SENT)
        self.assertIn(self.complaint.number, mail.outbox[-1].subject)
        self.assertIn("sped it up", mail.outbox[-1].body)
        entry = ActivityLog.objects.get(action=ActivityLog.ACTION_COMPLAINT_CLOSED)
        self.assertEqual(entry.new_value["status"], C.STATUS_CLOSED)

    def test_a_failed_email_does_not_cancel_the_closing(self):
        IntegrationSettings.objects.all().delete()
        self.assertEqual(self.close().status_code, status.HTTP_200_OK)
        self.complaint.refresh_from_db()
        self.assertEqual(self.complaint.status, C.STATUS_CLOSED)
        notice = Notification.objects.get(user=self.citizen, event=Notification.EVENT_COMPLAINT_CLOSED)
        self.assertEqual(notice.email_status, Notification.EMAIL_FAILED)

    def test_4a_the_action_must_be_10_to_2000_characters(self):
        response = self.close(action="Done")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(error_code(response), "invalid_complaint_action")
        self.complaint.refresh_from_db()
        self.assertEqual(self.complaint.status, C.STATUS_OPEN)

    def test_4b_a_closed_complaint_cannot_be_closed_again(self):
        self.close()
        other_manager = make_user(ROLE_DEPT_MANAGER, department=self.department)
        response = self.close(action="A second action recorded.", client=logged_in_client(other_manager))
        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(error_code(response), "complaint_already_closed")
        self.assertIn("sped it up", response.json()["error"]["details"]["action_taken"])

    def test_2a_the_employee_complained_about_never_reaches_the_complaints(self):
        client = logged_in_client(self.employee)
        self.assertEqual(client.get(reverse("complaints-list")).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(
            client.get(reverse("complaints-detail", args=[self.complaint.id])).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertFalse(Notification.objects.filter(user=self.employee, event=Notification.EVENT_COMPLAINT_RECEIVED))

    def test_2a_a_complaint_against_the_manager_is_hidden_from_every_manager_of_the_department(self):
        self.complain(subject=C.SUBJECT_DEPT_MANAGER)
        against = Complaint.objects.get(subject_type=C.SUBJECT_DEPT_MANAGER)
        rows = self.manager_client.get(reverse("complaints-list")).json()["data"]["complaints"]
        self.assertEqual([r["id"] for r in rows], [self.complaint.id])
        response = self.manager_client.get(reverse("complaints-detail", args=[against.id]))
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(self.unauthorized_entries("complaint").filter(entity_id=against.id).exists())
        self.assertEqual(self.close(complaint=against).status_code, status.HTTP_404_NOT_FOUND)

    def test_2a_a_manager_of_another_department_gets_not_found(self):
        stranger = make_user(ROLE_DEPT_MANAGER, department=make_department("Municipality"))
        response = logged_in_client(stranger).get(reverse("complaints-detail", args=[self.complaint.id]))
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(self.unauthorized_entries("complaint").filter(user=stranger).exists())

    def test_the_administrator_handles_a_complaint_against_a_manager(self):
        self.complain(subject=C.SUBJECT_DEPT_MANAGER)
        against = Complaint.objects.get(subject_type=C.SUBJECT_DEPT_MANAGER)
        admin_client = logged_in_client(self.admin)
        opened = admin_client.post(reverse("complaints-open", args=[against.id])).json()["data"]["complaint"]
        self.assertEqual((opened["status"], opened["can_handle"]), (C.STATUS_IN_REVIEW, True))
        self.assertEqual(self.close(client=admin_client, complaint=against).status_code, status.HTTP_200_OK)


class OverseeComplaintsTests(FeedbackTestCase):
    """UC-59 Oversee Complaints."""

    def setUp(self):
        super().setUp()
        self.admin_client = logged_in_client(self.admin)

    def test_2a_no_complaints(self):
        data = self.admin_client.get(reverse("complaints-list")).json()["data"]
        self.assertEqual((data["complaints"], data["open_by_department"]), ([], []))

    def test_the_administrator_sees_every_complaint_with_the_open_count_per_department(self):
        self.complain()
        self.complain(subject=C.SUBJECT_DEPT_MANAGER)
        data = self.admin_client.get(reverse("complaints-list")).json()["data"]
        self.assertEqual(len(data["complaints"]), 2)
        self.assertEqual(
            data["open_by_department"],
            [{"department_id": self.department.id, "department_name": "Civil Registry", "open": 2}],
        )

    def test_filters_by_status_subject_and_department_4a_no_match(self):
        self.complain()
        self.complain(subject=C.SUBJECT_DEPT_MANAGER)
        url = reverse("complaints-list")
        rows = self.admin_client.get(url, {"subject_type": C.SUBJECT_DEPT_MANAGER}).json()["data"]["complaints"]
        self.assertEqual([r["subject_type"] for r in rows], [C.SUBJECT_DEPT_MANAGER])
        other = make_department("Traffic")
        self.assertEqual(self.admin_client.get(url, {"department": other.id}).json()["data"]["complaints"], [])
        self.assertEqual(self.admin_client.get(url, {"status": C.STATUS_CLOSED}).json()["data"]["complaints"], [])

    def test_a_complaint_routed_to_a_manager_is_view_only_for_the_administrator(self):
        self.complain()
        complaint = Complaint.objects.get()
        opened = self.admin_client.post(reverse("complaints-open", args=[complaint.id])).json()["data"]["complaint"]
        self.assertEqual((opened["status"], opened["can_handle"]), (C.STATUS_OPEN, False))
        response = self.admin_client.post(
            reverse("complaints-close", args=[complaint.id]), {"action": "Closed by the administrator."}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(error_code(response), "complaint_view_only")
        complaint.refresh_from_db()
        self.assertEqual(complaint.status, C.STATUS_OPEN)

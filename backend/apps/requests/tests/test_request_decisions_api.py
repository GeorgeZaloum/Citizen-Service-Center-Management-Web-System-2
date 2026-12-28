from datetime import datetime, time, timedelta

from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from apps.accounts.tests.helpers import error_code, logged_in_client, make_department, make_user
from apps.audit.models import ActivityLog
from apps.center_settings.models import CenterSettings
from apps.center_settings.services import WorkingCalendarService
from apps.requests.models import InternalNote, Request
from apps.requests.models.internal_note import ImmutableNoteError
from apps.services.tests.helpers import make_service
from shared.constants import ROLE_CITIZEN, ROLE_DEPT_MANAGER, ROLE_EMPLOYEE, ROLE_SYSTEM_ADMIN

from .helpers import give_id_card, make_request, pdf_file


class RequestTestCase(APITestCase):
    def setUp(self):
        self.municipality = make_department("Municipality")
        self.traffic = make_department("Traffic")
        self.employee = make_user(ROLE_EMPLOYEE, department=self.municipality)
        self.colleague = make_user(ROLE_EMPLOYEE, department=self.municipality)
        self.manager = make_user(ROLE_DEPT_MANAGER, department=self.municipality)
        self.traffic_employee = make_user(ROLE_EMPLOYEE, department=self.traffic)
        self.admin = make_user(ROLE_SYSTEM_ADMIN)
        self.citizen = make_user(ROLE_CITIZEN, full_name="Rana Khoury")
        give_id_card(self.citizen)
        self.service = make_service(self.municipality, name="Rental Contract")
        self.request = make_request(self.service, self.citizen, assigned_to=self.employee, with_attachment=True)
        self.client = logged_in_client(self.employee)

    def url(self, name, *args):
        return reverse(name, args=[self.request.id, *args])

    def decide(self, name, data, client=None, **kwargs):
        return (client or self.client).post(self.url(name), data, **kwargs)

    def current_status(self):
        self.request.refresh_from_db()
        return self.request.status

    def logged(self, action):
        return ActivityLog.objects.filter(action=action).count()


class ReviewRequestTests(RequestTestCase):
    """UC-29 Review Request."""

    def test_shows_everything_needed_to_decide(self):
        data = self.client.get(self.url("requests-detail")).json()["data"]["request"]
        self.assertTrue(data["reference_number"].startswith("REQ-"))
        self.assertEqual(
            (data["service_name"], data["service_version"], data["status"]), ("Rental Contract", 1, "IN_PROGRESS")
        )
        self.assertEqual(
            data["form_answers"],
            [{"label": "Purpose", "label_en": "Purpose (EN)", "field_type": "TEXT", "value": "Family housing"}],
        )
        self.assertEqual(data["applicant"]["full_name"], "Rana Khoury")
        self.assertEqual(data["identity_document_sides"], ["BACK", "FRONT"])
        self.assertEqual([a["name"] for a in data["attachments"]], ["Lease contract"])
        self.assertEqual([s["to_status"] for s in data["status_history"]], ["NEW", "IN_PROGRESS"])
        self.assertEqual(data["decisions"], ["REQUEST_DOCUMENTS", "REJECT", "COMPLETE"])

    def test_answers_follow_the_version_the_request_was_submitted_under(self):
        manager = logged_in_client(self.manager)
        manager.patch(
            reverse("services-field-detail", args=[self.service.id, self.service.fields.first().id]),
            {"label": "Reason"},
            format="json",
        )
        data = self.client.get(self.url("requests-detail")).json()["data"]["request"]
        self.assertEqual((data["service_version"], data["form_answers"][0]["label"]), (1, "Purpose"))

    def test_search_by_reference_applicant_or_service(self):
        def listed(term):
            response = self.client.get(reverse("requests-list"), {"search": term})
            return [row["id"] for row in response.json()["data"]["requests"]]

        self.assertEqual(listed(self.request.reference_number), [self.request.id])
        self.assertEqual(listed("rana"), [self.request.id])
        self.assertEqual(listed("rental"), [self.request.id])
        type(self.service).objects.filter(id=self.service.id).update(name_en="Lease Agreement")
        self.assertEqual(listed("lease"), [self.request.id])
        self.assertEqual(listed("لا يوجد"), [])

    def test_department_list_oldest_first_and_no_decisions_for_others(self):
        second = make_request(self.service, self.citizen, status=Request.STATUS_NEW)
        listed = self.client.get(reverse("requests-list")).json()["data"]["requests"]
        self.assertEqual([r["id"] for r in listed], [self.request.id, second.id])
        for user in (self.colleague, self.manager, self.admin):
            data = logged_in_client(user).get(self.url("requests-detail")).json()["data"]["request"]
            self.assertEqual(data["decisions"], [])

    def test_opens_attachments_and_id_card_and_records_each_access(self):
        attachment_id = self.request.attachments.first().id
        attachment = self.client.get(self.url("requests-attachment-file", attachment_id))
        self.assertEqual((attachment.status_code, attachment["Content-Type"]), (200, "application/pdf"))
        front = self.client.get(self.url("requests-identity-document", "front"))
        self.assertEqual((front.status_code, front["Cache-Control"]), (200, "private, no-store"))
        self.assertTrue(b"".join(front.streaming_content).startswith(b"\x89PNG"))
        admin = logged_in_client(self.admin).get(self.url("requests-identity-document", "back"))
        self.assertEqual(admin["Content-Type"], "image/jpeg")
        self.assertEqual(self.logged("REQUEST_FILE_VIEWED"), 3)

    def test_2a_request_of_another_department_is_not_found_and_recorded(self):
        client = logged_in_client(self.traffic_employee)
        self.assertEqual(client.get(self.url("requests-detail")).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.logged("UNAUTHORIZED_ACCESS_ATTEMPT"), 1)
        self.assertEqual(client.get(reverse("requests-list")).json()["data"]["requests"], [])

    def test_4a_file_of_another_department_is_refused_and_recorded(self):
        client = logged_in_client(self.traffic_employee)
        response = client.get(self.url("requests-identity-document", "front"))
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.logged("UNAUTHORIZED_ACCESS_ATTEMPT"), 1)
        self.assertEqual(self.logged("REQUEST_FILE_VIEWED"), 0)

    def test_citizens_and_visitors_cannot_open_staff_requests(self):
        self.assertEqual(logged_in_client(self.citizen).get(self.url("requests-detail")).status_code, 403)
        self.assertEqual(APIClient().get(self.url("requests-detail")).status_code, 401)


class RequestAdditionalDocumentsTests(RequestTestCase):
    """UC-30 Request Additional Documents."""

    data = {"items": [{"name": "Property deed", "description": "Recent copy"}], "reason": "The contract is unsigned."}

    def test_moves_to_awaiting_documents_and_keeps_the_items(self):
        response = self.decide("requests-request-documents", self.data, format="json")
        data = response.json()["data"]["request"]
        self.assertEqual(data["status"], "AWAITING_DOCUMENTS")
        self.assertEqual(data["document_requests"][0]["items"][0]["name"], "Property deed")
        self.assertEqual(data["decisions"], ["REJECT"])
        entry = ActivityLog.objects.get(action="REQUEST_DOCUMENTS_REQUESTED")
        self.assertEqual(
            (entry.old_value, entry.new_value["status"]), ({"status": "IN_PROGRESS"}, "AWAITING_DOCUMENTS")
        )

    def test_4a_missing_items_or_reason(self):
        response = self.decide("requests-request-documents", {"items": [], "reason": ""}, format="json")
        self.assertEqual(set(response.json()["error"]["details"]), {"items", "reason"})
        self.assertEqual(self.current_status(), "IN_PROGRESS")

    def test_4b_not_allowed_when_the_status_changed(self):
        self.decide("requests-request-documents", self.data, format="json")
        response = self.decide("requests-request-documents", self.data, format="json")
        self.assertEqual(error_code(response), "invalid_state_transition")
        self.assertEqual(self.logged("REQUEST_DECISION_REFUSED"), 1)

    def test_4b_not_allowed_when_not_assigned_to_the_employee(self):
        response = self.decide("requests-request-documents", self.data, logged_in_client(self.colleague), format="json")
        self.assertEqual(error_code(response), "request_not_assigned")
        self.assertEqual(self.current_status(), "IN_PROGRESS")
        self.assertEqual(self.logged("REQUEST_DECISION_REFUSED"), 1)


class RejectRequestTests(RequestTestCase):
    """UC-31 Reject Request."""

    reason = {"reason": "The lease contract is expired."}

    def test_rejects_with_reason_and_closes_the_request(self):
        data = self.decide("requests-reject", self.reason, format="json").json()["data"]["request"]
        self.assertEqual((data["status"], data["rejection_reason"]), ("REJECTED", "The lease contract is expired."))
        self.assertIsNotNone(data["closed_at"])
        self.assertEqual(data["decisions"], [])
        self.assertEqual(self.logged("REQUEST_REJECTED"), 1)

    def test_rejects_a_request_awaiting_documents(self):
        make_request(self.service, self.citizen)
        self.request.status = Request.STATUS_AWAITING_DOCUMENTS
        self.request.save()
        self.assertEqual(self.decide("requests-reject", self.reason, format="json").status_code, 200)

    def test_4a_reason_missing_or_too_short(self):
        for reason in ("", "Too short"):
            response = self.decide("requests-reject", {"reason": reason}, format="json")
            self.assertIn("reason", response.json()["error"]["details"])
        self.assertEqual(self.current_status(), "IN_PROGRESS")

    def test_4b_final_status_cannot_change(self):
        self.decide("requests-reject", self.reason, format="json")
        response = self.decide("requests-reject", self.reason, format="json")
        self.assertEqual(error_code(response), "invalid_state_transition")

    def test_4b_new_request_cannot_be_rejected(self):
        new = make_request(self.service, self.citizen, status=Request.STATUS_NEW, assigned_to=self.employee)
        response = self.client.post(reverse("requests-reject", args=[new.id]), self.reason, format="json")
        self.assertEqual(error_code(response), "invalid_state_transition")

    def test_only_employees_take_decisions(self):
        for user in (self.manager, self.admin):
            response = self.decide("requests-reject", self.reason, logged_in_client(user), format="json")
            self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)


class CompleteRequestTests(RequestTestCase):
    """UC-32 Complete Request."""

    def setUp(self):
        super().setUp()
        CenterSettings.objects.create(
            name="Center", address="Damascus", contact_phones="011", work_start=time(8), work_end=time(15)
        )
        day = WorkingCalendarService.next_working_day()
        self.appointment = timezone.make_aware(datetime.combine(day, time(10, 30)))

    def test_completes_with_the_resulting_document(self):
        response = self.decide("requests-complete", {"result_document": pdf_file()}, format="multipart")
        data = response.json()["data"]["request"]
        self.assertEqual((data["status"], data["has_result_document"]), ("COMPLETED", True))
        download = self.client.get(self.url("requests-result-document"))
        self.assertEqual((download.status_code, download["Content-Type"]), (200, "application/pdf"))
        self.assertEqual(self.logged("REQUEST_COMPLETED"), 1)

    def test_completes_with_a_collection_appointment(self):
        response = self.decide(
            "requests-complete",
            {"appointment_at": self.appointment.isoformat(), "appointment_notes": "Window 3"},
            format="json",
        )
        data = response.json()["data"]["request"]
        self.assertEqual((data["status"], data["appointment_notes"]), ("COMPLETED", "Window 3"))

    def test_4a_no_option_or_a_document_that_is_not_a_pdf(self):
        self.assertEqual(
            error_code(self.decide("requests-complete", {}, format="multipart")), "completion_option_required"
        )
        fake = pdf_file("result.pdf", b"not a pdf")
        response = self.decide("requests-complete", {"result_document": fake}, format="multipart")
        self.assertEqual(response.json()["error"]["details"]["result_document"], ["Only PDF documents are accepted."])
        with self.settings(RESULT_DOCUMENT_MAX_BYTES=10):
            big = self.decide("requests-complete", {"result_document": pdf_file()}, format="multipart")
            self.assertIn("must not exceed", big.json()["error"]["details"]["result_document"][0])
        self.assertEqual(self.current_status(), "IN_PROGRESS")

    def test_4b_appointment_in_the_past_or_outside_working_hours(self):
        past = timezone.now() - timedelta(hours=1)
        evening = self.appointment.replace(hour=19)
        for moment in (past, evening):
            response = self.decide("requests-complete", {"appointment_at": moment.isoformat()}, format="json")
            self.assertEqual(error_code(response), "invalid_appointment")
        self.assertEqual(self.current_status(), "IN_PROGRESS")

    def test_4c_awaiting_documents_cannot_be_completed(self):
        self.request.status = Request.STATUS_AWAITING_DOCUMENTS
        self.request.save()
        response = self.decide("requests-complete", {"result_document": pdf_file()}, format="multipart")
        self.assertEqual(error_code(response), "invalid_state_transition")
        self.assertEqual(self.logged("REQUEST_DECISION_REFUSED"), 1)


class InternalNoteTests(RequestTestCase):
    """UC-33 Add Internal Note."""

    def test_any_employee_of_the_department_adds_a_note_visible_to_staff(self):
        response = self.decide(
            "requests-notes", {"text": "  Called the citizen.  "}, logged_in_client(self.colleague), format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        for user in (self.manager, self.admin):
            notes = logged_in_client(user).get(self.url("requests-detail")).json()["data"]["request"]["internal_notes"]
            self.assertEqual(notes[0]["text"], "Called the citizen.")
        self.assertEqual(self.logged("REQUEST_NOTE_ADDED"), 1)

    def test_4a_empty_or_too_long(self):
        for text in ("   ", "x" * 1001):
            response = self.decide("requests-notes", {"text": text}, format="json")
            self.assertIn("text", response.json()["error"]["details"])
        self.assertFalse(InternalNote.objects.exists())

    def test_notes_cannot_be_edited_or_deleted(self):
        self.decide("requests-notes", {"text": "First note"}, format="json")
        note = InternalNote.objects.get()
        note.text = "Changed"
        with self.assertRaises(ImmutableNoteError):
            note.save()
        with self.assertRaises(ImmutableNoteError):
            note.delete()

    def test_other_department_cannot_add_notes(self):
        response = self.decide(
            "requests-notes", {"text": "Note"}, logged_in_client(self.traffic_employee), format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

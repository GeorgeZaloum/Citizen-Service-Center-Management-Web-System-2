from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from apps.accounts.tests.helpers import error_code, image_file, logged_in_client, make_department, make_user
from apps.audit.models import ActivityLog
from apps.departments.models import Department
from apps.requests.models import Request, RequestAttachment
from apps.requests.repositories import RequestRepository
from apps.requests.selectors import count_department_requests
from apps.services.models import RequiredAttachment, Service, ServiceField
from apps.services.services import ServiceVersionService
from apps.services.tests.helpers import make_service
from shared.constants import ROLE_CITIZEN, ROLE_DEPT_MANAGER, ROLE_EMPLOYEE, ROLE_SYSTEM_ADMIN

from .helpers import make_request, pdf_file


def rich_service(department, **fields):
    """A published service with one field of each type, a required PDF and an optional image."""
    service = make_service(department, status=Service.STATUS_DRAFT, **fields)
    ServiceField.objects.create(
        service=service, label="Rooms", field_type=ServiceField.TYPE_NUMBER, is_required=False, order=2
    )
    ServiceField.objects.create(
        service=service, label="Start date", field_type=ServiceField.TYPE_DATE, is_required=False, order=3
    )
    ServiceField.objects.create(
        service=service, label="Use", field_type=ServiceField.TYPE_LIST, options=["Housing", "Office"], order=4
    )
    RequiredAttachment.objects.create(
        service=service, name="Floor plan", allowed_types=["JPG", "PNG"], max_size_mb=1, is_required=False, order=2
    )
    service.status = Service.STATUS_ACTIVE
    service.save()
    ServiceVersionService.save_new_version(service=service, actor=None)
    return service


class SubmissionTestCase(APITestCase):
    def setUp(self):
        self.municipality = make_department("Municipality")
        self.service = rich_service(self.municipality, name="Rental Contract")
        self.fields = {field.label: str(field.id) for field in self.service.fields.all()}
        self.lease = self.service.required_attachments.get(name="Lease contract")
        self.plan = self.service.required_attachments.get(name="Floor plan")
        self.citizen = make_user(ROLE_CITIZEN, full_name="Rana Khoury")
        self.client = logged_in_client(self.citizen)
        self.employee = make_user(ROLE_EMPLOYEE, department=self.municipality)

    def answers(self, **overrides):
        answers = {
            self.fields["Purpose"]: "Family housing",
            self.fields["Rooms"]: "3",
            self.fields["Start date"]: "2027-01-31",
            self.fields["Use"]: "Housing",
        }
        return {**answers, **overrides}

    def create_draft(self, form_data=None, service=None):
        return self.client.post(
            reverse("my-requests"),
            {"service_id": (service or self.service).id, "form_data": form_data or {}},
            format="json",
        )

    def draft_id(self, form_data=None):
        return self.create_draft(form_data).json()["data"]["request"]["id"]

    def upload(self, request_id, requirement, file):
        return self.client.post(
            reverse("my-requests-attachments", args=[request_id]),
            {"requirement_id": requirement.id, "file": file},
            format="multipart",
        )

    def complete_draft(self):
        request_id = self.draft_id(self.answers())
        self.upload(request_id, self.lease, pdf_file("lease.pdf"))
        return request_id

    def submit(self, request_id):
        return self.client.post(reverse("my-requests-submit", args=[request_id]))

    def detail(self, request_id, client=None):
        return (client or self.client).get(reverse("my-requests-detail", args=[request_id])).json()["data"]["request"]


class DraftTests(SubmissionTestCase):
    """FR-REQ-01 Fill the request form and FR-REQ-06 Save the request as a draft."""

    def test_a_draft_keeps_partial_answers_and_says_what_is_missing(self):
        response = self.create_draft({self.fields["Purpose"]: "Family housing"})
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        data = response.json()["data"]["request"]
        self.assertEqual((data["status"], data["reference_number"]), ("DRAFT", None))
        self.assertEqual(data["actions"], ["EDIT", "SUBMIT", "DELETE"])
        self.assertEqual(data["missing"]["fields"], [int(self.fields["Use"])])
        self.assertEqual(data["missing"]["attachments"], [self.lease.id])
        self.assertTrue(ActivityLog.objects.filter(action="REQUEST_DRAFT_CREATED").exists())

    def test_answers_are_checked_against_their_field_types(self):
        response = self.create_draft(
            {
                self.fields["Rooms"]: "three",
                self.fields["Start date"]: "31/01/2027",
                self.fields["Use"]: "Factory",
                "999999": "x",
            }
        )
        self.assertEqual((response.status_code, error_code(response)), (400, "invalid_form_data"))
        errors = response.json()["error"]["details"]["form_data"]
        self.assertEqual(set(errors), {self.fields["Rooms"], self.fields["Start date"], self.fields["Use"], "999999"})

    def test_answers_are_stored_in_their_types(self):
        request_id = self.draft_id(self.answers(**{self.fields["Rooms"]: "3"}))
        answers = {a["label"]: a["value"] for a in self.detail(request_id)["form_answers"]}
        self.assertEqual((answers["Rooms"], answers["Start date"]), (3, "2027-01-31"))

    def test_saving_merges_answers_and_an_empty_answer_removes_one(self):
        request_id = self.draft_id({self.fields["Purpose"]: "Family housing", self.fields["Rooms"]: 2})
        response = self.client.patch(
            reverse("my-requests-detail", args=[request_id]),
            {"form_data": {self.fields["Use"]: "Office", self.fields["Rooms"]: ""}},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        request = Request.objects.get(id=request_id)
        self.assertEqual(request.form_data, {self.fields["Purpose"]: "Family housing", self.fields["Use"]: "Office"})

    def test_only_services_open_for_applications(self):
        draft_service = make_service(self.municipality, status=Service.STATUS_DRAFT)
        suspended = make_service(self.municipality, status=Service.STATUS_SUSPENDED)
        closed_department = make_department("Closed", status=Department.STATUS_SUSPENDED)
        hidden = make_service(closed_department)
        for service in (draft_service, suspended, hidden):
            response = self.create_draft(service=service)
            self.assertEqual((response.status_code, error_code(response)), (404, "service_unavailable"))

    def test_staff_never_see_drafts(self):
        request_id = self.draft_id()
        staff = logged_in_client(self.employee)
        self.assertEqual(staff.get(reverse("requests-list")).json()["data"]["requests"], [])
        self.assertEqual(staff.get(reverse("requests-detail", args=[request_id])).status_code, 404)
        self.assertEqual(count_department_requests(self.municipality.id), 0)

    def test_deleting_a_draft_removes_its_documents(self):
        request_id = self.draft_id()
        self.upload(request_id, self.lease, pdf_file())
        stored = RequestAttachment.objects.get(request_id=request_id).file_path
        response = self.client.delete(reverse("my-requests-detail", args=[request_id]))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(Request.objects.filter(id=request_id).exists())
        self.assertFalse(stored.storage.exists(stored.name))
        self.assertTrue(ActivityLog.objects.filter(action="REQUEST_DRAFT_DELETED").exists())


class UploadTests(SubmissionTestCase):
    """FR-REQ-02 Upload the required documents, checked by type and size."""

    def test_a_valid_document_is_kept_against_its_requirement(self):
        request_id = self.draft_id()
        response = self.upload(request_id, self.lease, pdf_file())
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        data = response.json()["data"]["request"]
        uploaded = {item["name"]: item["attachment_id"] for item in data["required_attachments"]}
        self.assertIsNotNone(uploaded["Lease contract"])
        self.assertIsNone(uploaded["Floor plan"])
        self.assertEqual(data["missing"]["attachments"], [])

    def test_the_type_is_read_from_the_content_and_the_size_is_limited(self):
        request_id = self.draft_id()
        fake_pdf = SimpleUploadedFile("lease.pdf", b"plain text, not a PDF", content_type="application/pdf")
        self.assertEqual(error_code(self.upload(request_id, self.lease, fake_pdf)), "invalid_attachment")
        self.assertEqual(error_code(self.upload(request_id, self.lease, image_file("lease.png"))), "invalid_attachment")
        big = SimpleUploadedFile("plan.png", image_file().read() + b"0" * (1024 * 1024), content_type="image/png")
        response = self.upload(request_id, self.plan, big)
        self.assertEqual(response.json()["error"]["details"]["file"], ["The document must not exceed 1 MB."])
        self.assertEqual(self.upload(request_id, self.plan, image_file("plan.jpg", "JPEG")).status_code, 201)

    def test_a_new_upload_replaces_the_previous_one(self):
        request_id = self.draft_id()
        self.upload(request_id, self.lease, pdf_file("first.pdf"))
        first = RequestAttachment.objects.get(request_id=request_id).file_path
        self.upload(request_id, self.lease, pdf_file("second.pdf"))
        self.assertEqual(RequestAttachment.objects.filter(request_id=request_id).count(), 1)
        self.assertFalse(first.storage.exists(first.name))

    def test_a_document_the_service_does_not_ask_for_is_refused(self):
        request_id = self.draft_id()
        response = self.client.post(
            reverse("my-requests-attachments", args=[request_id]),
            {"requirement_id": 999999, "file": pdf_file()},
            format="multipart",
        )
        self.assertEqual(error_code(response), "unknown_requirement")

    def test_a_document_is_removed_from_a_draft(self):
        request_id = self.draft_id()
        attachment_id = self.upload(request_id, self.lease, pdf_file()).json()["data"]["request"]["attachments"][0][
            "id"
        ]
        response = self.client.delete(reverse("my-requests-attachment", args=[request_id, attachment_id]))
        self.assertEqual(response.json()["data"]["request"]["attachments"], [])


class ReviewTests(SubmissionTestCase):
    """FR-REQ-03 Review the request before sending it."""

    def test_the_review_shows_answers_documents_and_cost(self):
        service = rich_service(self.municipality, name="Paid", fee=15, stamp_value=5)
        purpose = str(service.fields.get(label="Purpose").id)
        request_id = self.create_draft({purpose: "Family housing"}, service=service).json()["data"]["request"]["id"]
        data = self.detail(request_id)
        self.assertEqual(
            [(a["label"], a["value"], a["is_required"]) for a in data["form_answers"]][0],
            ("Purpose", "Family housing", True),
        )
        self.assertEqual([item["name"] for item in data["required_attachments"]], ["Lease contract", "Floor plan"])
        self.assertEqual(data["cost"], {"fee": 15, "stamp_value": 5, "stamps": [], "total": 20})
        self.assertEqual((data["amount_due"], data["payment_state"]), (20, "UNPAID"))

    def test_the_form_is_drawn_from_the_draft_version(self):
        """FR-REQ-01: each answer carries its field's options and help text, even after the service changes."""
        request_id = self.draft_id()
        use = self.service.fields.get(label="Use")
        use.options = ["Shop"]
        use.save()
        answer = next(a for a in self.detail(request_id)["form_answers"] if a["label"] == "Use")
        self.assertEqual(
            (answer["field_type"], answer["options"], answer["help_text"]), ("LIST", ["Housing", "Office"], "")
        )


class SubmitTests(SubmissionTestCase):
    """FR-REQ-04 Reference number and FR-REQ-05 Routing to the department."""

    def test_submitting_gives_a_reference_number_and_reaches_the_department(self):
        request_id = self.complete_draft()
        response = self.submit(request_id)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()["data"]["request"]
        request = Request.objects.get(id=request_id)
        self.assertEqual(data["reference_number"], f"REQ-{request.submitted_at:%Y}-{request.id:06d}")
        self.assertEqual((data["status"], request.department_id), ("NEW", self.municipality.id))
        self.assertEqual(data["actions"], ["CANCEL", "COMPLAIN"])
        listed = logged_in_client(self.employee).get(reverse("requests-list")).json()["data"]["requests"]
        self.assertEqual([row["id"] for row in listed], [request_id])
        traffic_employee = make_user(ROLE_EMPLOYEE, department=make_department("Traffic"))
        self.assertEqual(
            logged_in_client(traffic_employee).get(reverse("requests-list")).json()["data"]["requests"], []
        )
        history = list(request.status_changes.values_list("from_status", "to_status"))
        self.assertEqual(history, [("DRAFT", "NEW")])
        self.assertEqual(
            ActivityLog.objects.get(action="REQUEST_CREATED").new_value["reference_number"], request.reference_number
        )

    def test_missing_answers_and_documents_are_reported_together(self):
        request_id = self.draft_id({self.fields["Rooms"]: 2})
        response = self.submit(request_id)
        self.assertEqual((response.status_code, error_code(response)), (400, "request_incomplete"))
        details = response.json()["error"]["details"]
        self.assertEqual(set(details["form_data"]), {self.fields["Purpose"], self.fields["Use"]})
        self.assertEqual(set(details["attachments"]), {str(self.lease.id)})
        self.assertEqual(Request.objects.get(id=request_id).status, "DRAFT")

    def test_a_service_suspended_meanwhile_cannot_be_applied_for(self):
        request_id = self.complete_draft()
        Service.objects.filter(id=self.service.id).update(status=Service.STATUS_SUSPENDED)
        response = self.submit(request_id)
        self.assertEqual((response.status_code, error_code(response)), (409, "service_unavailable"))

    def test_a_service_changed_meanwhile_moves_the_draft_to_its_new_version(self):
        request_id = self.complete_draft()
        manager = logged_in_client(make_user(ROLE_DEPT_MANAGER, department=self.municipality))
        manager.delete(reverse("services-field-detail", args=[self.service.id, self.fields["Rooms"]]))
        response = self.submit(request_id)
        self.assertEqual((response.status_code, error_code(response)), (409, "service_version_changed"))
        request = Request.objects.get(id=request_id)
        self.assertEqual(request.service_version.number, 2)
        self.assertNotIn(self.fields["Rooms"], request.form_data)
        self.assertEqual(self.submit(request_id).json()["data"]["request"]["service_version"], 2)

    def test_a_submitted_request_cannot_be_changed(self):
        request_id = self.complete_draft()
        self.submit(request_id)
        patch = self.client.patch(reverse("my-requests-detail", args=[request_id]), {"form_data": {}}, format="json")
        self.assertEqual(error_code(patch), "request_not_draft")
        self.assertEqual(error_code(self.upload(request_id, self.lease, pdf_file())), "request_not_draft")
        self.assertEqual(
            error_code(self.client.delete(reverse("my-requests-detail", args=[request_id]))), "request_not_draft"
        )
        self.assertEqual(error_code(self.submit(request_id)), "request_not_draft")


class MyRequestsTests(SubmissionTestCase):
    """FR-REQ-07 View my requests."""

    def test_lists_only_my_requests_and_drafts_newest_first(self):
        first = make_request(self.service, self.citizen, status=Request.STATUS_NEW)
        draft = self.draft_id()
        make_request(self.service, make_user(ROLE_CITIZEN), status=Request.STATUS_NEW)
        rows = self.client.get(reverse("my-requests")).json()["data"]["requests"]
        self.assertEqual([(row["id"], row["status"]) for row in rows], [(draft, "DRAFT"), (first.id, "NEW")])
        only_new = self.client.get(reverse("my-requests"), {"status": "NEW"}).json()["data"]["requests"]
        self.assertEqual([row["id"] for row in only_new], [first.id])

    def test_another_citizens_request_is_not_found_and_recorded(self):
        other = make_request(self.service, make_user(ROLE_CITIZEN), status=Request.STATUS_NEW)
        response = self.client.get(reverse("my-requests-detail", args=[other.id]))
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(ActivityLog.objects.filter(action="UNAUTHORIZED_ACCESS_ATTEMPT", entity_id=other.id).exists())

    def test_the_citizen_never_sees_internal_notes_or_the_history(self):
        request = make_request(self.service, self.citizen, assigned_to=self.employee)
        data = self.detail(request.id)
        self.assertFalse({"internal_notes", "status_history", "assigned_to", "decisions"} & set(data))

    def test_only_citizens(self):
        for role in (ROLE_EMPLOYEE, ROLE_SYSTEM_ADMIN):
            user = make_user(role, department=self.municipality if role == ROLE_EMPLOYEE else None)
            self.assertEqual(logged_in_client(user).get(reverse("my-requests")).status_code, 403)
        self.assertEqual(APIClient().get(reverse("my-requests")).status_code, 401)


class ProvideDocumentsTests(SubmissionTestCase):
    """FR-REQ-08 Upload the missing documents on the same request."""

    def setUp(self):
        super().setUp()
        self.request = make_request(self.service, self.citizen, assigned_to=self.employee)
        logged_in_client(self.employee).post(
            reverse("requests-request-documents", args=[self.request.id]),
            {"items": [{"name": "Owner ID"}, {"name": "Tax receipt"}], "reason": "Both are needed."},
            format="json",
        )
        self.document_request = self.request.document_requests.get()

    def upload_item(self, index, file=None):
        return self.client.post(
            reverse("my-requests-document-file", args=[self.request.id, self.document_request.id]),
            {"item_index": index, "file": file or pdf_file()},
            format="multipart",
        )

    def provide(self):
        return self.client.post(
            reverse("my-requests-provide-documents", args=[self.request.id, self.document_request.id])
        )

    def test_the_documents_go_back_to_the_employee(self):
        self.assertEqual(self.detail(self.request.id)["actions"], ["PROVIDE_DOCUMENTS", "COMPLAIN"])
        self.assertEqual(self.upload_item(0).status_code, 201)
        self.assertEqual(self.upload_item(1, image_file("receipt.jpg", "JPEG")).status_code, 201)
        response = self.provide()
        self.assertEqual(response.json()["data"]["request"]["status"], "IN_PROGRESS")
        self.document_request.refresh_from_db()
        self.assertIsNotNone(self.document_request.fulfilled_at)
        staff = logged_in_client(self.employee).get(reverse("requests-detail", args=[self.request.id]))
        names = [a["name"] for a in staff.json()["data"]["request"]["attachments"]]
        self.assertEqual(names, ["Owner ID", "Tax receipt"])
        self.assertTrue(ActivityLog.objects.filter(action="REQUEST_DOCUMENTS_PROVIDED").exists())

    def test_every_document_asked_for_is_needed(self):
        self.upload_item(1)
        response = self.provide()
        self.assertEqual(
            (error_code(response), list(response.json()["error"]["details"]["items"])), ("missing_documents", ["0"])
        )

    def test_invalid_uploads_are_refused(self):
        self.assertEqual(self.upload_item(5).status_code, 400)
        text = SimpleUploadedFile("id.pdf", b"not a document", content_type="application/pdf")
        self.assertEqual(error_code(self.upload_item(0, text)), "invalid_attachment")

    def test_nothing_to_provide_once_the_documents_are_sent(self):
        self.upload_item(0)
        self.upload_item(1)
        self.provide()
        self.assertEqual(error_code(self.provide()), "documents_not_requested")
        self.assertEqual(error_code(self.upload_item(0)), "documents_not_requested")


class CancelTests(SubmissionTestCase):
    """FR-REQ-09 Cancel a request before its processing starts."""

    def cancel(self, request_id, reason="Not needed any more"):
        return self.client.post(reverse("my-requests-cancel", args=[request_id]), {"reason": reason}, format="json")

    def test_a_new_request_is_cancelled_and_closed(self):
        request = make_request(self.service, self.citizen, status=Request.STATUS_NEW)
        data = self.cancel(request.id).json()["data"]["request"]
        self.assertEqual((data["status"], data["actions"]), ("CANCELLED", ["COMPLAIN"]))
        request.refresh_from_db()
        self.assertIsNotNone(request.closed_at)
        self.assertEqual(request.status_changes.last().note, "Not needed any more")
        self.assertTrue(ActivityLog.objects.filter(action="REQUEST_CANCELLED").exists())

    def test_processing_started_or_a_draft_cannot_be_cancelled(self):
        started = make_request(self.service, self.citizen, assigned_to=self.employee)
        self.assertEqual(error_code(self.cancel(started.id)), "request_not_cancellable")
        self.assertEqual(error_code(self.cancel(self.draft_id())), "request_not_cancellable")


class OwnFilesTests(SubmissionTestCase):
    """FR-ARC-03 The citizen opens the documents of their own requests only."""

    def test_own_documents_and_result_open_for_their_owner_only(self):
        request = make_request(self.service, self.citizen, with_attachment=True)
        attachment_id = request.attachments.first().id
        response = self.client.get(reverse("my-requests-attachment", args=[request.id, attachment_id]))
        self.assertEqual((response.status_code, response["Content-Type"]), (200, "application/pdf"))
        other = logged_in_client(make_user(ROLE_CITIZEN))
        self.assertEqual(
            other.get(reverse("my-requests-attachment", args=[request.id, attachment_id])).status_code, 404
        )
        self.assertEqual(self.client.get(reverse("my-requests-result-document", args=[request.id])).status_code, 404)
        RequestRepository.save(request, result_document=pdf_file("result.pdf"))
        result = self.client.get(reverse("my-requests-result-document", args=[request.id]))
        self.assertEqual(result.status_code, 200)

from datetime import timedelta
from io import StringIO

from django.core.management import call_command
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from apps.accounts.tests.helpers import error_code, logged_in_client, make_department, make_user
from apps.archive.models import ArchivedRequest, ImmutableArchiveError
from apps.audit.models import ActivityLog
from apps.requests.models import Request
from apps.requests.repositories import RequestRepository
from apps.requests.tests.helpers import make_request, pdf_file
from apps.services.tests.helpers import make_service
from shared.constants import ROLE_CITIZEN, ROLE_DEPT_MANAGER, ROLE_EMPLOYEE, ROLE_SYSTEM_ADMIN


class ArchiveTestCase(APITestCase):
    def setUp(self):
        self.municipality = make_department("Municipality")
        self.traffic = make_department("Traffic")
        self.employee = make_user(ROLE_EMPLOYEE, department=self.municipality)
        self.manager = make_user(ROLE_DEPT_MANAGER, department=self.municipality)
        self.traffic_employee = make_user(ROLE_EMPLOYEE, department=self.traffic)
        self.admin = make_user(ROLE_SYSTEM_ADMIN)
        self.citizen = make_user(ROLE_CITIZEN, full_name="Rana Khoury", national_id="01234567890")
        self.rental = make_service(self.municipality, name="Rental Contract")
        self.licence = make_service(self.traffic, name="Driving Licence")
        self.client = logged_in_client(self.employee)

    def complete(self, request, employee=None):
        return logged_in_client(employee or self.employee).post(
            reverse("requests-complete", args=[request.id]), {"result_document": pdf_file()}, format="multipart"
        )

    def reject(self, request, employee=None):
        return logged_in_client(employee or self.employee).post(
            reverse("requests-reject", args=[request.id]), {"reason": "The lease is not signed."}, format="json"
        )

    def closed(self, service=None, employee=None, decision="complete"):
        employee = employee or self.employee
        request = make_request(service or self.rental, self.citizen, assigned_to=employee, with_attachment=True)
        (self.complete if decision == "complete" else self.reject)(request, employee)
        return request

    def search(self, client=None, **params):
        response = (client or self.client).get(reverse("archive-list"), params)
        return [row["reference_number"] for row in response.json()["data"]["requests"]]


class ArchivingTests(ArchiveTestCase):
    """FR-ARC-01 Completed and rejected requests are kept with their documents and decisions."""

    def test_a_completed_request_is_archived_with_everything_it_had(self):
        request = self.closed()
        entry = ArchivedRequest.objects.get(request=request)
        self.assertEqual(
            (entry.reference_number, entry.final_status, entry.citizen_name, entry.department_id),
            (request.reference_number, "COMPLETED", "Rana Khoury", self.municipality.id),
        )
        record = entry.record
        self.assertEqual(
            record["form_answers"], [{"label": "Purpose", "field_type": "TEXT", "value": "Family housing"}]
        )
        self.assertEqual([a["name"] for a in record["attachments"]], ["Lease contract"])
        self.assertTrue(record["decision"]["has_result_document"])
        self.assertEqual(record["decision"]["decided_by"]["id"], self.employee.id)
        self.assertEqual(record["payment"], {"amount": 0, "state": "NOT_REQUIRED"})
        self.assertTrue(ActivityLog.objects.filter(action="REQUEST_ARCHIVED", entity_id=request.id).exists())

    def test_a_rejected_request_is_archived_with_its_reason(self):
        entry = ArchivedRequest.objects.get(request=self.closed(decision="reject"))
        self.assertEqual(
            (entry.final_status, entry.record["decision"]["rejection_reason"]), ("REJECTED", "The lease is not signed.")
        )

    def test_a_cancelled_request_is_not_archived(self):
        request = make_request(self.rental, self.citizen, status=Request.STATUS_NEW)
        logged_in_client(self.citizen).post(reverse("my-requests-cancel", args=[request.id]))
        self.assertFalse(ArchivedRequest.objects.exists())

    def test_an_archived_request_cannot_be_changed_or_deleted(self):
        entry = ArchivedRequest.objects.get(request=self.closed())
        entry.final_status = "REJECTED"
        for attempt in (entry.save, entry.delete, ArchivedRequest.objects.all().delete):
            with self.assertRaises(ImmutableArchiveError):
                attempt()
        with self.assertRaises(ImmutableArchiveError):
            ArchivedRequest.objects.update(final_status="REJECTED")

    def test_requests_closed_before_the_archive_existed_are_archived_once(self):
        request = make_request(self.rental, self.citizen, status=Request.STATUS_REJECTED)
        RequestRepository.save(request, closed_at=timezone.now(), rejection_reason="Closed earlier.")
        call_command("archive_closed_requests", stdout=StringIO())
        call_command("archive_closed_requests", stdout=StringIO())
        self.assertEqual(ArchivedRequest.objects.filter(request=request).count(), 1)


class ArchiveSearchTests(ArchiveTestCase):
    """FR-ARC-02 Search by reference number, citizen, service or date, within the user's scope."""

    def setUp(self):
        super().setUp()
        self.completed = self.closed()
        self.rejected = self.closed(decision="reject")
        self.traffic_closed = self.closed(self.licence, self.traffic_employee)

    def test_search_by_reference_citizen_national_id_and_service(self):
        self.assertEqual(self.search(search=self.completed.reference_number), [self.completed.reference_number])
        self.assertEqual(len(self.search(search="rana")), 2)
        self.assertEqual(len(self.search(search="01234567890")), 2)
        self.assertEqual(len(self.search(search="rental")), 2)
        self.assertEqual(self.search(search="لا يوجد"), [])

    def test_filter_by_final_status_and_closing_date(self):
        self.assertEqual(self.search(status="REJECTED"), [self.rejected.reference_number])
        today = timezone.localdate()
        self.assertEqual(len(self.search(closed_from=today, closed_to=today)), 2)
        self.assertEqual(self.search(closed_from=today + timedelta(days=1)), [])
        response = self.client.get(
            reverse("archive-list"), {"closed_from": today, "closed_to": today - timedelta(days=1)}
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_each_department_searches_its_own_archive(self):
        self.assertEqual(len(self.search(client=logged_in_client(self.manager))), 2)
        self.assertEqual(
            self.search(client=logged_in_client(self.traffic_employee)), [self.traffic_closed.reference_number]
        )
        admin = logged_in_client(self.admin)
        self.assertEqual(len(self.search(client=admin)), 3)
        self.assertEqual(
            self.search(client=admin, department_id=self.traffic.id), [self.traffic_closed.reference_number]
        )
        self.assertEqual(logged_in_client(self.citizen).get(reverse("archive-list")).status_code, 403)
        self.assertEqual(APIClient().get(reverse("archive-list")).status_code, 401)

    def test_an_entry_of_another_department_is_not_found_and_recorded(self):
        entry = ArchivedRequest.objects.get(request=self.completed)
        detail = self.client.get(reverse("archive-detail", args=[entry.id])).json()["data"]["request"]
        self.assertEqual((detail["request_id"], detail["record"]["service_version"]), (self.completed.id, 1))
        response = logged_in_client(self.traffic_employee).get(reverse("archive-detail", args=[entry.id]))
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(ActivityLog.objects.filter(action="UNAUTHORIZED_ACCESS_ATTEMPT", entity_id=entry.id).exists())


class ArchiveFilesTests(ArchiveTestCase):
    """FR-ARC-03 Archived documents open for the applicant, the department's staff and the System Administrator."""

    def test_archived_files_keep_their_access_rules(self):
        request = self.closed()
        attachment_id = ArchivedRequest.objects.get(request=request).record["attachments"][0]["id"]
        url = reverse("requests-attachment-file", args=[request.id, attachment_id])
        for user in (self.employee, self.manager, self.admin):
            self.assertEqual(logged_in_client(user).get(url).status_code, 200)
        self.assertEqual(logged_in_client(self.traffic_employee).get(url).status_code, 404)
        own = reverse("my-requests-attachment", args=[request.id, attachment_id])
        self.assertEqual(logged_in_client(self.citizen).get(own).status_code, 200)
        other = logged_in_client(make_user(ROLE_CITIZEN))
        self.assertEqual(error_code(other.get(own)), "not_found")

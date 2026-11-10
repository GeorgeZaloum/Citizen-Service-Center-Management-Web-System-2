from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.tests.helpers import error_code, logged_in_client, make_department, make_user
from apps.audit.models import ActivityLog
from apps.notifications.models import Notification
from apps.payments.models import Payment
from apps.requests.models import Request, RequestStatusChange
from apps.services.tests.helpers import make_service
from shared.constants import ROLE_CITIZEN, ROLE_DEPT_MANAGER, ROLE_EMPLOYEE, ROLE_SYSTEM_ADMIN

from .helpers import make_request


class AssignmentTestCase(APITestCase):
    def setUp(self):
        self.municipality = make_department("Municipality")
        self.traffic = make_department("Traffic")
        self.employee = make_user(ROLE_EMPLOYEE, department=self.municipality, full_name="Samer Haddad")
        self.colleague = make_user(ROLE_EMPLOYEE, department=self.municipality, full_name="Lina Saleh")
        self.manager = make_user(ROLE_DEPT_MANAGER, department=self.municipality)
        self.traffic_employee = make_user(ROLE_EMPLOYEE, department=self.traffic)
        self.traffic_manager = make_user(ROLE_DEPT_MANAGER, department=self.traffic)
        self.admin = make_user(ROLE_SYSTEM_ADMIN)
        self.citizen = make_user(ROLE_CITIZEN, full_name="Rana Khoury")
        self.service = make_service(self.municipality, name="Rental Contract")
        self.request = make_request(self.service, self.citizen, status=Request.STATUS_NEW)
        self.client = logged_in_client(self.employee)

    def take(self, request=None, client=None):
        return (client or self.client).post(reverse("requests-take", args=[(request or self.request).id]))

    def reassign(self, employee_id, reason="The employee is on leave.", request=None, client=None):
        return (client or logged_in_client(self.manager)).post(
            reverse("requests-reassign", args=[(request or self.request).id]),
            {"employee_id": employee_id, "reason": reason},
            format="json",
        )

    def listed(self, client, **query):
        response = client.get(reverse("requests-list"), query)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        return response.json()["data"]["requests"]

    def logged(self, action):
        return ActivityLog.objects.filter(action=action).count()

    def paid_service_request(self):
        return make_request(make_service(self.municipality, fee=15), self.citizen, status=Request.STATUS_NEW)


class ViewDepartmentRequestsTests(AssignmentTestCase):
    """UC-44 View Department Requests."""

    def test_only_the_department_oldest_first_with_what_the_employee_needs(self):
        second = make_request(self.service, self.citizen, status=Request.STATUS_NEW)
        make_request(make_service(self.traffic), self.citizen, status=Request.STATUS_NEW)
        rows = self.listed(self.client)
        self.assertEqual([row["id"] for row in rows], [self.request.id, second.id])
        self.assertIsNone(rows[0]["assigned_to"])
        self.assertEqual(rows[0]["payment_state"], "NOT_REQUIRED")
        self.assertIsNotNone(rows[0]["due_at"])
        self.assertEqual(rows[0]["actions"], ["TAKE"])

    def test_filters_stay_inside_the_department(self):
        taken = make_request(self.service, self.citizen, assigned_to=self.employee)
        self.assertEqual([row["id"] for row in self.listed(self.client, assigned_to_me=True)], [taken.id])
        self.assertEqual([row["id"] for row in self.listed(self.client, unassigned=True)], [self.request.id])
        self.assertEqual([row["id"] for row in self.listed(self.client, status=Request.STATUS_IN_PROGRESS)], [taken.id])
        self.assertEqual(self.listed(self.client, department=self.traffic.id), [])

    def test_2a_4a_empty_lists(self):
        self.assertEqual(self.listed(logged_in_client(self.traffic_employee)), [])
        self.assertEqual(self.listed(self.client, search="no such request"), [])


class TakeRequestTests(AssignmentTestCase):
    """UC-45 Take Request."""

    def test_taking_a_new_request_assigns_and_moves_it_to_in_progress(self):
        response = self.take()
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()["data"]["request"]
        self.assertEqual(data["status"], Request.STATUS_IN_PROGRESS)
        self.assertEqual(data["assigned_to"]["id"], self.employee.id)
        self.assertIn("REJECT", data["decisions"])
        step = RequestStatusChange.objects.filter(request=self.request).last()
        self.assertEqual((step.from_status, step.to_status), (Request.STATUS_NEW, Request.STATUS_IN_PROGRESS))
        entry = ActivityLog.objects.get(action=ActivityLog.ACTION_REQUEST_TAKEN)
        self.assertEqual(entry.old_value, {"status": Request.STATUS_NEW})
        self.assertEqual(entry.new_value["assigned_to"], self.employee.id)

    def test_a_released_open_request_keeps_its_status(self):
        released = make_request(self.service, self.citizen, status=Request.STATUS_AWAITING_DOCUMENTS)
        self.assertEqual(self.take(released).status_code, status.HTTP_200_OK)
        released.refresh_from_db()
        self.assertEqual(
            (released.status, released.assigned_to_id), (Request.STATUS_AWAITING_DOCUMENTS, self.employee.id)
        )
        self.assertEqual(self.logged(ActivityLog.ACTION_REQUEST_TAKEN), 1)

    def test_2a_a_second_employee_cannot_take_it(self):
        self.take()
        response = self.take(client=logged_in_client(self.colleague))
        self.assertEqual((response.status_code, error_code(response)), (409, "request_already_assigned"))
        self.request.refresh_from_db()
        self.assertEqual(self.request.assigned_to_id, self.employee.id)

    def test_2b_a_paid_service_waits_for_its_payment_and_the_attempt_is_recorded(self):
        unpaid = self.paid_service_request()
        self.assertEqual(self.listed(self.client, search=unpaid.reference_number)[0]["actions"], [])
        response = self.take(unpaid)
        self.assertEqual((response.status_code, error_code(response)), (409, "payment_not_confirmed"))
        unpaid.refresh_from_db()
        self.assertIsNone(unpaid.assigned_to_id)
        self.assertEqual(self.logged(ActivityLog.ACTION_REQUEST_TAKE_REFUSED), 1)

    def test_a_confirmed_payment_opens_the_request(self):
        paid = self.paid_service_request()
        Payment.objects.create(
            request=paid,
            department=self.municipality,
            citizen=self.citizen,
            amount=15,
            gateway="stripe",
            status=Payment.STATUS_SUCCEEDED,
        )
        self.assertEqual(self.take(paid).status_code, status.HTTP_200_OK)

    def test_2c_another_department_is_not_found_and_recorded(self):
        response = self.take(client=logged_in_client(self.traffic_employee))
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.logged(ActivityLog.ACTION_UNAUTHORIZED_ACCESS), 1)

    def test_2d_a_closed_request_cannot_be_taken(self):
        closed = make_request(self.service, self.citizen, status=Request.STATUS_CANCELLED)
        response = self.take(closed)
        self.assertEqual((response.status_code, error_code(response)), (409, "request_not_open"))

    def test_only_employees_take_requests(self):
        for user in (self.manager, self.admin, self.citizen):
            self.assertEqual(self.take(client=logged_in_client(user)).status_code, status.HTTP_403_FORBIDDEN)


class FollowDepartmentRequestsTests(AssignmentTestCase):
    """UC-46 Follow Department Requests."""

    def test_the_manager_follows_the_department_by_status_and_employee(self):
        taken = make_request(self.service, self.citizen, assigned_to=self.employee)
        client = logged_in_client(self.manager)
        self.assertEqual(len(self.listed(client)), 2)
        rows = self.listed(client, assigned_to=self.employee.id)
        self.assertEqual([row["id"] for row in rows], [taken.id])
        self.assertEqual(rows[0]["assigned_to"]["full_name"], "Samer Haddad")
        self.assertEqual(rows[0]["actions"], ["REASSIGN"])

    def test_overdue_requests_are_marked(self):
        Request.objects.filter(id=self.request.id).update(due_at="2020-01-05T10:00:00Z")
        self.assertTrue(self.listed(logged_in_client(self.manager))[0]["is_overdue"])

    def test_the_detail_offers_reassign_without_the_decisions(self):
        taken = make_request(self.service, self.citizen, assigned_to=self.employee)
        data = logged_in_client(self.manager).get(reverse("requests-detail", args=[taken.id])).json()["data"]["request"]
        self.assertEqual((data["decisions"], data["actions"]), ([], ["REASSIGN"]))

    def test_4a_a_request_of_another_department_is_not_found_and_recorded(self):
        response = logged_in_client(self.traffic_manager).get(reverse("requests-detail", args=[self.request.id]))
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.logged(ActivityLog.ACTION_UNAUTHORIZED_ACCESS), 1)


class ReassignRequestTests(AssignmentTestCase):
    """UC-47 Reassign Request."""

    def setUp(self):
        super().setUp()
        self.held = make_request(self.service, self.citizen, assigned_to=self.employee)

    def test_employees_are_listed_with_their_open_requests_without_the_current_one(self):
        make_request(self.service, self.citizen, assigned_to=self.colleague)
        response = logged_in_client(self.manager).get(reverse("requests-assignable-employees", args=[self.held.id]))
        employees = response.json()["data"]["employees"]
        self.assertEqual([(row["id"], row["open_requests"]) for row in employees], [(self.colleague.id, 1)])

    def test_2a_no_other_active_employee_gives_an_empty_list(self):
        self.colleague.status = "DISABLED"
        self.colleague.save()
        response = logged_in_client(self.manager).get(reverse("requests-assignable-employees", args=[self.held.id]))
        self.assertEqual(response.json()["data"]["employees"], [])

    def test_the_request_moves_and_both_employees_are_told_inside_the_system(self):
        response = self.reassign(self.colleague.id, request=self.held)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.held.refresh_from_db()
        self.assertEqual((self.held.assigned_to_id, self.held.status), (self.colleague.id, Request.STATUS_IN_PROGRESS))
        entry = ActivityLog.objects.get(action=ActivityLog.ACTION_REQUEST_REASSIGNED)
        self.assertEqual(entry.new_value["previous"], self.employee.id)
        self.assertEqual(entry.new_value["assigned_to"], self.colleague.id)
        self.assertEqual(entry.new_value["reason"], "The employee is on leave.")
        told = Notification.objects.filter(event=Notification.EVENT_REQUEST_REASSIGNED, request=self.held)
        self.assertEqual(set(told.values_list("user_id", flat=True)), {self.employee.id, self.colleague.id})

    def test_only_the_new_employee_decides_from_now_on(self):
        self.reassign(self.colleague.id, request=self.held)
        url = reverse("requests-reject", args=[self.held.id])
        response = self.client.post(url, {"reason": "The documents are not complete."}, format="json")
        self.assertEqual((response.status_code, error_code(response)), (409, "request_not_assigned"))

    def test_a_new_settled_request_moves_to_in_progress(self):
        self.assertEqual(self.reassign(self.colleague.id).status_code, status.HTTP_200_OK)
        self.request.refresh_from_db()
        self.assertEqual(self.request.status, Request.STATUS_IN_PROGRESS)

    def test_4a_employee_or_reason_missing(self):
        self.assertEqual(self.reassign(self.colleague.id, reason="   ", request=self.held).status_code, 400)
        client = logged_in_client(self.manager)
        url = reverse("requests-reassign", args=[self.held.id])
        self.assertEqual(client.post(url, {"reason": "On leave."}, format="json").status_code, 400)
        self.held.refresh_from_db()
        self.assertEqual(self.held.assigned_to_id, self.employee.id)

    def test_4b_an_employee_of_another_department_is_refused_and_recorded(self):
        response = self.reassign(self.traffic_employee.id, request=self.held)
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.logged(ActivityLog.ACTION_UNAUTHORIZED_ACCESS), 1)
        self.held.refresh_from_db()
        self.assertEqual(self.held.assigned_to_id, self.employee.id)

    def test_4b_a_deactivated_employee_is_refused(self):
        self.colleague.status = "DISABLED"
        self.colleague.save()
        self.assertEqual(self.reassign(self.colleague.id, request=self.held).status_code, status.HTTP_404_NOT_FOUND)

    def test_4c_a_closed_or_unpaid_new_request_is_refused(self):
        closed = make_request(self.service, self.citizen, status=Request.STATUS_REJECTED)
        response = self.reassign(self.colleague.id, request=closed)
        self.assertEqual((response.status_code, error_code(response)), (409, "request_not_open"))
        response = self.reassign(self.colleague.id, request=self.paid_service_request())
        self.assertEqual((response.status_code, error_code(response)), (409, "payment_not_confirmed"))

    def test_the_same_employee_is_refused(self):
        self.assertEqual(self.reassign(self.employee.id, request=self.held).status_code, 400)

    def test_another_department_is_not_found_and_only_managers_reassign(self):
        client = logged_in_client(self.traffic_manager)
        self.assertEqual(self.reassign(self.traffic_employee.id, request=self.held, client=client).status_code, 404)
        for user in (self.employee, self.admin, self.citizen):
            self.assertEqual(
                self.reassign(self.colleague.id, request=self.held, client=logged_in_client(user)).status_code, 403
            )


class ViewAllRequestsTests(AssignmentTestCase):
    """UC-48 View All Requests."""

    def test_every_department_with_the_department_filter(self):
        other = make_request(make_service(self.traffic), self.citizen, status=Request.STATUS_NEW)
        client = logged_in_client(self.admin)
        self.assertEqual({row["id"] for row in self.listed(client)}, {self.request.id, other.id})
        self.assertEqual([row["id"] for row in self.listed(client, department=self.traffic.id)], [other.id])
        self.assertEqual(self.listed(client)[0]["actions"], [])

    def test_drafts_are_never_listed(self):
        make_request(self.service, self.citizen, status=Request.STATUS_DRAFT)
        self.assertEqual(len(self.listed(logged_in_client(self.admin))), 1)

    def test_the_administrator_views_but_never_processes(self):
        taken = make_request(self.service, self.citizen, assigned_to=self.employee)
        client = logged_in_client(self.admin)
        detail = client.get(reverse("requests-detail", args=[taken.id])).json()["data"]["request"]
        self.assertEqual((detail["decisions"], detail["actions"]), ([], []))
        response = client.post(
            reverse("requests-reject", args=[taken.id]), {"reason": "Not acceptable here."}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)


class ReleaseOpenRequestsTests(AssignmentTestCase):
    """UC-16, UC-17: the open requests of an employee who leaves return to the unassigned list."""

    def setUp(self):
        super().setUp()
        self.held = make_request(self.service, self.citizen, assigned_to=self.employee)
        self.done = make_request(self.service, self.citizen, status=Request.STATUS_REJECTED, assigned_to=self.employee)

    def assert_released(self):
        self.held.refresh_from_db()
        self.done.refresh_from_db()
        self.assertIsNone(self.held.assigned_to_id)
        self.assertEqual(self.held.status, Request.STATUS_IN_PROGRESS)
        self.assertEqual(self.done.assigned_to_id, self.employee.id)
        self.assertEqual(self.logged(ActivityLog.ACTION_REQUEST_RELEASED), 1)

    def test_deactivating_an_employee_releases_the_open_requests(self):
        url = reverse("user-status", args=[self.employee.id])
        response = logged_in_client(self.manager).patch(
            url, {"status": "DISABLED", "reason": "Left the center."}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assert_released()

    def test_transferring_an_employee_releases_the_open_requests(self):
        url = reverse("user-transfer", args=[self.employee.id])
        response = logged_in_client(self.admin).post(url, {"department_id": self.traffic.id}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assert_released()

    def test_a_released_request_can_be_taken_again(self):
        url = reverse("user-status", args=[self.employee.id])
        logged_in_client(self.manager).patch(url, {"status": "DISABLED", "reason": "Left the center."}, format="json")
        self.assertEqual(self.take(self.held, client=logged_in_client(self.colleague)).status_code, status.HTTP_200_OK)

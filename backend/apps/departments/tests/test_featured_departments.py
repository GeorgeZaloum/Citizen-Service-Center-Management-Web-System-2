from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from apps.accounts.tests.helpers import error_code, logged_in_client, make_department, make_user
from apps.audit.models import ActivityLog
from apps.departments.models import Department
from shared.constants import ROLE_CITIZEN, ROLE_DEPT_MANAGER, ROLE_SYSTEM_ADMIN

NOTICE = {"kind": "CLOSED", "title": "Closed", "message": "This department is closing, go to the counter."}


class FeaturedTestCase(APITestCase):
    url = reverse("departments-featured")
    public_url = reverse("catalog-featured-departments")

    def setUp(self):
        self.civil = make_department("Civil Registry")
        self.traffic = make_department("Traffic")
        self.water = make_department("Water")
        self.housing = make_department("Housing")
        self.admin = make_user(ROLE_SYSTEM_ADMIN)
        self.client = logged_in_client(self.admin)

    def feature(self, *departments):
        return self.client.put(self.url, {"department_ids": [d.id for d in departments]}, format="json")

    def public_ids(self):
        return [d["id"] for d in APIClient().get(self.public_url).json()["data"]["departments"]]


class FeaturedDepartmentsTests(FeaturedTestCase):
    """The System Administrator chooses at most three active departments for the landing page."""

    def test_the_order_of_the_list_is_the_display_order(self):
        response = self.feature(self.water, self.civil, self.traffic)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [(d["id"], d["featured_order"]) for d in response.json()["data"]["departments"]],
            [(self.water.id, 1), (self.civil.id, 2), (self.traffic.id, 3)],
        )
        public = APIClient().get(self.public_url).json()["data"]["departments"]
        self.assertEqual([d["id"] for d in public], [self.water.id, self.civil.id, self.traffic.id])
        self.assertEqual(
            set(public[0]),
            {
                "id",
                "name",
                "description",
                "authority",
                "name_en",
                "description_en",
                "authority_en",
                "icon",
                "service_count",
                "available",
                "notice",
                "featured_order",
            },
        )
        entry = ActivityLog.objects.get(action="FEATURED_DEPARTMENTS_UPDATED")
        self.assertEqual(entry.old_value, {"department_ids": []})
        self.assertEqual(entry.new_value, {"department_ids": [self.water.id, self.civil.id, self.traffic.id]})

    def test_reordering_and_clearing(self):
        self.feature(self.civil, self.traffic)
        self.feature(self.traffic, self.civil)
        self.assertEqual(self.public_ids(), [self.traffic.id, self.civil.id])
        self.assertEqual(self.feature().status_code, status.HTTP_200_OK)
        self.assertEqual(self.public_ids(), [])
        self.assertEqual(ActivityLog.objects.filter(action="FEATURED_DEPARTMENTS_UPDATED").count(), 3)

    def test_saving_the_same_list_logs_nothing(self):
        self.feature(self.civil)
        self.feature(self.civil)
        self.assertEqual(ActivityLog.objects.filter(action="FEATURED_DEPARTMENTS_UPDATED").count(), 1)

    def test_validation(self):
        response = self.feature(self.civil, self.traffic, self.water, self.housing)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("department_ids", response.json()["error"]["details"])
        response = self.client.put(self.url, {"department_ids": [self.civil.id, self.civil.id]}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        response = self.client.put(self.url, {"department_ids": [999999]}, format="json")
        self.assertEqual(error_code(response), "department_not_found")
        suspended = make_department("Suspended", Department.STATUS_SUSPENDED)
        self.assertEqual(error_code(self.feature(self.civil, suspended)), "department_not_active")
        self.assertEqual(self.public_ids(), [])

    def test_only_the_system_administrator_chooses(self):
        manager = make_user(ROLE_DEPT_MANAGER, department=self.civil)
        for client in (logged_in_client(manager), logged_in_client(make_user(ROLE_CITIZEN))):
            self.assertEqual(
                client.put(self.url, {"department_ids": [self.civil.id]}, format="json").status_code,
                status.HTTP_403_FORBIDDEN,
            )
        self.assertIn(
            APIClient().put(self.url, {"department_ids": []}, format="json").status_code,
            (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN),
        )
        self.assertEqual(APIClient().get(self.public_url).status_code, status.HTTP_200_OK)

    def test_admin_lists_show_the_featured_order(self):
        self.feature(self.traffic)
        rows = self.client.get(reverse("departments-list-create")).json()["data"]["departments"]
        self.assertEqual({d["name"]: d["featured_order"] for d in rows}["Traffic"], 1)
        detail = self.client.get(reverse("departments-detail", args=[self.civil.id])).json()["data"]["department"]
        self.assertIsNone(detail["featured_order"])
        rows = self.client.get(reverse("departments-list-create"), {"ordering": "featured_order"}).json()
        self.assertTrue(rows["success"])


class AutoUnfeatureTests(FeaturedTestCase):
    """A department that leaves ACTIVE leaves the landing page, and the ones after it move up."""

    def setUp(self):
        super().setUp()
        self.feature(self.civil, self.traffic, self.water)

    def assert_featured(self, *departments):
        self.assertEqual(self.public_ids(), [d.id for d in departments])
        orders = list(Department.objects.filter(featured_order__isnull=False).order_by("featured_order"))
        self.assertEqual([d.featured_order for d in orders], list(range(1, len(departments) + 1)))

    def test_suspending(self):
        response = self.client.patch(
            reverse("departments-status", args=[self.civil.id]), {"status": "SUSPENDED"}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assert_featured(self.traffic, self.water)
        entry = ActivityLog.objects.filter(action="FEATURED_DEPARTMENTS_UPDATED").latest("id")
        self.assertEqual(entry.new_value["reason"], "DEPARTMENT_LEFT_ACTIVE")
        self.assertEqual(entry.entity_id, self.civil.id)
        # Activating it again does not feature it again: the administrator chooses.
        self.client.patch(reverse("departments-status", args=[self.civil.id]), {"status": "ACTIVE"}, format="json")
        self.assert_featured(self.traffic, self.water)

    def test_scheduling_a_closure(self):
        response = self.client.post(
            reverse("departments-closure", args=[self.traffic.id]),
            {"deadline": "2099-01-05", "reason": "Merged into another department.", "notice": NOTICE},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.json())
        self.assert_featured(self.civil, self.water)

    def test_deleting_a_department(self):
        self.water.status = Department.STATUS_SUSPENDED
        self.water.save(update_fields=["status"])  # featured by mistake outside the service
        response = self.client.delete(
            reverse("departments-detail", args=[self.water.id]), {"confirm_name": "Water"}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assert_featured(self.civil, self.traffic)

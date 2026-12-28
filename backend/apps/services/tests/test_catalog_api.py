from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from apps.accounts.tests.helpers import error_code, logged_in_client, make_department, make_user
from apps.departments.models import Department
from apps.services.models import Service
from shared.constants import ROLE_CITIZEN, ROLE_EMPLOYEE

from .helpers import make_service


class CatalogTestCase(APITestCase):
    def setUp(self):
        self.municipality = make_department("Municipality")
        self.traffic = make_department("Traffic")
        self.rental = make_service(self.municipality, name="Rental Contract", fee=15000, stamp_value=500)
        self.licence = make_service(self.traffic, name="Driving Licence Renewal")
        self.client = APIClient()


class BrowseCatalogTests(CatalogTestCase):
    """UC-27 Browse Service Catalog."""

    url = reverse("catalog-list")

    def names(self, **params):
        return [s["name"] for s in self.client.get(self.url, params).json()["data"]["services"]]

    def test_public_list_of_active_services_grouped_by_department(self):
        make_service(self.municipality, name="Draft One", status=Service.STATUS_DRAFT)
        make_service(self.municipality, name="Stopped One", status=Service.STATUS_SUSPENDED)
        closed = make_department("Closed", status=Department.STATUS_SUSPENDED)
        make_service(closed, name="Hidden By Department")
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        services = response.json()["data"]["services"]
        self.assertEqual([s["name"] for s in services], ["Rental Contract", "Driving Licence Renewal"])
        self.assertEqual((services[0]["department_name"], services[0]["fee"]), ("Municipality", 15000))

    def test_search_and_department_filter(self):
        self.assertEqual(self.names(search="licence"), ["Driving Licence Renewal"])
        self.assertEqual(self.names(department_id=self.municipality.id), ["Rental Contract"])
        Service.objects.filter(id=self.licence.id).update(name="رخصة قيادة", name_en="Driving Permit")
        self.assertEqual(self.names(search="permit"), ["رخصة قيادة"])

    def test_2a_no_active_service(self):
        Service.objects.update(status=Service.STATUS_SUSPENDED)
        self.assertEqual(self.names(), [])

    def test_4a_no_match(self):
        self.assertEqual(self.names(search="passport"), [])


class ServiceDetailsTests(CatalogTestCase):
    """UC-28 View Service Details."""

    def url(self, service):
        return reverse("catalog-detail", args=[service.id])

    def test_details_with_fields_attachments_and_fees(self):
        data = self.client.get(self.url(self.rental)).json()["data"]
        service = data["service"]
        self.assertEqual((service["fee"], service["stamp_value"], service["is_free"]), (15000, 500, False))
        self.assertEqual([f["label"] for f in service["form_fields"]], ["Purpose"])
        self.assertEqual(service["required_attachments"][0]["allowed_types"], ["PDF"])
        self.assertEqual((service["department_name"], service["version"]), ("Municipality", 1))

    def test_apply_is_available_to_a_logged_in_citizen(self):
        client = logged_in_client(make_user(ROLE_CITIZEN))
        self.assertEqual(client.get(self.url(self.rental)).json()["data"]["apply"], "AVAILABLE")

    def test_2a_unavailable_service(self):
        self.rental.status = Service.STATUS_SUSPENDED
        self.rental.save()
        response = self.client.get(self.url(self.rental))
        self.assertEqual((response.status_code, error_code(response)), (404, "service_unavailable"))

    def test_4a_visitor_must_log_in(self):
        self.assertEqual(self.client.get(self.url(self.rental)).json()["data"]["apply"], "LOGIN_REQUIRED")

    def test_4b_staff_cannot_apply(self):
        client = logged_in_client(make_user(ROLE_EMPLOYEE, department=self.municipality))
        self.assertEqual(client.get(self.url(self.rental)).json()["data"]["apply"], "CITIZENS_ONLY")


class CatalogDepartmentsTests(CatalogTestCase):
    """The public list of departments behind the landing page cards and the catalog filter."""

    url = reverse("catalog-departments")

    def test_lists_every_active_department_with_its_active_services(self):
        make_service(self.municipality, name="Draft One", status=Service.STATUS_DRAFT)
        new = make_department("New Department")
        make_department("Closed", status=Department.STATUS_SUSPENDED)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        departments = {d["name"]: d["service_count"] for d in response.json()["data"]["departments"]}
        self.assertEqual(departments, {"Municipality": 1, "New Department": 0, "Traffic": 1})
        self.assertEqual(new.status, Department.STATUS_ACTIVE)

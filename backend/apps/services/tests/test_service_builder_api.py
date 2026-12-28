from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.tests.helpers import error_code, logged_in_client, make_department, make_user
from apps.audit.models import ActivityLog
from apps.services.models import Service, ServiceVersion
from shared.constants import ROLE_DEPT_MANAGER, ROLE_EMPLOYEE, ROLE_SYSTEM_ADMIN

from .helpers import make_service, make_stamp


class ServiceTestCase(APITestCase):
    def setUp(self):
        self.municipality = make_department("Municipality")
        self.traffic = make_department("Traffic")
        self.manager = make_user(ROLE_DEPT_MANAGER, department=self.municipality)
        self.traffic_manager = make_user(ROLE_DEPT_MANAGER, department=self.traffic)
        self.admin = make_user(ROLE_SYSTEM_ADMIN)
        self.client = logged_in_client(self.manager)

    def detail(self, service):
        return self.client.get(reverse("services-detail", args=[service.id])).json()["data"]["service"]

    def logged(self, action):
        return ActivityLog.objects.filter(action=action).count()


SERVICE = {"name": "Rental Contract", "description": "Registers a rental contract.", "completion_days": 5, "fee": 15000}


class CreateServiceTests(ServiceTestCase):
    """UC-20 Create Service."""

    url = reverse("services-list-create")

    def test_creates_a_draft_of_the_managers_department(self):
        fiscal, crescent = make_stamp("FISCAL", 3), make_stamp("RED_CRESCENT", 2)
        stamps = [{"stamp_type_id": fiscal.id, "quantity": 2}, {"stamp_type_id": crescent.id, "quantity": 1}]
        response = self.client.post(self.url, {**SERVICE, "stamps": stamps}, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        service = response.json()["data"]["service"]
        self.assertEqual((service["status"], service["department_id"]), ("DRAFT", self.municipality.id))
        # The stamp value is computed from the stamps: 2 × 3 + 1 × 2.
        self.assertEqual((service["fee"], service["stamp_value"], service["total_cost"]), (15000, 8, 15008))
        self.assertEqual(
            [(s["code"], s["quantity"], s["total"]) for s in service["stamps"]],
            [("FISCAL", 2, 6), ("RED_CRESCENT", 1, 2)],
        )
        self.assertEqual(service["current_version"], 0)
        self.assertIn("PUBLISH", service["actions"])
        self.assertEqual(self.logged("SERVICE_CREATED"), 1)

    def test_free_of_charge_sets_fee_and_stamps_to_zero(self):
        stamps = [{"stamp_type_id": make_stamp("FISCAL", 3).id, "quantity": 1}]
        response = self.client.post(self.url, {**SERVICE, "stamps": stamps, "is_free": True}, format="json")
        service = response.json()["data"]["service"]
        self.assertEqual((service["fee"], service["stamp_value"], service["is_free"]), (0, 0, True))

    def test_4a_missing_fields_or_invalid_numbers(self):
        response = self.client.post(self.url, {"name": "", "completion_days": 0, "fee": -1}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(set(response.json()["error"]["details"]), {"name", "description", "completion_days", "fee"})
        self.assertFalse(Service.objects.exists())

    def test_4a_unknown_repeated_or_out_of_range_stamps(self):
        fiscal = make_stamp("FISCAL", 3)
        for stamps in (
            [{"stamp_type_id": 999, "quantity": 1}],
            [{"stamp_type_id": fiscal.id, "quantity": 1}, {"stamp_type_id": fiscal.id, "quantity": 2}],
            [{"stamp_type_id": fiscal.id, "quantity": 0}],
        ):
            response = self.client.post(self.url, {**SERVICE, "stamps": stamps}, format="json")
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertIn("stamps", response.json()["error"]["details"])
        self.assertFalse(Service.objects.exists())

    def test_stamp_kinds_are_listed_with_their_prices(self):
        make_stamp("FISCAL", 3)
        stamps = self.client.get(reverse("stamp-types")).json()["data"]["stamp_types"]
        self.assertEqual([(s["code"], s["price"]) for s in stamps], [("FISCAL", 3)])

    def test_4b_name_used_in_the_same_department(self):
        make_service(self.municipality, name="Rental Contract")
        response = self.client.post(self.url, {**SERVICE, "name": "rental contract"}, format="json")
        self.assertEqual(error_code(response), "service_name_taken")

    def test_same_name_in_another_department_is_allowed(self):
        make_service(self.traffic, name="Rental Contract")
        self.assertEqual(self.client.post(self.url, SERVICE, format="json").status_code, status.HTTP_201_CREATED)

    def test_only_department_managers_build_services(self):
        for user in (self.admin, make_user(ROLE_EMPLOYEE, department=self.municipality)):
            response = logged_in_client(user).post(self.url, SERVICE, format="json")
            self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)


class DefineFormFieldsTests(ServiceTestCase):
    """UC-21 Define Service Form Fields."""

    def setUp(self):
        super().setUp()
        self.service = make_service(self.municipality, status=Service.STATUS_DRAFT, with_definition=False)
        self.url = reverse("services-fields", args=[self.service.id])

    def test_adds_fields_to_the_end_of_the_form(self):
        self.client.post(self.url, {"label": "Owner name", "field_type": "TEXT"}, format="json")
        response = self.client.post(
            self.url,
            {"label": "Area", "field_type": "LIST", "is_required": False, "options": ["North", "South", " "]},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        fields = response.json()["data"]["service"]["form_fields"]
        self.assertEqual([(f["label"], f["order"]) for f in fields], [("Owner name", 1), ("Area", 2)])
        self.assertEqual((fields[1]["options"], fields[1]["is_required"]), (["North", "South"], False))
        self.assertEqual(self.logged("SERVICE_FIELD_ADDED"), 2)

    def test_4a_repeated_label_or_list_without_two_options(self):
        self.client.post(self.url, {"label": "Owner name", "field_type": "TEXT"}, format="json")
        repeated = self.client.post(self.url, {"label": "owner NAME", "field_type": "DATE"}, format="json")
        self.assertIn("label", repeated.json()["error"]["details"])
        one_option = self.client.post(
            self.url, {"label": "Area", "field_type": "LIST", "options": ["North", "north"]}, format="json"
        )
        self.assertIn("options", one_option.json()["error"]["details"])
        self.assertEqual(self.service.fields.count(), 1)

    def test_4b_service_of_another_department_is_not_found_and_recorded(self):
        response = logged_in_client(self.traffic_manager).post(
            self.url, {"label": "Owner name", "field_type": "TEXT"}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.logged("UNAUTHORIZED_ACCESS_ATTEMPT"), 1)

    def test_edit_reorder_and_delete_fields(self):
        first = self.client.post(self.url, {"label": "A", "field_type": "TEXT"}, format="json")
        second = self.client.post(self.url, {"label": "B", "field_type": "NUMBER"}, format="json")
        ids = [f["id"] for f in second.json()["data"]["service"]["form_fields"]]
        self.client.put(
            reverse("services-fields-order", args=[self.service.id]), {"field_ids": ids[::-1]}, format="json"
        )
        self.assertEqual([f["label"] for f in self.detail(self.service)["form_fields"]], ["B", "A"])
        field_url = reverse("services-field-detail", args=[self.service.id, ids[0]])
        self.client.patch(field_url, {"label": "A2", "is_required": False}, format="json")
        self.client.delete(reverse("services-field-detail", args=[self.service.id, ids[1]]))
        fields = self.detail(self.service)["form_fields"]
        self.assertEqual([(f["label"], f["is_required"]) for f in fields], [("A2", False)])
        self.assertTrue(first.status_code == second.status_code == status.HTTP_201_CREATED)

    def test_change_to_a_published_service_saves_a_new_version(self):
        service = make_service(self.municipality)
        self.client.post(
            reverse("services-fields", args=[service.id]), {"label": "Floor", "field_type": "NUMBER"}, format="json"
        )
        service.refresh_from_db()
        self.assertEqual(service.current_version, 2)
        labels = [f["label"] for f in ServiceVersion.objects.get(service=service, number=2).definition["fields"]]
        self.assertEqual(labels, ["Purpose", "Floor"])
        self.assertEqual(len(ServiceVersion.objects.get(service=service, number=1).definition["fields"]), 1)


class DefineRequiredAttachmentsTests(ServiceTestCase):
    """UC-22 Define Required Attachments."""

    def setUp(self):
        super().setUp()
        self.service = make_service(self.municipality, status=Service.STATUS_DRAFT, with_definition=False)
        self.url = reverse("services-attachments", args=[self.service.id])
        self.attachment = {"name": "Owner ID", "allowed_types": ["PDF", "JPG", "PDF"], "max_size_mb": 5}

    def test_adds_a_required_attachment(self):
        response = self.client.post(self.url, self.attachment, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        attachment = response.json()["data"]["service"]["required_attachments"][0]
        self.assertEqual((attachment["allowed_types"], attachment["max_size_mb"]), (["JPG", "PDF"], 5))
        self.assertEqual(self.logged("SERVICE_ATTACHMENT_ADDED"), 1)

    def test_4a_missing_name_no_type_or_size_out_of_range(self):
        response = self.client.post(self.url, {"name": "", "allowed_types": [], "max_size_mb": 11}, format="json")
        self.assertEqual(set(response.json()["error"]["details"]), {"name", "allowed_types", "max_size_mb"})
        self.client.post(self.url, self.attachment, format="json")
        repeated = self.client.post(self.url, {**self.attachment, "name": "owner id"}, format="json")
        self.assertIn("name", repeated.json()["error"]["details"])
        unknown = self.client.post(
            self.url, {**self.attachment, "name": "Photo", "allowed_types": ["GIF"]}, format="json"
        )
        self.assertEqual(unknown.status_code, status.HTTP_400_BAD_REQUEST)

    def test_4b_service_of_another_department_is_not_found_and_recorded(self):
        response = logged_in_client(self.traffic_manager).post(self.url, self.attachment, format="json")
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.logged("UNAUTHORIZED_ACCESS_ATTEMPT"), 1)

    def test_edit_and_delete_an_attachment(self):
        attachment_id = self.client.post(self.url, self.attachment, format="json").json()["data"]["service"][
            "required_attachments"
        ][0]["id"]
        detail_url = reverse("services-attachment-detail", args=[self.service.id, attachment_id])
        self.client.patch(detail_url, {"max_size_mb": 2, "is_required": False}, format="json")
        attachment = self.detail(self.service)["required_attachments"][0]
        self.assertEqual((attachment["max_size_mb"], attachment["is_required"]), (2, False))
        self.client.delete(detail_url)
        self.assertEqual(self.detail(self.service)["required_attachments"], [])


class PreviewAndPublishTests(ServiceTestCase):
    """UC-23 Preview and Publish Service."""

    def setUp(self):
        super().setUp()
        self.service = make_service(self.municipality, status=Service.STATUS_DRAFT)

    def publish(self, service=None):
        return self.client.post(reverse("services-publish", args=[(service or self.service).id]))

    def test_preview_shows_the_service_as_the_citizen_sees_it(self):
        preview = self.client.get(reverse("services-preview", args=[self.service.id])).json()["data"]["service"]
        self.assertEqual([f["label"] for f in preview["form_fields"]], ["Purpose"])
        self.assertEqual([a["name"] for a in preview["required_attachments"]], ["Lease contract"])
        self.assertNotIn("status", preview)

    def test_publish_saves_version_one_and_shows_it_in_the_catalog(self):
        response = self.publish()
        service = response.json()["data"]["service"]
        self.assertEqual((service["status"], service["current_version"]), ("ACTIVE", 1))
        definition = ServiceVersion.objects.get(service=self.service, number=1).definition
        self.assertEqual(definition["fields"][0]["label"], "Purpose")
        catalog = self.client.get(reverse("catalog-list")).json()["data"]["services"]
        self.assertEqual([s["id"] for s in catalog], [self.service.id])
        self.assertEqual(self.logged("SERVICE_PUBLISHED"), 1)

    def test_4a_empty_service_cannot_be_published(self):
        empty = make_service(self.municipality, status=Service.STATUS_DRAFT, with_definition=False)
        self.assertEqual(error_code(self.publish(empty)), "service_empty")
        self.assertEqual(self.detail(empty)["status"], "DRAFT")

    def test_4b_suspended_department_cannot_publish(self):
        self.municipality.status = "SUSPENDED"
        self.municipality.save()
        self.assertEqual(error_code(self.publish()), "department_not_active")

    def test_published_service_cannot_be_published_again(self):
        self.publish()
        self.assertEqual(error_code(self.publish()), "service_not_draft")


class EditServiceTests(ServiceTestCase):
    """UC-24 Edit Service."""

    def setUp(self):
        super().setUp()
        self.service = make_service(self.municipality, fee=1000)
        self.url = reverse("services-detail", args=[self.service.id])

    def test_editing_a_published_service_saves_a_new_version(self):
        response = self.client.patch(self.url, {"fee": 2500, "completion_days": 7}, format="json")
        service = response.json()["data"]["service"]
        self.assertEqual((service["fee"], service["completion_days"], service["current_version"]), (2500, 7, 2))
        self.assertEqual(ServiceVersion.objects.get(service=self.service, number=1).definition["fee"], 1000)
        entry = ActivityLog.objects.get(action="SERVICE_UPDATED")
        self.assertEqual((entry.old_value, entry.new_value["fee"]), ({"fee": 1000, "completion_days": 3}, 2500))

    def test_changing_the_stamps_recomputes_the_cost_and_saves_a_version(self):
        local = make_stamp("LOCAL", 1)
        response = self.client.patch(self.url, {"stamps": [{"stamp_type_id": local.id, "quantity": 4}]}, format="json")
        service = response.json()["data"]["service"]
        self.assertEqual((service["stamp_value"], service["total_cost"], service["current_version"]), (4, 1004, 2))
        definition = ServiceVersion.objects.get(service=self.service, number=2).definition
        self.assertEqual(
            definition["stamps"], [{"code": "LOCAL", "name": "LOCAL", "name_en": "", "price": 1, "quantity": 4}]
        )

    def test_editing_a_draft_updates_it_without_a_version(self):
        draft = make_service(self.municipality, status=Service.STATUS_DRAFT)
        self.client.patch(reverse("services-detail", args=[draft.id]), {"description": "New"}, format="json")
        draft.refresh_from_db()
        self.assertEqual((draft.description, draft.current_version), ("New", 0))

    def test_4a_invalid_data(self):
        response = self.client.patch(self.url, {"completion_days": 0, "name": ""}, format="json")
        self.assertEqual(set(response.json()["error"]["details"]), {"completion_days", "name"})
        make_service(self.municipality, name="Other")
        self.assertEqual(
            error_code(self.client.patch(self.url, {"name": "OTHER"}, format="json")), "service_name_taken"
        )

    def test_4b_service_of_another_department_is_not_found_and_recorded(self):
        response = logged_in_client(self.traffic_manager).patch(self.url, {"fee": 0}, format="json")
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.logged("UNAUTHORIZED_ACCESS_ATTEMPT"), 1)


class SuspendAndActivateServiceTests(ServiceTestCase):
    """UC-25 Suspend and Activate Service."""

    def setUp(self):
        super().setUp()
        self.service = make_service(self.municipality)
        self.url = reverse("services-status", args=[self.service.id])

    def set_status(self, new_status, client=None, **extra):
        return (client or self.client).patch(self.url, {"status": new_status, **extra}, format="json")

    def test_suspend_hides_the_service_from_the_catalog(self):
        self.assertEqual(self.set_status("SUSPENDED").json()["data"]["service"]["status"], "SUSPENDED")
        self.assertEqual(self.client.get(reverse("catalog-list")).json()["data"]["services"], [])
        self.assertEqual(self.logged("SERVICE_SUSPENDED"), 1)

    def test_1a_reactivate_a_suspended_service(self):
        self.set_status("SUSPENDED")
        self.assertEqual(self.set_status("ACTIVE").json()["data"]["service"]["status"], "ACTIVE")
        self.assertEqual(len(self.client.get(reverse("catalog-list")).json()["data"]["services"]), 1)

    def test_1a_manager_cannot_reactivate_a_service_suspended_by_the_administrator(self):
        self.set_status("SUSPENDED", logged_in_client(self.admin), reason="Fees under review")
        response = self.set_status("ACTIVE")
        self.assertEqual(error_code(response), "service_suspended_by_admin")
        self.assertEqual(response.json()["error"]["details"]["suspension_reason"], "Fees under review")

    def test_1a_department_must_be_active_to_reactivate(self):
        self.set_status("SUSPENDED")
        self.municipality.status = "SUSPENDED"
        self.municipality.save()
        self.assertEqual(error_code(self.set_status("ACTIVE")), "department_not_active")

    def test_draft_cannot_be_suspended(self):
        draft = make_service(self.municipality, status=Service.STATUS_DRAFT)
        response = self.client.patch(
            reverse("services-status", args=[draft.id]), {"status": "SUSPENDED"}, format="json"
        )
        self.assertEqual(error_code(response), "service_not_published")


class SuperviseServicesTests(ServiceTestCase):
    """UC-26 Supervise Department Services."""

    def setUp(self):
        super().setUp()
        self.municipality_service = make_service(self.municipality, name="Rental Contract")
        self.traffic_service = make_service(self.traffic, name="Driving Licence")
        self.admin_client = logged_in_client(self.admin)
        self.url = reverse("services-status", args=[self.traffic_service.id])

    def test_lists_the_services_of_every_department_with_filters(self):
        services = self.admin_client.get(reverse("services-list-create")).json()["data"]["services"]
        self.assertEqual({s["name"] for s in services}, {"Rental Contract", "Driving Licence"})
        filtered = self.admin_client.get(reverse("services-list-create"), {"department_id": self.traffic.id})
        self.assertEqual([s["name"] for s in filtered.json()["data"]["services"]], ["Driving Licence"])

    def test_department_manager_sees_only_own_services(self):
        services = self.client.get(reverse("services-list-create"), {"department_id": self.traffic.id})
        self.assertEqual([s["name"] for s in services.json()["data"]["services"]], ["Rental Contract"])

    def test_administrator_suspends_with_a_reason(self):
        response = self.admin_client.patch(
            self.url, {"status": "SUSPENDED", "reason": "Fees under review"}, format="json"
        )
        service = response.json()["data"]["service"]
        self.assertEqual((service["status"], service["suspended_by_admin"]), ("SUSPENDED", True))
        self.assertEqual(service["actions"], ["ACTIVATE"])
        entry = ActivityLog.objects.get(action="SERVICE_SUSPENDED")
        self.assertEqual(entry.new_value["reason"], "Fees under review")

    def test_search_matches_the_department_name(self):
        found = self.admin_client.get(reverse("services-list-create"), {"search": self.traffic.name[:4]})
        self.assertEqual([s["name"] for s in found.json()["data"]["services"]], ["Driving Licence"])
        type(self.traffic).objects.filter(id=self.traffic.id).update(name_en="Highway Office")
        english = self.admin_client.get(reverse("services-list-create"), {"search": "highway"})
        self.assertEqual([s["name"] for s in english.json()["data"]["services"]], ["Driving Licence"])

    def test_2a_no_services(self):
        empty = self.admin_client.get(reverse("services-list-create"), {"search": "nothing"})
        self.assertEqual(empty.json()["data"]["services"], [])

    def test_3a_administrator_reactivates(self):
        self.admin_client.patch(self.url, {"status": "SUSPENDED", "reason": "Fees under review"}, format="json")
        response = self.admin_client.patch(self.url, {"status": "ACTIVE"}, format="json")
        self.assertEqual(response.json()["data"]["service"]["status"], "ACTIVE")

    def test_4a_reason_is_required(self):
        response = self.admin_client.patch(self.url, {"status": "SUSPENDED"}, format="json")
        self.assertIn("reason", response.json()["error"]["details"])

    def test_administrator_does_not_edit_the_definition(self):
        response = self.admin_client.patch(
            reverse("services-detail", args=[self.traffic_service.id]), {"fee": 0}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

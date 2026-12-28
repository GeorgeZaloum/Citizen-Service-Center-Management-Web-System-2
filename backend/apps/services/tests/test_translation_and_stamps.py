import io

from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from PIL import Image
from rest_framework.test import APIClient, APITestCase

from apps.accounts.tests.helpers import error_code, logged_in_client, make_department, make_user
from apps.audit.models import ActivityLog
from apps.notifications.models import Notification
from apps.services.models import Service, ServiceVersion, StampType
from apps.translation.tests.helpers import FakeTranslator
from shared.constants import ROLE_DEPT_MANAGER, ROLE_SYSTEM_ADMIN

from .helpers import make_service, make_stamp


def png(size=(60, 80)):
    buffer = io.BytesIO()
    Image.new("RGB", size, "#0B5D3B").save(buffer, format="PNG")
    return SimpleUploadedFile("stamp.png", buffer.getvalue(), content_type="image/png")


class MachineTranslationTests(APITestCase):
    """The English is machine-translated when the Arabic is written, and reviewed before publishing."""

    def setUp(self):
        self.department = make_department("البلدية")
        self.manager = make_user(ROLE_DEPT_MANAGER, department=self.department)
        self.client = logged_in_client(self.manager)

    def create(self, **extra):
        body = {"name": "سند إقامة", "description": "وثيقة تثبت مكان السكن.", "completion_days": 2, **extra}
        return self.client.post(reverse("services-list-create"), body, format="json").json()["data"]["service"]

    def add_field(self, service, **body):
        url = reverse("services-fields", args=[service["id"]])
        return self.client.post(url, {"field_type": "TEXT", **body}, format="json").json()["data"]["service"]

    def test_creating_translates_the_texts_and_waits_for_review(self):
        service = self.create()
        # «سند إقامة» is a glossary term: its official English, not the engine's.
        self.assertEqual(service["name_en"], "Residence certificate")
        self.assertEqual(service["description_en"], "EN:وثيقة تثبت مكان السكن.")
        self.assertEqual(service["translation_status"], "MACHINE")

    def test_english_written_by_the_manager_is_kept(self):
        service = self.create(name_en="Residence document", description_en="Proof of address.")
        self.assertEqual((service["name_en"], service["description_en"]), ("Residence document", "Proof of address."))
        self.assertEqual(FakeTranslator.calls, [])

    def test_only_a_changed_arabic_text_is_translated_again(self):
        service = self.create()
        url = reverse("services-detail", args=[service["id"]])
        self.client.patch(url, {"name_en": "Residence proof", "translation_reviewed": True}, format="json")
        FakeTranslator.calls.clear()
        updated = self.client.patch(url, {"completion_days": 4}, format="json").json()["data"]["service"]
        self.assertEqual((updated["name_en"], updated["translation_status"]), ("Residence proof", "REVIEWED"))
        self.assertEqual(FakeTranslator.calls, [])
        updated = self.client.patch(url, {"description": "وثيقة جديدة."}, format="json").json()["data"]["service"]
        self.assertEqual((updated["description_en"], updated["translation_status"]), ("EN:وثيقة جديدة.", "MACHINE"))
        self.assertEqual(updated["name_en"], "Residence proof")

    def test_fields_and_options_are_translated_and_need_review_again(self):
        service = self.create()
        url = reverse("services-detail", args=[service["id"]])
        self.client.patch(url, {"translation_reviewed": True}, format="json")
        service = self.add_field(service, label="الطابق", field_type="LIST", options=["أرضي", "علوي"])
        field = service["form_fields"][0]
        self.assertEqual(field["label_en"], "EN:الطابق")
        self.assertEqual(field["options_en"], ["EN:أرضي", "EN:علوي"])
        self.assertEqual(service["translation_status"], "MACHINE")

    def test_publishing_needs_a_reviewed_translation(self):
        service = self.create()
        self.add_field(service, label="العنوان")
        publish = reverse("services-publish", args=[service["id"]])
        response = self.client.post(publish)
        self.assertEqual(error_code(response), "translation_not_reviewed")
        url = reverse("services-detail", args=[service["id"]])
        self.client.patch(url, {"translation_reviewed": True}, format="json")
        published = self.client.post(publish).json()["data"]["service"]
        self.assertEqual(published["status"], "ACTIVE")
        definition = ServiceVersion.objects.get(service_id=service["id"], number=1).definition
        self.assertEqual(definition["name_en"], "Residence certificate")
        self.assertEqual(definition["fields"][0]["label_en"], "EN:العنوان")

    def test_review_is_refused_while_an_english_text_is_missing(self):
        FakeTranslator.down = True
        service = self.create()
        self.assertEqual((service["description_en"], service["translation_status"]), ("", "FAILED"))
        url = reverse("services-detail", args=[service["id"]])
        response = self.client.patch(url, {"translation_reviewed": True}, format="json")
        self.assertEqual(error_code(response), "translation_incomplete")
        # The glossary still gave the name; only the description is missing.
        self.assertEqual(
            response.json()["error"]["details"]["translation"], ["Write the English first: description_en."]
        )
        response = self.client.patch(
            url, {"description_en": "Proof of address.", "translation_reviewed": True}, format="json"
        )
        reviewed = response.json()["data"]["service"]
        self.assertEqual(reviewed["translation_status"], "REVIEWED")

    def test_a_failed_engine_does_not_block_saving(self):
        FakeTranslator.down = True
        service = self.create()
        self.assertEqual(Service.objects.get(id=service["id"]).name, "سند إقامة")

    def test_preview_suggests_without_saving(self):
        response = self.client.post(reverse("translation-preview"), {"texts": ["الطابق", "الحي", ""]}, format="json")
        # «الحي» is in the reviewed translation memory: the engine is not asked for it.
        self.assertEqual(
            response.json()["data"]["result"],
            {"translations": ["EN:الطابق", "Neighbourhood", ""], "status": "MACHINE"},
        )
        self.assertEqual(APIClient().post(reverse("translation-preview"), {"texts": ["x"]}).status_code, 401)

    def test_the_catalog_sends_both_languages(self):
        service = make_service(self.department, name="سند إقامة", name_en="Residence certificate")
        item = APIClient().get(reverse("catalog-detail", args=[service.id])).json()["data"]["service"]
        self.assertEqual((item["name"], item["name_en"]), ("سند إقامة", "Residence certificate"))
        self.assertEqual(item["form_fields"][0]["label_en"], "Purpose (EN)")


class StampAdministrationTests(APITestCase):
    """The System Administrator manages the stamp kinds; managers choose from the active ones."""

    def setUp(self):
        self.department = make_department("Municipality")
        self.manager = make_user(ROLE_DEPT_MANAGER, department=self.department)
        self.admin = make_user(ROLE_SYSTEM_ADMIN)
        self.client = logged_in_client(self.admin)
        self.fiscal = make_stamp("FISCAL", 3)
        self.list_url = reverse("stamp-types")

    def test_creates_a_kind_with_a_code_and_a_translation(self):
        response = self.client.post(self.list_url, {"name": "طابع الشهيد", "price": 2}, format="json")
        self.assertEqual(response.status_code, 201)
        stamp = response.json()["data"]["stamp_type"]
        self.assertEqual((stamp["name_en"], stamp["code"], stamp["is_active"]), ("Martyr stamp", "MARTYR", True))
        self.assertEqual(ActivityLog.objects.filter(action="STAMP_TYPE_CREATED").count(), 1)

    def test_only_the_administrator_manages_kinds(self):
        manager = logged_in_client(self.manager)
        self.assertEqual(manager.post(self.list_url, {"name": "x", "price": 2}, format="json").status_code, 403)
        url = reverse("stamp-type-detail", args=[self.fiscal.id])
        self.assertEqual(manager.patch(url, {"price": 9}, format="json").status_code, 403)

    def test_a_new_price_reprices_every_service_and_keeps_old_requests(self):
        service = make_service(self.department)
        service.stamps.create(stamp_type=self.fiscal, quantity=2)
        service.stamp_value = 6
        service.save()
        url = reverse("stamp-type-detail", args=[self.fiscal.id])
        response = self.client.patch(url, {"price": 5}, format="json").json()["data"]
        self.assertEqual(response["services_repriced"], 1)
        service.refresh_from_db()
        self.assertEqual((service.stamp_value, service.current_version), (10, 2))
        self.assertEqual(ServiceVersion.objects.get(service=service, number=1).definition["stamp_value"], 0)
        notice = Notification.objects.get(user=self.manager)
        self.assertEqual(notice.event, "STAMP_TYPE_CHANGED")

    def test_managers_see_only_active_kinds(self):
        self.client.post(reverse("stamp-type-status", args=[self.fiscal.id]), {"is_active": False}, format="json")
        manager = logged_in_client(self.manager)
        self.assertEqual(manager.get(self.list_url).json()["data"]["stamp_types"], [])
        listed = self.client.get(self.list_url).json()["data"]["stamp_types"]
        self.assertEqual([(s["code"], s["is_active"]) for s in listed], [("FISCAL", False)])

    def test_an_inactive_kind_cannot_be_chosen_for_a_service(self):
        StampType.objects.filter(id=self.fiscal.id).update(is_active=False)
        manager = logged_in_client(self.manager)
        response = manager.post(
            reverse("services-list-create"),
            {
                "name": "Rent",
                "description": "x",
                "completion_days": 2,
                "stamps": [{"stamp_type_id": self.fiscal.id, "quantity": 1}],
            },
            format="json",
        )
        self.assertEqual(error_code(response), "stamp_inactive")

    def test_a_used_kind_is_deactivated_not_deleted(self):
        service = make_service(self.department)
        service.stamps.create(stamp_type=self.fiscal, quantity=1)
        url = reverse("stamp-type-detail", args=[self.fiscal.id])
        self.assertEqual(error_code(self.client.delete(url)), "stamp_in_use")
        unused = make_stamp("CONSULAR", 25)
        self.assertEqual(self.client.delete(reverse("stamp-type-detail", args=[unused.id])).status_code, 200)
        self.assertFalse(StampType.objects.filter(id=unused.id).exists())

    def test_photo_upload_is_served_publicly_and_can_be_removed(self):
        url = reverse("stamp-type-image", args=[self.fiscal.id])
        stamp = self.client.put(url, {"image": png()}, format="multipart").json()["data"]["stamp_type"]
        self.assertTrue(stamp["image_url"].startswith(f"/api/v1/services/stamp-types/{self.fiscal.id}/image/"))
        photo = APIClient().get(url)
        self.assertEqual((photo.status_code, photo["Content-Type"]), (200, "image/jpeg"))
        removed = self.client.delete(url).json()["data"]["stamp_type"]
        self.assertIsNone(removed["image_url"])

    def test_a_file_that_is_not_a_photo_is_refused(self):
        url = reverse("stamp-type-image", args=[self.fiscal.id])
        fake = SimpleUploadedFile("x.png", b"not an image", content_type="image/png")
        self.assertEqual(error_code(self.client.put(url, {"image": fake}, format="multipart")), "invalid_image")

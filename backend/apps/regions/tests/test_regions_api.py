from io import BytesIO, StringIO

from django.core.management import call_command
from django.test import override_settings
from django.urls import reverse
from PIL import Image
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from apps.accounts.tests.helpers import error_code, logged_in_client, make_department, make_user
from apps.audit.models import ActivityLog
from apps.regions.clients import is_free_licence
from apps.regions.models import Governorate, Region
from apps.regions.services import GovernorateSeedService
from shared.constants import ROLE_CITIZEN, ROLE_DEPT_MANAGER, ROLE_SYSTEM_ADMIN

from .helpers import GOVERNORATES, REGIONS, FakeImageLibrary, image_bytes, make_governorate, make_region, upload

CREDIT = {
    "image_author": "Jane Photographer",
    "image_license": "CC BY 4.0",
    "image_source_url": "https://commons.wikimedia.org/wiki/File:Example.jpg",
    "image_alt": "A view",
}


class RegionsTestCase(APITestCase):
    def setUp(self):
        self.south = make_region("south", 1)
        self.north = make_region("north", 2)
        self.damascus = make_governorate("damascus", self.south, "LEFT", 1)
        self.daraa = make_governorate("daraa", self.south, "LEFT", 2)
        self.aleppo = make_governorate("aleppo", self.north, "RIGHT", 1)
        self.admin = make_user(ROLE_SYSTEM_ADMIN)
        self.admin_client = logged_in_client(self.admin)
        self.anonymous = APIClient()

    def detail_url(self, slug):
        return reverse("regions-governorate", args=[slug])

    def image_url(self, slug):
        return reverse("regions-governorate-image", args=[slug])


class PublicRegionTests(RegionsTestCase):
    def test_regions_list_their_governorates_in_feather_order(self):
        response = self.anonymous.get(reverse("regions-list"))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        regions = response.json()["data"]["regions"]
        self.assertEqual([r["slug"] for r in regions], ["south", "north"])
        self.assertEqual([g["slug"] for g in regions[0]["governorates"]], ["damascus", "daraa"])

    def test_the_administrator_edits_a_region_and_only_they_can(self):
        url = reverse("regions-region", args=["south"])
        response = self.admin_client.patch(url, {"description": "وصف جديد"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        shown = self.anonymous.get(reverse("regions-list")).json()["data"]["regions"][0]
        self.assertEqual((shown["description"], shown["description_en"]), ("وصف جديد", "EN:وصف جديد"))
        self.admin_client.patch(url, {"description_en": "Reviewed"}, format="json")
        self.south.refresh_from_db()
        self.assertEqual((self.south.description, self.south.description_en), ("وصف جديد", "Reviewed"))
        self.assertEqual(ActivityLog.objects.filter(action="REGION_UPDATED").count(), 2)
        citizen = logged_in_client(make_user(ROLE_CITIZEN))
        self.assertEqual(citizen.patch(url, {"description": "x"}, format="json").status_code, 403)
        self.assertEqual(self.anonymous.patch(url, {"description": "x"}, format="json").status_code, 401)
        missing = self.admin_client.patch(reverse("regions-region", args=["nowhere"]), {}, format="json")
        self.assertEqual(error_code(missing), "region_not_found")

    def test_governorates_read_left_wing_then_right_wing(self):
        make_governorate("homs", self.north, "LEFT", 3)
        governorates = self.anonymous.get(reverse("regions-governorates")).json()["data"]["governorates"]
        self.assertEqual(
            [(g["slug"], g["wing"], g["feather_order"]) for g in governorates],
            [("damascus", "LEFT", 1), ("daraa", "LEFT", 2), ("homs", "LEFT", 3), ("aleppo", "RIGHT", 1)],
        )
        self.assertIsNone(governorates[0]["image_url"])

    def test_detail_has_paragraphs_landmarks_and_neighbours_going_round(self):
        self.damascus.landmarks = [{"name": "Umayyad Mosque", "description": "8th century"}]
        self.damascus.save()
        data = self.anonymous.get(self.detail_url("damascus")).json()["data"]["governorate"]
        self.assertEqual(data["paragraphs"], ["One.", "Two.", "Three."])
        self.assertEqual(data["landmarks"][0]["name"], "Umayyad Mosque")
        self.assertEqual(data["region"]["slug"], "south")
        self.assertEqual((data["previous"]["slug"], data["next"]["slug"]), ("aleppo", "daraa"))
        self.assertIsNone(data["image"])
        last = self.anonymous.get(self.detail_url("aleppo")).json()["data"]["governorate"]
        self.assertEqual((last["previous"]["slug"], last["next"]["slug"]), ("daraa", "damascus"))

    def test_unknown_governorate_and_missing_photo_are_not_found(self):
        self.assertEqual(error_code(self.anonymous.get(self.detail_url("atlantis"))), "governorate_not_found")
        self.assertEqual(error_code(self.anonymous.get(self.image_url("damascus"))), "image_not_found")


class EditGovernorateTests(RegionsTestCase):
    def test_only_the_system_administrator_edits(self):
        manager = make_user(ROLE_DEPT_MANAGER, department=make_department())
        for client in (self.anonymous, logged_in_client(make_user(ROLE_CITIZEN)), logged_in_client(manager)):
            response = client.patch(self.detail_url("damascus"), {"summary": "x"}, format="json")
            self.assertIn(response.status_code, (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN))
            response = client.put(self.image_url("damascus"), {"image": upload(), **CREDIT}, format="multipart")
            self.assertIn(response.status_code, (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN))

    def test_edit_text_landmarks_and_region_is_logged(self):
        body = {
            "summary": "New summary",
            "article": "A.\n\nB.",
            "landmarks": [{"name": " Citadel ", "description": " Old fort "}],
            "region": "north",
        }
        response = self.admin_client.patch(self.detail_url("damascus"), body, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()["data"]["governorate"]
        self.assertEqual((data["summary"], data["paragraphs"]), ("New summary", ["A.", "B."]))
        self.assertEqual(data["landmarks"], [{"name": "Citadel", "description": "Old fort"}])
        self.assertEqual(data["region"]["slug"], "north")
        entry = ActivityLog.objects.get(action="GOVERNORATE_UPDATED", entity_id=self.damascus.id)
        self.assertEqual(entry.old_value["region"], "south")
        self.assertEqual(entry.new_value["region"], "north")
        self.damascus.refresh_from_db()
        self.assertEqual(self.damascus.updated_by, self.admin)

    def test_validation(self):
        cases = [
            {"summary": "x" * 301},
            {"feather_order": 8},
            {"wing": "UP"},
            {"landmarks": [{"name": "No description"}]},
        ]
        for body in cases:
            response = self.admin_client.patch(self.detail_url("damascus"), body, format="json")
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST, body)
        response = self.admin_client.patch(self.detail_url("damascus"), {"region": "nowhere"}, format="json")
        self.assertEqual(error_code(response), "region_not_found")

    def test_a_taken_feather_is_refused_unless_swapped(self):
        response = self.admin_client.patch(self.detail_url("damascus"), {"feather_order": 2}, format="json")
        self.assertEqual(error_code(response), "feather_taken")
        self.assertEqual(response.json()["error"]["details"]["holder"]["slug"], "daraa")

        response = self.admin_client.patch(
            self.detail_url("damascus"), {"feather_order": 2, "swap": True}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.daraa.refresh_from_db()
        self.damascus.refresh_from_db()
        self.assertEqual((self.damascus.feather_order, self.daraa.feather_order), (2, 1))
        entry = ActivityLog.objects.get(action="GOVERNORATE_UPDATED", entity_id=self.damascus.id)
        self.assertEqual(entry.new_value["swapped_with"]["slug"], "daraa")

    def test_moving_to_a_free_feather_of_the_other_wing(self):
        response = self.admin_client.patch(
            self.detail_url("daraa"), {"wing": "RIGHT", "feather_order": 7}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.json()["data"]["governorate"]["wing"], "RIGHT")


class GovernorateImageTests(RegionsTestCase):
    def test_upload_resizes_strips_and_serves_the_photo_with_its_credit(self):
        photo = upload("wide.png", image_bytes(width=3000, height=1000))
        response = self.admin_client.put(self.image_url("damascus"), {"image": photo, **CREDIT}, format="multipart")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        image = response.json()["data"]["governorate"]["image"]
        self.assertEqual(
            (image["author"], image["license"], image["source_url"], image["alt"]),
            (CREDIT["image_author"], CREDIT["image_license"], CREDIT["image_source_url"], CREDIT["image_alt"]),
        )
        served = self.anonymous.get(image["url"])
        self.assertEqual(served.status_code, status.HTTP_200_OK)
        self.assertEqual(served["Content-Type"], "image/jpeg")
        self.assertIn("public", served["Cache-Control"])
        with Image.open(BytesIO(b"".join(served.streaming_content))) as stored:
            self.assertEqual(stored.size, (2000, 667))
        entry = ActivityLog.objects.get(action="GOVERNORATE_IMAGE_UPDATED", entity_id=self.damascus.id)
        self.assertEqual(entry.new_value["image_license"], "CC BY 4.0")

    def test_webp_is_accepted(self):
        photo = upload("photo.webp", image_bytes(image_format="WEBP"))
        response = self.admin_client.put(self.image_url("damascus"), {"image": photo, **CREDIT}, format="multipart")
        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_credit_fields_are_required(self):
        for field in ("image_author", "image_license", "image_source_url"):
            body = {"image": upload(), **{k: v for k, v in CREDIT.items() if k != field}}
            response = self.admin_client.put(self.image_url("damascus"), body, format="multipart")
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertIn(field, response.json()["error"]["details"])
        self.damascus.refresh_from_db()
        self.assertFalse(self.damascus.image)

    def test_content_is_checked_not_the_name(self):
        fake = upload("photo.jpg", b"%PDF-1.4 not an image")
        response = self.admin_client.put(self.image_url("damascus"), {"image": fake, **CREDIT}, format="multipart")
        self.assertEqual(error_code(response), "invalid_image")

    @override_settings(GOVERNORATE_IMAGE_MAX_BYTES=100)
    def test_size_limit(self):
        response = self.admin_client.put(
            self.image_url("damascus"), {"image": upload(content=image_bytes(400, 400)), **CREDIT}, format="multipart"
        )
        self.assertEqual(error_code(response), "invalid_image")

    def test_replacing_keeps_one_file(self):
        self.admin_client.put(self.image_url("damascus"), {"image": upload(), **CREDIT}, format="multipart")
        self.damascus.refresh_from_db()
        first = self.damascus.image.name
        self.admin_client.put(self.image_url("damascus"), {"image": upload(), **CREDIT}, format="multipart")
        self.damascus.refresh_from_db()
        self.assertNotEqual(self.damascus.image.name, first)
        self.assertFalse(self.damascus.image.storage.exists(first))


class SeedGovernoratesTests(APITestCase):
    def setUp(self):
        FakeImageLibrary.calls.clear()

    def seed(self, **options):
        return GovernorateSeedService.seed(regions=REGIONS, governorates=GOVERNORATES, **options)

    def test_seed_creates_regions_governorates_and_free_photos_only(self):
        report = self.seed()
        self.assertEqual(Region.objects.count(), 2)
        self.assertEqual(Governorate.objects.count(), 4)
        self.assertEqual(sorted(report["images"]), ["aleppo", "damascus"])
        missing = {item["slug"]: item["reason"] for item in report["images_missing"]}
        self.assertEqual(set(missing), {"daraa", "idlib"})
        self.assertIn("not free", missing["daraa"])
        damascus = Governorate.objects.get(slug="damascus")
        self.assertEqual((damascus.image_license, damascus.image_author), ("CC BY-SA 4.0", "Jane Photographer"))
        self.assertTrue(damascus.image_source_url.startswith("https://commons.wikimedia.org/wiki/"))
        with damascus.image.open("rb") as handle, Image.open(handle) as stored:
            self.assertEqual(stored.width, 2000)
        self.assertFalse(Governorate.objects.get(slug="daraa").image)
        self.assertEqual(damascus.article.split("\n\n"), ["First paragraph.", "Second paragraph."])
        self.assertTrue(ActivityLog.objects.filter(action="GOVERNORATES_SEEDED").exists())

    def test_seed_is_idempotent_and_keeps_the_administrators_edits(self):
        self.seed()
        Governorate.objects.filter(slug="damascus").update(summary="Edited")
        calls = len(FakeImageLibrary.calls)
        report = self.seed()
        self.assertEqual(Governorate.objects.count(), 4)
        self.assertEqual(Governorate.objects.get(slug="damascus").summary, "Edited")
        self.assertIn("damascus", report["images_kept"])
        self.assertEqual(len(FakeImageLibrary.calls) - calls, 1)  # only daraa, the one without a photo, again

    def test_reset_takes_text_and_photos_again(self):
        self.seed()
        Governorate.objects.filter(slug="damascus").update(summary="Edited")
        report = self.seed(reset=True)
        self.assertEqual(Governorate.objects.get(slug="damascus").summary, "Summary of دمشق")
        self.assertIn("damascus", report["images"])

    def test_command_without_images(self):
        call_command("seed_governorates", "--no-images", stdout=StringIO())
        self.assertEqual(Governorate.objects.count(), 14)
        self.assertEqual(Region.objects.count(), 5)
        self.assertEqual(FakeImageLibrary.calls, [])
        counts = {wing: Governorate.objects.filter(wing=wing).count() for wing in ("LEFT", "RIGHT")}
        self.assertEqual(counts, {"LEFT": 7, "RIGHT": 7})
        for governorate in Governorate.objects.all():
            paragraphs = governorate.article.split("\n\n")
            self.assertTrue(4 <= len(paragraphs) <= 6, governorate.slug)
            self.assertTrue(4 <= len(governorate.landmarks) <= 6, governorate.slug)
            self.assertLessEqual(len(governorate.summary), 300)

    def test_free_licences(self):
        for licence in ("CC BY 4.0", "CC BY-SA 3.0", "CC BY-SA 2.5", "CC BY 3.0 de", "Public domain", "CC0"):
            self.assertTrue(is_free_licence(licence), licence)
        for licence in ("CC BY-NC 2.0", "CC BY-ND 4.0", "Fair use", "", "All rights reserved", "Licence Ouverte"):
            self.assertFalse(is_free_licence(licence), licence)

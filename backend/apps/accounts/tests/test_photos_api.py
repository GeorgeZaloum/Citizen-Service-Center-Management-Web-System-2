from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from apps.accounts.models import IdentityDocument
from apps.audit.models import ActivityLog
from shared.constants import ROLE_CITIZEN, ROLE_DEPT_MANAGER, ROLE_EMPLOYEE, ROLE_SYSTEM_ADMIN

from .helpers import error_code, image_file, logged_in_client, make_department, make_user


class StaffPhotoTests(APITestCase):
    """The optional photo of an employee or a department manager: the owner, or the manager of
    the account, sets, changes or removes it."""

    def setUp(self):
        self.municipality = make_department("Municipality")
        self.traffic = make_department("Traffic")
        self.manager = make_user(ROLE_DEPT_MANAGER, department=self.municipality)
        self.employee = make_user(ROLE_EMPLOYEE, department=self.municipality)
        self.traffic_manager = make_user(ROLE_DEPT_MANAGER, department=self.traffic)
        self.admin = make_user(ROLE_SYSTEM_ADMIN)

    def put(self, client, url):
        return client.put(url, {"photo": image_file("me.png")}, format="multipart")

    def test_owner_sets_changes_and_removes_own_photo(self):
        client = logged_in_client(self.employee)
        self.assertEqual(self.put(client, reverse("auth-my-photo")).status_code, status.HTTP_200_OK)
        first = self.employee.__class__.objects.get(id=self.employee.id).photo.name
        self.put(client, reverse("auth-my-photo"))
        self.employee.refresh_from_db()
        self.assertNotEqual(self.employee.photo.name, first)
        self.assertTrue(client.get(reverse("auth-me")).json()["data"]["user"]["has_photo"])
        download = client.get(reverse("auth-my-photo"))
        self.assertEqual((download.status_code, download["Content-Type"]), (200, "image/png"))
        removed = client.delete(reverse("auth-my-photo"))
        self.assertEqual(removed.status_code, 200, removed.content)
        self.employee.refresh_from_db()
        self.assertFalse(self.employee.photo)
        self.assertEqual(ActivityLog.objects.filter(action__in=["PHOTO_UPDATED", "PHOTO_REMOVED"]).count(), 3)

    def test_department_manager_sets_the_photo_of_an_employee(self):
        url = reverse("user-photo", args=[self.employee.id])
        self.assertEqual(self.put(logged_in_client(self.manager), url).status_code, status.HTTP_200_OK)
        self.assertEqual(logged_in_client(self.manager).get(url).status_code, status.HTTP_200_OK)

    def test_system_administrator_sets_the_photo_of_a_department_manager(self):
        url = reverse("user-photo", args=[self.manager.id])
        self.assertEqual(self.put(logged_in_client(self.admin), url).status_code, status.HTTP_200_OK)

    def test_other_departments_and_citizens_cannot(self):
        url = reverse("user-photo", args=[self.employee.id])
        self.assertEqual(self.put(logged_in_client(self.traffic_manager), url).status_code, status.HTTP_404_NOT_FOUND)
        citizen = make_user(ROLE_CITIZEN)
        self.assertEqual(error_code(self.put(logged_in_client(citizen), reverse("auth-my-photo"))), "photo_not_allowed")

    def test_photo_must_be_a_jpg_or_png_image(self):
        bad = {"photo": image_file("me.gif", "GIF")}
        response = logged_in_client(self.employee).put(reverse("auth-my-photo"), bad, format="multipart")
        self.assertIn("photo", response.json()["error"]["details"])

    def test_no_photo_is_not_found(self):
        self.assertEqual(logged_in_client(self.employee).get(reverse("auth-my-photo")).status_code, 404)
        self.assertEqual(APIClient().get(reverse("auth-my-photo")).status_code, 401)


class ReplaceIdentityImageTests(APITestCase):
    """The citizen replaces one side of their own ID card image (no review)."""

    def setUp(self):
        self.citizen = make_user(ROLE_CITIZEN)
        self.client = logged_in_client(self.citizen)

    def url(self, side):
        return reverse("auth-my-identity-document", args=[side])

    def test_citizen_replaces_each_side(self):
        for side in ("front", "back"):
            response = self.client.put(self.url(side), {"image": image_file(f"{side}.jpg", "JPEG")}, format="multipart")
            self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(IdentityDocument.objects.filter(user=self.citizen).count(), 2)
        first = IdentityDocument.objects.get(user=self.citizen, side="FRONT").file_path.name
        self.client.put(self.url("front"), {"image": image_file("again.png")}, format="multipart")
        self.assertNotEqual(IdentityDocument.objects.get(user=self.citizen, side="FRONT").file_path.name, first)
        self.assertEqual(ActivityLog.objects.filter(action="IDENTITY_DOCUMENT_REPLACED").count(), 3)

    def test_invalid_image_or_side(self):
        bad = self.client.put(self.url("front"), {"image": image_file("x.gif", "GIF")}, format="multipart")
        self.assertIn("image", bad.json()["error"]["details"])
        self.assertEqual(
            self.client.put(self.url("middle"), {"image": image_file()}, format="multipart").status_code, 404
        )

    def test_staff_have_no_identity_images(self):
        employee = make_user(ROLE_EMPLOYEE, department=make_department())
        response = logged_in_client(employee).put(self.url("front"), {"image": image_file()}, format="multipart")
        self.assertEqual(error_code(response), "photo_not_allowed")

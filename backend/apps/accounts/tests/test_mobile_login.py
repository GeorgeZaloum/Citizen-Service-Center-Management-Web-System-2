from django.urls import reverse
from rest_framework.test import APIClient, APITestCase

from apps.accounts.models import UserSession
from shared.constants import ACCOUNT_DISABLED, ROLE_CITIZEN

from .helpers import error_code, make_user

PASSWORD = "Str0ng-Pass!word"


class MobileLoginTests(APITestCase):
    """The Android app logs in with a session token sent in a header (no cookies, no CSRF)."""

    def setUp(self):
        self.citizen = make_user(ROLE_CITIZEN, email="app@example.com", password=PASSWORD)
        self.app = APIClient(enforce_csrf_checks=True)

    def login(self, password=PASSWORD):
        return self.app.post(
            reverse("auth-mobile-login"), {"email": "app@example.com", "password": password}, format="json"
        )

    def test_login_returns_a_token_that_authenticates_without_cookies(self):
        response = self.login()
        self.assertEqual(response.status_code, 200)
        token = response.json()["data"]["token"]
        self.assertEqual(response.json()["data"]["user"]["email"], "app@example.com")
        phone = APIClient(enforce_csrf_checks=True)
        phone.credentials(HTTP_AUTHORIZATION=f"Session {token}")
        me = phone.get(reverse("auth-me"))
        self.assertEqual(me.json()["data"]["user"]["id"], self.citizen.id)
        # An unsafe request works without a CSRF token: the header cannot come from another site.
        updated = phone.patch(reverse("auth-me"), {"phone": "0933333333"}, format="json")
        self.assertEqual(updated.status_code, 200)

    def test_wrong_password_and_lockout_rules_are_the_web_ones(self):
        self.assertEqual(error_code(self.login("wrong")), "invalid_credentials")
        self.citizen.status = ACCOUNT_DISABLED
        self.citizen.save()
        self.assertEqual(error_code(self.login()), "account_disabled")

    def test_logout_revokes_the_token(self):
        token = self.login().json()["data"]["token"]
        phone = APIClient()
        phone.credentials(HTTP_AUTHORIZATION=f"Session {token}")
        self.assertEqual(phone.post(reverse("auth-mobile-logout")).status_code, 200)
        self.assertIsNotNone(UserSession.objects.get(session_key=token).revoked_at)
        self.assertEqual(phone.get(reverse("auth-me")).status_code, 401)

    def test_an_unknown_token_is_refused(self):
        phone = APIClient()
        phone.credentials(HTTP_AUTHORIZATION="Session not-a-session")
        self.assertEqual(phone.get(reverse("auth-me")).status_code, 401)

    def test_the_app_origin_is_allowed_by_cors(self):
        response = self.app.options(
            reverse("auth-mobile-login"),
            HTTP_ORIGIN="http://localhost",
            HTTP_ACCESS_CONTROL_REQUEST_METHOD="POST",
        )
        self.assertEqual(response["Access-Control-Allow-Origin"], "http://localhost")

    def test_the_app_registers_without_csrf_but_another_site_cannot(self):
        from .helpers import image_file

        def register(origin):
            data = {
                "full_name": "Sami Haddad",
                "national_id": "01234567890",
                "email": f"sami{len(origin)}@example.com",
                "phone": f"09{len(origin):08d}",
                "password": PASSWORD,
                "password_confirmation": PASSWORD,
                "id_card_front": image_file("front.png"),
                "id_card_back": image_file("back.png"),
            }
            return APIClient(enforce_csrf_checks=True).post(
                reverse("auth-register"), data, format="multipart", HTTP_ORIGIN=origin
            )

        self.assertEqual(register("http://localhost").status_code, 201)
        self.assertEqual(register("https://evil.example").status_code, 403)

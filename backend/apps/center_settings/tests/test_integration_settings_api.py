import json

from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from apps.accounts.tests.helpers import error_code, logged_in_client, make_department, make_user
from apps.audit.models import ActivityLog
from apps.center_settings.models import IntegrationSettings
from apps.center_settings.selectors import payment_gateway_keys
from shared.constants import ROLE_CITIZEN, ROLE_DEPT_MANAGER, ROLE_SYSTEM_ADMIN

DATA = {
    "stripe_publishable_key": "pk_test_51Abc",
    "stripe_secret_key": "sk_test_51SecretKey9876",
    "stripe_webhook_secret": "whsec_Webhook1234",
    "smtp_host": "smtp.example.com",
    "smtp_port": 587,
    "smtp_username": "center",
    "smtp_password": "Mail-Pass1",
    "smtp_use_tls": True,
    "smtp_from_email": "noreply@csc.test",
}


class IntegrationSettingsTests(APITestCase):
    """FR-SET-03 Configure the payment gateway keys and the mail server."""

    url = reverse("center-settings-integrations")

    def setUp(self):
        self.client = logged_in_client(make_user(ROLE_SYSTEM_ADMIN))

    def save(self, **changes):
        return self.client.put(self.url, {**DATA, **changes}, format="json")

    def test_nothing_is_configured_at_first(self):
        data = self.client.get(self.url).json()["data"]["integration_settings"]
        self.assertEqual(
            (data["stripe_secret_key_set"], data["smtp_password_set"], data["smtp_port"]), (False, False, 587)
        )

    def test_the_sender_name_is_saved_and_the_mail_server_reports_ready(self):
        data = self.save(smtp_from_name="مركز خدمات المواطنين").json()["data"]["integration_settings"]
        self.assertEqual((data["smtp_from_name"], data["smtp_configured"]), ("مركز خدمات المواطنين", True))
        data = self.save(smtp_password="").json()["data"]["integration_settings"]
        self.assertFalse(data["smtp_configured"])

    def test_secrets_are_stored_encrypted_and_never_returned(self):
        response = self.save()
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        body = json.dumps(response.json()) + json.dumps(self.client.get(self.url).json())
        for secret in ("sk_test_51SecretKey9876", "whsec_Webhook1234", "Mail-Pass1"):
            self.assertNotIn(secret, body)
        data = response.json()["data"]["integration_settings"]
        self.assertEqual((data["stripe_secret_key_hint"], data["stripe_webhook_secret_hint"]), ("…9876", "…1234"))
        row = IntegrationSettings.objects.get()
        self.assertNotIn("SecretKey", row.stripe_secret_key)
        keys = payment_gateway_keys()
        self.assertEqual((keys.secret_key, keys.webhook_secret), ("sk_test_51SecretKey9876", "whsec_Webhook1234"))

    def test_a_secret_left_out_is_kept_and_an_empty_one_cleared(self):
        self.save()
        kept = {key: value for key, value in DATA.items() if key not in IntegrationSettings.SECRET_FIELDS}
        self.client.put(self.url, {**kept, "smtp_host": "mail.example.com"}, format="json")
        self.assertEqual(payment_gateway_keys().secret_key, "sk_test_51SecretKey9876")
        data = self.save(stripe_webhook_secret="").json()["data"]["integration_settings"]
        self.assertFalse(data["stripe_webhook_secret_set"])

    def test_live_keys_and_invalid_values_are_refused(self):
        response = self.save(stripe_secret_key="sk_live_51Real", stripe_publishable_key="pk_live_1")
        self.assertEqual(error_code(response), "invalid_gateway_key")
        self.assertEqual(
            set(response.json()["error"]["details"]) - {"detail"}, {"stripe_secret_key", "stripe_publishable_key"}
        )
        self.assertEqual(self.save(smtp_port=70000).status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(self.save(smtp_from_email="not-an-email").status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(IntegrationSettings.objects.exists())

    def test_the_log_names_the_changed_settings_without_their_values(self):
        self.save()
        self.save(smtp_port=465, stripe_secret_key="sk_test_Other0000")
        self.save(smtp_port=465, stripe_secret_key="sk_test_Other0000", stripe_webhook_secret="whsec_Webhook1234")
        logs = ActivityLog.objects.filter(action="INTEGRATION_SETTINGS_UPDATED").order_by("id")
        self.assertEqual(logs[1].new_value, {"smtp_port": 465, "stripe_secret_key": "changed"})
        self.assertNotIn("Other0000", json.dumps(list(logs.values_list("new_value", flat=True))))

    def test_only_the_system_administrator(self):
        manager = make_user(ROLE_DEPT_MANAGER, department=make_department())
        for user in (manager, make_user(ROLE_CITIZEN)):
            client = logged_in_client(user)
            self.assertEqual(client.get(self.url).status_code, status.HTTP_403_FORBIDDEN)
            self.assertEqual(client.put(self.url, DATA, format="json").status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(APIClient().get(self.url).status_code, status.HTTP_401_UNAUTHORIZED)

import hashlib
import hmac
import json
import time
from datetime import timedelta

from django.urls import reverse
from django.utils import timezone

from apps.center_settings.models import IntegrationSettings
from apps.payments.clients import CheckoutSession, StripeGateway
from shared.utils import encrypt_secret

WEBHOOK_SECRET = "whsec_test_secret"


class FakeGateway(StripeGateway):
    """Stripe without the network: the calls are recorded, the signature check is Stripe's own.

    conftest.py installs it for every test (PAYMENT_GATEWAY), so no test ever reaches Stripe.
    """

    calls = []

    def create_checkout(self, *, payment, description, success_url, cancel_url):
        FakeGateway.calls.append(("checkout", payment.id, payment.amount, description, success_url))
        return CheckoutSession(
            session_id=f"cs_test_{payment.id}",
            url=f"https://checkout.stripe.com/c/pay/cs_test_{payment.id}",
            expires_at=timezone.now() + timedelta(minutes=30),
        )

    def cancel_checkout(self, *, payment):
        FakeGateway.calls.append(("cancel", payment.id))

    def refund(self, *, payment):
        FakeGateway.calls.append(("refund", payment.id, payment.gateway_payment_id))
        return f"re_test_{payment.id}"


def configure_stripe():
    IntegrationSettings(
        stripe_publishable_key="pk_test_123",
        stripe_secret_key=encrypt_secret("sk_test_123"),
        stripe_webhook_secret=encrypt_secret(WEBHOOK_SECRET),
    ).save()


def signed_event(event_type, session, secret=WEBHOOK_SECRET):
    """A notification signed the way Stripe signs it: t=<time>,v1=HMAC-SHA256(secret, "<time>.<body>")."""
    payload = json.dumps({"id": "evt_test", "object": "event", "type": event_type, "data": {"object": session}})
    timestamp = int(time.time())
    signature = hmac.new(secret.encode(), f"{timestamp}.{payload}".encode(), hashlib.sha256).hexdigest()
    return payload, f"t={timestamp},v1={signature}"


def send_event(client, event_type, session, secret=WEBHOOK_SECRET):
    payload, header = signed_event(event_type, session, secret)
    return client.post(
        reverse("payments-stripe-webhook"), payload, content_type="application/json", HTTP_STRIPE_SIGNATURE=header
    )


def paid_session(payment, intent="pi_test_1"):
    return {
        "id": payment.checkout_session_id,
        "object": "checkout.session",
        "payment_status": "paid",
        "payment_intent": intent,
    }

import time
from unittest import mock

import stripe
from django.test import TestCase, override_settings

from apps.accounts.tests.helpers import make_department, make_user
from apps.payments.clients import EVENT_FAILED, EVENT_IGNORED, EVENT_PAID, StripeGateway
from apps.payments.models import Payment
from apps.requests.models import Request
from apps.requests.tests.helpers import make_request
from apps.services.tests.helpers import make_service
from shared.constants import ROLE_CITIZEN
from shared.exceptions import ExternalServiceError, ValidationFailed

from .helpers import configure_stripe, signed_event


class StripeGatewayTests(TestCase):
    """The Adapter to Stripe Checkout: the calls it sends and the notifications it accepts (NFR-SEC-06)."""

    def setUp(self):
        configure_stripe()
        department = make_department()
        request = make_request(make_service(department, fee=15), make_user(ROLE_CITIZEN), status=Request.STATUS_NEW)
        self.payment = Payment.objects.create(
            request=request, department=department, citizen=request.citizen, amount=15, gateway="stripe"
        )
        self.gateway = StripeGateway()

    @override_settings(PAYMENT_TEST_CURRENCY="usd", PAYMENT_CHECKOUT_MINUTES=30)
    def test_checkout_sends_the_amount_with_the_saved_test_key(self):
        session = {
            "id": "cs_test_1",
            "url": "https://checkout.stripe.com/c/pay/cs_test_1",
            "expires_at": int(time.time()) + 1800,
        }
        with mock.patch("stripe.checkout.Session.create", return_value=session) as create:
            result = self.gateway.create_checkout(
                payment=self.payment, description="Rental", success_url="http://ok", cancel_url="http://no"
            )
        params = create.call_args.kwargs
        self.assertEqual(params["api_key"], "sk_test_123")
        self.assertEqual(params["line_items"][0]["price_data"]["unit_amount"], 1500)
        self.assertEqual(params["line_items"][0]["price_data"]["currency"], "usd")
        self.assertEqual(params["client_reference_id"], str(self.payment.id))
        self.assertEqual((result.session_id, result.url), ("cs_test_1", session["url"]))

    def test_refund_returns_the_whole_payment(self):
        self.payment.gateway_payment_id = "pi_1"
        with mock.patch("stripe.Refund.create", return_value={"id": "re_1"}) as create:
            self.assertEqual(self.gateway.refund(payment=self.payment), "re_1")
        self.assertEqual(create.call_args.kwargs["payment_intent"], "pi_1")

    def test_a_gateway_error_becomes_a_clear_failure(self):
        with (
            mock.patch("stripe.Refund.create", side_effect=stripe.APIConnectionError("down")),
            self.assertRaises(ExternalServiceError) as raised,
        ):
            self.gateway.refund(payment=self.payment)
        self.assertEqual(raised.exception.code, "payment_gateway_error")

    def test_without_saved_keys_nothing_is_sent(self):
        from apps.center_settings.models import IntegrationSettings

        IntegrationSettings.objects.all().delete()
        with mock.patch("stripe.Refund.create") as create, self.assertRaises(ExternalServiceError):
            self.gateway.refund(payment=self.payment)
        create.assert_not_called()

    def test_notifications_are_read_only_with_a_valid_signature(self):
        session = {"id": "cs_1", "payment_status": "paid", "payment_intent": "pi_1"}
        payload, header = signed_event("checkout.session.completed", session)
        event = self.gateway.parse_event(payload=payload.encode(), signature=header)
        self.assertEqual((event.kind, event.session_id, event.gateway_payment_id), (EVENT_PAID, "cs_1", "pi_1"))
        with self.assertRaises(ValidationFailed):
            self.gateway.parse_event(payload=payload.encode(), signature=header.replace("v1=", "v1=0"))
        with self.assertRaises(ValidationFailed):
            self.gateway.parse_event(payload=payload.encode(), signature="")

    def test_event_types_map_to_paid_failed_or_ignored(self):
        cases = [
            ("checkout.session.completed", {"id": "cs", "payment_status": "unpaid"}, EVENT_IGNORED),
            ("checkout.session.async_payment_succeeded", {"id": "cs", "payment_status": "paid"}, EVENT_PAID),
            ("checkout.session.async_payment_failed", {"id": "cs"}, EVENT_FAILED),
            ("checkout.session.expired", {"id": "cs"}, EVENT_FAILED),
            ("payment_intent.created", {"id": "pi"}, EVENT_IGNORED),
        ]
        for event_type, session, kind in cases:
            payload, header = signed_event(event_type, session)
            self.assertEqual(
                self.gateway.parse_event(payload=payload.encode(), signature=header).kind, kind, event_type
            )

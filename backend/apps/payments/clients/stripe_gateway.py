import logging
from datetime import UTC, datetime, timedelta

import stripe
from django.conf import settings
from django.utils import timezone

from apps.center_settings.selectors import payment_gateway_keys
from shared.exceptions import ExternalServiceError, ValidationFailed

from .payment_gateway import EVENT_FAILED, EVENT_IGNORED, EVENT_PAID, CheckoutSession, GatewayEvent, PaymentGateway

logger = logging.getLogger(__name__)


class StripeGateway(PaymentGateway):
    """Stripe Checkout in Test Mode (FR-PAY-01, FR-PAY-02, FR-PAY-06).

    The keys are those the System Administrator saved (FR-SET-03), read on every call.
    Stripe does not offer the Syrian pound, so the amount is sent as the same figure in
    PAYMENT_TEST_CURRENCY; in Test Mode no money moves. STRIPE_API_BASE points the calls at
    the official stripe-mock server when there is no Stripe account.
    """

    name = "stripe"

    def create_checkout(self, *, payment, description, success_url, cancel_url) -> CheckoutSession:
        expires_at = timezone.now() + timedelta(minutes=settings.PAYMENT_CHECKOUT_MINUTES)
        session = self._call(
            stripe.checkout.Session.create,
            mode="payment",
            payment_method_types=["card"],
            line_items=[
                {
                    "quantity": 1,
                    "price_data": {
                        "currency": settings.PAYMENT_TEST_CURRENCY,
                        "unit_amount": payment.amount * 100,
                        "product_data": {"name": description},
                    },
                }
            ],
            client_reference_id=str(payment.id),
            metadata={"payment_id": str(payment.id), "request_id": str(payment.request_id)},
            success_url=success_url,
            cancel_url=cancel_url,
            expires_at=int(expires_at.timestamp()),
        )
        return CheckoutSession(
            session_id=session["id"],
            url=session["url"],
            expires_at=datetime.fromtimestamp(session["expires_at"], tz=UTC),
        )

    def cancel_checkout(self, *, payment) -> None:
        """An already expired or completed page cannot be closed; a late payment is refunded by the webhook."""
        try:
            self._call(stripe.checkout.Session.expire, payment.checkout_session_id)
        except ExternalServiceError:
            logger.warning("Checkout session %s could not be expired", payment.checkout_session_id)

    def refund(self, *, payment) -> str:
        refund = self._call(stripe.Refund.create, payment_intent=payment.gateway_payment_id)
        return refund["id"]

    def parse_event(self, *, payload: bytes, signature: str) -> GatewayEvent:
        secret = payment_gateway_keys().webhook_secret
        if not secret:
            raise ExternalServiceError(
                "The payment gateway webhook is not configured.", code="payment_gateway_not_configured"
            )
        try:
            event = stripe.Webhook.construct_event(payload, signature, secret)
        except (ValueError, stripe.SignatureVerificationError) as error:
            raise ValidationFailed(
                "The notification signature is not valid.", code="invalid_webhook_signature"
            ) from error
        session = event["data"]["object"]
        kind = event["type"]
        if kind in ("checkout.session.completed", "checkout.session.async_payment_succeeded"):
            if session.get("payment_status") != "paid":
                return GatewayEvent(kind=EVENT_IGNORED)
            return GatewayEvent(
                kind=EVENT_PAID, session_id=session["id"], gateway_payment_id=session.get("payment_intent") or ""
            )
        if kind == "checkout.session.async_payment_failed":
            return GatewayEvent(kind=EVENT_FAILED, session_id=session["id"], reason="The payment was declined.")
        if kind == "checkout.session.expired":
            return GatewayEvent(kind=EVENT_FAILED, session_id=session["id"], reason="The payment page expired.")
        return GatewayEvent(kind=EVENT_IGNORED)

    @staticmethod
    def _call(method, *args, **params):
        api_key = payment_gateway_keys().secret_key
        if not api_key:
            raise ExternalServiceError("The payment gateway is not configured.", code="payment_gateway_not_configured")
        if settings.STRIPE_API_BASE:
            stripe.api_base = settings.STRIPE_API_BASE
        try:
            return method(*args, api_key=api_key, **params)
        except stripe.StripeError as error:
            logger.warning("Stripe call %s failed: %s", getattr(method, "__name__", method), error)
            raise ExternalServiceError(
                "The payment gateway did not respond. Try again later.", code="payment_gateway_error"
            ) from error

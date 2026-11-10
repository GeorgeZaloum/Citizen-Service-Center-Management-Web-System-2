from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime

from django.conf import settings
from django.utils.module_loading import import_string

EVENT_PAID = "PAID"
EVENT_FAILED = "FAILED"
EVENT_IGNORED = "IGNORED"


@dataclass(frozen=True)
class CheckoutSession:
    session_id: str
    url: str
    expires_at: datetime


@dataclass(frozen=True)
class GatewayEvent:
    """A verified gateway notification reduced to what the system needs."""

    kind: str
    session_id: str = ""
    gateway_payment_id: str = ""
    reason: str = ""


class PaymentGateway(ABC):
    """The one interface the system pays through (decision 4.5, Adapter/Strategy).

    Stripe Test Mode is the only implementation; another gateway (Sham Cash, for example)
    is a new class named in the PAYMENT_GATEWAY setting, with no change elsewhere.
    The card data never reaches the system: the citizen pays on the gateway's own page.
    """

    name = ""

    @abstractmethod
    def create_checkout(self, *, payment, description, success_url, cancel_url) -> CheckoutSession:
        """Open a hosted payment page for `payment.amount`."""

    @abstractmethod
    def cancel_checkout(self, *, payment) -> None:
        """Close an unpaid page so it can no longer be paid."""

    @abstractmethod
    def refund(self, *, payment) -> str:
        """Return the whole amount of a succeeded payment; the gateway's refund id."""

    @abstractmethod
    def parse_event(self, *, payload: bytes, signature: str) -> GatewayEvent:
        """Verify the signature of a notification and read it; raise ValidationFailed if it is forged."""


def get_payment_gateway() -> PaymentGateway:
    return import_string(settings.PAYMENT_GATEWAY)()

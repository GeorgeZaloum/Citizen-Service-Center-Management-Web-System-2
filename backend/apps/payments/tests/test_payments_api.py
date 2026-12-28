from datetime import datetime, time, timedelta
from unittest import mock

from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from apps.accounts.tests.helpers import error_code, logged_in_client, make_department, make_user
from apps.archive.models import ArchivedRequest
from apps.audit.models import ActivityLog
from apps.center_settings.services import WorkingCalendarService
from apps.payments.models import Payment
from apps.requests.models import Request
from apps.requests.tests.helpers import make_request
from apps.services.tests.helpers import make_service
from shared.constants import ROLE_CITIZEN, ROLE_EMPLOYEE
from shared.exceptions import ExternalServiceError

from .helpers import FakeGateway, configure_stripe, paid_session, send_event


class PaymentTestCase(APITestCase):
    def setUp(self):
        configure_stripe()
        self.municipality = make_department("Municipality")
        self.service = make_service(self.municipality, name="Rental Contract", fee=15, stamp_value=5)
        self.citizen = make_user(ROLE_CITIZEN)
        self.client = logged_in_client(self.citizen)
        self.employee = make_user(ROLE_EMPLOYEE, department=self.municipality)
        self.request = make_request(self.service, self.citizen, status=Request.STATUS_NEW)

    def checkout(self, request=None, client=None):
        return (client or self.client).post(
            reverse("payments-checkout"), {"request_id": (request or self.request).id}, format="json"
        )

    def pay(self, request=None):
        """Open the payment page, then Stripe confirms it."""
        payment = Payment.objects.get(id=self.checkout(request).json()["data"]["payment"]["id"])
        send_event(APIClient(), "checkout.session.completed", paid_session(payment))
        payment.refresh_from_db()
        return payment

    def logged(self, action):
        return ActivityLog.objects.filter(action=action).count()


class CheckoutTests(PaymentTestCase):
    """FR-PAY-01 Pay the service fees on the Stripe Test Mode page."""

    def test_the_payment_page_is_opened_for_the_total_of_the_request_version(self):
        response = self.checkout()
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()["data"]["payment"]
        self.assertEqual((data["status"], data["amount"], data["currency"]), ("PENDING", 20, "SYP"))
        self.assertTrue(data["checkout_url"].startswith("https://checkout.stripe.com/"))
        call = FakeGateway.calls[0]
        self.assertEqual((call[0], call[2]), ("checkout", 20))
        self.assertIn(self.request.reference_number, call[3])
        self.assertTrue(call[4].endswith(f"/citizen/requests/{self.request.id}?payment=success"))
        self.assertEqual(self.logged("PAYMENT_STARTED"), 1)
        detail = self.client.get(reverse("my-requests-detail", args=[self.request.id])).json()["data"]["request"]
        self.assertEqual((detail["payment_state"], detail["actions"]), ("PENDING", ["PAY", "CANCEL", "COMPLAIN"]))

    def test_an_open_page_is_reused_and_an_expired_one_replaced(self):
        first = self.checkout().json()["data"]["payment"]["id"]
        self.assertEqual(self.checkout().json()["data"]["payment"]["id"], first)
        Payment.objects.filter(id=first).update(checkout_expires_at=timezone.now() - timedelta(minutes=1))
        second = self.checkout().json()["data"]["payment"]["id"]
        self.assertNotEqual(second, first)
        self.assertEqual(Payment.objects.get(id=first).status, "FAILED")
        self.assertEqual(len([call for call in FakeGateway.calls if call[0] == "checkout"]), 2)

    def test_nothing_to_pay_for_a_free_service_a_draft_or_a_paid_request(self):
        free = make_request(make_service(self.municipality), self.citizen, status=Request.STATUS_NEW)
        self.assertEqual(error_code(self.checkout(free)), "payment_not_required")
        draft = Request.objects.create(
            citizen=self.citizen,
            service=self.service,
            service_version=self.request.service_version,
            department=self.municipality,
            status=Request.STATUS_DRAFT,
        )
        self.assertEqual(error_code(self.checkout(draft)), "request_not_payable")
        self.pay()
        self.assertEqual(error_code(self.checkout()), "already_paid")

    def test_only_the_owner_pays(self):
        other = logged_in_client(make_user(ROLE_CITIZEN))
        self.assertEqual(self.checkout(client=other).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.logged("UNAUTHORIZED_ACCESS_ATTEMPT"), 1)
        self.assertEqual(self.checkout(client=logged_in_client(self.employee)).status_code, 403)

    @override_settings(PAYMENT_GATEWAY="apps.payments.clients.StripeGateway")
    def test_an_unconfigured_gateway_is_reported_and_nothing_is_kept(self):
        from apps.center_settings.models import IntegrationSettings

        IntegrationSettings.objects.filter().delete()
        response = self.checkout()
        self.assertEqual((response.status_code, error_code(response)), (502, "payment_gateway_not_configured"))
        self.assertFalse(Payment.objects.exists())


class WebhookTests(PaymentTestCase):
    """FR-PAY-02 Payment confirmed only by a signed Stripe notification; FR-PAY-04 payment records."""

    def test_a_signed_notification_confirms_the_payment(self):
        payment = self.pay()
        self.assertEqual(payment.status, "SUCCEEDED")
        self.assertEqual(payment.gateway_payment_id, "pi_test_1")
        self.assertEqual(payment.receipt_number, f"RCPT-{payment.paid_at:%Y}-{payment.id:06d}")
        self.assertEqual((payment.department_id, payment.request_id), (self.municipality.id, self.request.id))
        self.assertEqual(self.logged("PAYMENT_SUCCEEDED"), 1)
        detail = self.client.get(reverse("my-requests-detail", args=[self.request.id])).json()["data"]["request"]
        self.assertEqual((detail["payment_state"], detail["actions"]), ("PAID", ["CANCEL", "COMPLAIN"]))

    def test_a_repeated_notification_applies_once(self):
        payment = self.pay()
        send_event(APIClient(), "checkout.session.completed", paid_session(payment))
        self.assertEqual(self.logged("PAYMENT_SUCCEEDED"), 1)

    def test_a_forged_notification_is_refused_and_recorded(self):
        payment = Payment.objects.get(id=self.checkout().json()["data"]["payment"]["id"])
        response = send_event(APIClient(), "checkout.session.completed", paid_session(payment), secret="whsec_forged")
        self.assertEqual((response.status_code, error_code(response)), (400, "invalid_webhook_signature"))
        payment.refresh_from_db()
        self.assertEqual(payment.status, "PENDING")
        self.assertEqual(self.logged("PAYMENT_WEBHOOK_REJECTED"), 1)

    def test_returning_from_the_page_proves_nothing(self):
        self.checkout()
        detail = self.client.get(reverse("my-requests-detail", args=[self.request.id])).json()["data"]["request"]
        self.assertEqual(detail["payment_state"], "PENDING")

    def test_an_expired_or_declined_page_fails_and_can_be_paid_again(self):
        payment = Payment.objects.get(id=self.checkout().json()["data"]["payment"]["id"])
        send_event(APIClient(), "checkout.session.expired", {"id": payment.checkout_session_id})
        payment.refresh_from_db()
        self.assertEqual((payment.status, payment.failure_reason), ("FAILED", "The payment page expired."))
        self.assertEqual(self.checkout().status_code, 200)
        self.assertEqual(Payment.objects.filter(request=self.request).count(), 2)

    def test_unknown_sessions_and_other_events_are_ignored(self):
        self.assertEqual(send_event(APIClient(), "checkout.session.completed", {"id": "cs_other"}).status_code, 200)
        self.assertEqual(send_event(APIClient(), "customer.created", {"id": "cus_1"}).status_code, 200)

    def test_a_payment_arriving_after_the_request_closed_is_refunded(self):
        payment = Payment.objects.get(id=self.checkout().json()["data"]["payment"]["id"])
        Request.objects.filter(id=self.request.id).update(status=Request.STATUS_CANCELLED)
        send_event(APIClient(), "checkout.session.completed", paid_session(payment))
        payment.refresh_from_db()
        self.assertEqual((payment.status, payment.refund_id), ("REFUNDED", f"re_test_{payment.id}"))


class ProcessingNeedsPaymentTests(PaymentTestCase):
    """FR-PAY-03 Processing a paid service waits for its confirmed payment."""

    def setUp(self):
        super().setUp()
        self.request = make_request(self.service, self.citizen, assigned_to=self.employee)
        self.staff = logged_in_client(self.employee)

    def decisions(self):
        response = self.staff.get(reverse("requests-detail", args=[self.request.id]))
        return response.json()["data"]["request"]["decisions"]

    def test_only_rejection_is_offered_before_the_payment(self):
        self.assertEqual(self.decisions(), ["REJECT"])
        response = self.staff.post(
            reverse("requests-complete", args=[self.request.id]),
            {
                "appointment_at": timezone.make_aware(
                    datetime.combine(WorkingCalendarService.next_working_day(), time(10, 0))
                ).isoformat()
            },
            format="json",
        )
        self.assertEqual((response.status_code, error_code(response)), (409, "payment_not_confirmed"))
        self.assertEqual(self.logged("REQUEST_DECISION_REFUSED"), 1)

    def test_every_decision_is_offered_once_paid(self):
        self.pay(self.request)
        self.assertEqual(self.decisions(), ["REQUEST_DOCUMENTS", "REJECT", "COMPLETE"])


class RefundTests(PaymentTestCase):
    """FR-PAY-06 Refund the fees when a request is rejected (and, by decision, when it is cancelled)."""

    def test_rejecting_a_paid_request_refunds_it(self):
        request = make_request(self.service, self.citizen, assigned_to=self.employee)
        payment = self.pay(request)
        response = logged_in_client(self.employee).post(
            reverse("requests-reject", args=[request.id]), {"reason": "The lease is not signed."}, format="json"
        )
        self.assertEqual(response.json()["data"]["request"]["payment_state"], "REFUNDED")
        payment.refresh_from_db()
        self.assertEqual((payment.status, payment.refund_id), ("REFUNDED", f"re_test_{payment.id}"))
        self.assertIn(("refund", payment.id, "pi_test_1"), FakeGateway.calls)
        self.assertEqual(self.logged("PAYMENT_REFUNDED"), 1)
        self.assertEqual(ArchivedRequest.objects.get(request=request).record["payment"]["state"], "REFUNDED")

    def test_a_refund_failure_keeps_the_request_open(self):
        request = make_request(self.service, self.citizen, assigned_to=self.employee)
        self.pay(request)
        with mock.patch.object(FakeGateway, "refund", side_effect=ExternalServiceError(code="payment_gateway_error")):
            response = logged_in_client(self.employee).post(
                reverse("requests-reject", args=[request.id]), {"reason": "The lease is not signed."}, format="json"
            )
        self.assertEqual(response.status_code, status.HTTP_502_BAD_GATEWAY)
        request.refresh_from_db()
        self.assertEqual(request.status, "IN_PROGRESS")
        self.assertEqual(Payment.objects.get(request=request).status, "SUCCEEDED")

    def test_a_demo_payment_is_returned_without_the_gateway(self):
        """seed_demo_requests pays with gateway "demo": no money moved, so nothing is sent to Stripe."""
        request = make_request(self.service, self.citizen, assigned_to=self.employee)
        payment = Payment.objects.create(
            request=request,
            department_id=request.department_id,
            citizen=self.citizen,
            amount=20,
            gateway="demo",
            status=Payment.STATUS_SUCCEEDED,
            paid_at=timezone.now(),
        )
        with mock.patch.object(FakeGateway, "refund", side_effect=ExternalServiceError(code="payment_gateway_error")):
            response = logged_in_client(self.employee).post(
                reverse("requests-reject", args=[request.id]), {"reason": "The lease is not signed."}, format="json"
            )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        payment.refresh_from_db()
        self.assertEqual((payment.status, payment.refund_id), ("REFUNDED", ""))
        self.assertEqual(self.logged("PAYMENT_REFUNDED"), 1)

    def test_cancelling_refunds_a_paid_request_and_closes_an_open_page(self):
        payment = self.pay()
        self.client.post(reverse("my-requests-cancel", args=[self.request.id]))
        payment.refresh_from_db()
        self.assertEqual(payment.status, "REFUNDED")
        other = make_request(self.service, self.citizen, status=Request.STATUS_NEW)
        pending = Payment.objects.get(id=self.checkout(other).json()["data"]["payment"]["id"])
        self.client.post(reverse("my-requests-cancel", args=[other.id]))
        pending.refresh_from_db()
        self.assertEqual(pending.status, "FAILED")
        self.assertIn(("cancel", pending.id), FakeGateway.calls)


class ReceiptTests(PaymentTestCase):
    """FR-PAY-05 The electronic receipt after a successful payment."""

    def test_the_receipt_is_itemized_from_the_request_version(self):
        payment = self.pay()
        response = self.client.get(reverse("payments-receipt", args=[payment.id]))
        receipt = response.json()["data"]["receipt"]
        self.assertEqual(receipt["receipt_number"], payment.receipt_number)
        self.assertEqual(
            (receipt["reference_number"], receipt["service_name"]), (self.request.reference_number, "Rental Contract")
        )
        self.assertEqual((receipt["fee"], receipt["amount"], receipt["status"]), (15, 20, "SUCCEEDED"))

    def test_no_receipt_before_the_payment_and_none_for_others(self):
        pending = self.checkout().json()["data"]["payment"]["id"]
        self.assertEqual(error_code(self.client.get(reverse("payments-receipt", args=[pending]))), "no_receipt")
        payment = self.pay()
        other = logged_in_client(make_user(ROLE_CITIZEN))
        self.assertEqual(other.get(reverse("payments-receipt", args=[payment.id])).status_code, 404)

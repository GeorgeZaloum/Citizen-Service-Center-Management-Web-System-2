from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.permissions import AllowAny
from rest_framework.views import APIView

from apps.payments.services import PaymentService
from apps.requests.services import RequestSubmissionService
from shared.responses import envelope, success_response
from shared.utils import client_ip

from .permissions import CanPay
from .serializers import CheckoutRequestSerializer, CheckoutSerializer, ReceiptSerializer


class CheckoutView(APIView):
    permission_classes = [CanPay]

    @extend_schema(
        tags=["payments"],
        summary="FR-PAY-01 Open the Stripe Test Mode payment page for my request (reused while it is open)",
        request=CheckoutRequestSerializer,
        responses={200: envelope("CheckoutResponse", {"payment": CheckoutSerializer()})},
    )
    def post(self, request):
        serializer = CheckoutRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        ip = client_ip(request)
        own_request = RequestSubmissionService.get_own_or_404(
            citizen=request.user, request_id=serializer.validated_data["request_id"], ip=ip
        )
        payment = PaymentService.start_checkout(actor=request.user, request=own_request, ip=ip)
        return success_response(data={"payment": CheckoutSerializer(payment).data}, message="Payment page ready")


class ReceiptView(APIView):
    permission_classes = [CanPay]

    @extend_schema(
        tags=["payments"],
        summary="FR-PAY-05 The electronic receipt of my confirmed payment",
        responses={200: envelope("ReceiptResponse", {"receipt": ReceiptSerializer()})},
    )
    def get(self, request, payment_id: int):
        payment = PaymentService.get_own_or_404(citizen=request.user, payment_id=payment_id, ip=client_ip(request))
        return success_response(
            data={"receipt": ReceiptSerializer(PaymentService.receipt(payment)).data}, message="Receipt"
        )


class StripeWebhookView(APIView):
    """Called by Stripe, not by a user: no session, no CSRF; the signature proves the sender (FR-PAY-02)."""

    authentication_classes = []
    permission_classes = [AllowAny]

    @extend_schema(
        tags=["payments"],
        summary="FR-PAY-02 Stripe notification (signed with the webhook secret)",
        request={"application/json": OpenApiTypes.OBJECT},
        parameters=[OpenApiParameter("Stripe-Signature", OpenApiTypes.STR, OpenApiParameter.HEADER, required=True)],
        responses={200: envelope("WebhookResponse")},
    )
    def post(self, request):
        PaymentService.handle_notification(
            payload=request.body, signature=request.headers.get("Stripe-Signature", ""), ip=client_ip(request)
        )
        return success_response(message="Notification received")

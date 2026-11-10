from rest_framework import serializers

from apps.payments.models import Payment


class CheckoutRequestSerializer(serializers.Serializer):
    request_id = serializers.IntegerField()


class CheckoutSerializer(serializers.ModelSerializer):
    """The gateway's payment page the citizen is sent to; the card data never reaches the system."""

    class Meta:
        model = Payment
        fields = ["id", "status", "amount", "currency", "checkout_url", "checkout_expires_at"]


class ReceiptStampSerializer(serializers.Serializer):
    code = serializers.CharField()
    name = serializers.CharField()
    price = serializers.IntegerField()
    quantity = serializers.IntegerField()


class ReceiptSerializer(serializers.Serializer):
    """FR-PAY-05: itemized from the service version the request belongs to."""

    receipt_number = serializers.CharField()
    reference_number = serializers.CharField()
    service_name = serializers.CharField()
    department_name = serializers.CharField()
    fee = serializers.IntegerField()
    stamps = ReceiptStampSerializer(many=True)
    amount = serializers.IntegerField()
    currency = serializers.CharField()
    gateway = serializers.CharField()
    paid_at = serializers.DateTimeField()
    status = serializers.ChoiceField(choices=Payment.STATUS_CHOICES)
    refunded_at = serializers.DateTimeField(allow_null=True)

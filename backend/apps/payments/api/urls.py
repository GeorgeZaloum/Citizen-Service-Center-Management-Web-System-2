from django.urls import path

from .views import CheckoutView, ReceiptView, StripeWebhookView

urlpatterns = [
    path("checkout/", CheckoutView.as_view(), name="payments-checkout"),
    path("<int:payment_id>/receipt/", ReceiptView.as_view(), name="payments-receipt"),
    path("webhooks/stripe/", StripeWebhookView.as_view(), name="payments-stripe-webhook"),
]

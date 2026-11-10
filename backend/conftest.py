import pytest


@pytest.fixture(autouse=True)
def _test_settings(settings, tmp_path):
    """Uploaded files go to a temporary folder, password hashing is fast, and payments never reach Stripe."""
    settings.MEDIA_ROOT = tmp_path / "media"
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
    settings.PAYMENT_GATEWAY = "apps.payments.tests.helpers.FakeGateway"
    from apps.payments.tests.helpers import FakeGateway

    FakeGateway.calls.clear()

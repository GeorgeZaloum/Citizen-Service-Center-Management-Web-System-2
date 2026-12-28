import pytest


@pytest.fixture(autouse=True)
def _test_settings(settings, tmp_path):
    """Uploaded files go to a temporary folder, password hashing is fast, payments never reach Stripe,
    governorate photos never come from Wikimedia Commons and nothing is sent to a translation engine."""
    settings.MEDIA_ROOT = tmp_path / "media"
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
    settings.PAYMENT_GATEWAY = "apps.payments.tests.helpers.FakeGateway"
    settings.GOVERNORATE_IMAGE_LIBRARY = "apps.regions.tests.helpers.FakeImageLibrary"
    settings.TRANSLATION_PROVIDER = "apps.translation.tests.helpers.FakeTranslator"
    from apps.payments.tests.helpers import FakeGateway
    from apps.translation.tests.helpers import FakeTranslator

    FakeTranslator.down = False
    FakeTranslator.calls.clear()

    FakeGateway.calls.clear()

import os
import shutil
import subprocess
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError

from apps.center_settings.selectors import current_integration_settings, payment_gateway_keys
from apps.center_settings.services import IntegrationSettingsService
from apps.center_settings.services.integration_settings_service import PLAIN_FIELDS

EVENTS = ",".join(
    [
        "checkout.session.completed",
        "checkout.session.async_payment_succeeded",
        "checkout.session.async_payment_failed",
        "checkout.session.expired",
    ]
)
# Where `winget install Stripe.StripeCli` puts the program when it is not on PATH yet.
WINGET_PATH = Path(os.environ.get("LOCALAPPDATA", "")) / (
    "Microsoft/WinGet/Packages/Stripe.StripeCli_Microsoft.Winget.Source_8wekyb3d8bbwe/stripe.exe"
)


class Command(BaseCommand):
    """Local development only: forwards Stripe Test Mode notifications to this server (FR-PAY-02).

    Stripe cannot reach localhost, so the Stripe CLI receives the notifications and posts them to the
    webhook endpoint. The secret key comes from the integration settings (FR-SET-03) and is never
    printed; the CLI's signing secret is saved there if it differs from the stored one.
    """

    help = "Forward Stripe Test Mode notifications to the local webhook endpoint (needs the Stripe CLI)."

    def add_arguments(self, parser):
        parser.add_argument("--port", type=int, default=8000, help="Port of the local backend (default 8000).")

    def handle(self, *args, **options):
        stripe_cli = shutil.which("stripe") or (str(WINGET_PATH) if WINGET_PATH.exists() else None)
        if stripe_cli is None:
            raise CommandError("The Stripe CLI is missing. Install it: winget install Stripe.StripeCli")
        keys = payment_gateway_keys()
        if not keys.secret_key:
            raise CommandError("Save the Stripe test keys first: PUT /api/v1/center-settings/integrations/")

        signing_secret = subprocess.run(
            [stripe_cli, "listen", "--api-key", keys.secret_key, "--print-secret"],
            capture_output=True,
            text=True,
            check=True,
        ).stdout.strip()
        if signing_secret.startswith("whsec_") and signing_secret != keys.webhook_secret:
            self._save_signing_secret(signing_secret)
            self.stdout.write(self.style.WARNING("saved    the Stripe CLI signing secret in the integration settings"))

        url = f"localhost:{options['port']}/api/v1/payments/webhooks/stripe/"
        self.stdout.write(self.style.SUCCESS(f"forward  Stripe notifications to {url} (Ctrl+C to stop)"))
        subprocess.call([stripe_cli, "listen", "--api-key", keys.secret_key, "--events", EVENTS, "--forward-to", url])

    @staticmethod
    def _save_signing_secret(signing_secret):
        row = current_integration_settings()
        attrs = {field: getattr(row, field) for field in PLAIN_FIELDS}
        IntegrationSettingsService.update(actor=None, attrs={**attrs, "stripe_webhook_secret": signing_secret})

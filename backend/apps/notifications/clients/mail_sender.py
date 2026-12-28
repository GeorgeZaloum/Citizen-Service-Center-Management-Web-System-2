from email.utils import formataddr
from smtplib import SMTPException

from django.conf import settings
from django.core.mail import EmailMessage, get_connection

from apps.center_settings.repositories import IntegrationSettingsRepository
from shared.utils import decrypt_secret

SEND_TIMEOUT_SECONDS = 10


class MailDeliveryError(Exception):
    """The email could not be handed to the mail server; the caller records it and carries on (UC-51 2a)."""


class MailSender:
    """Sends through the mail server saved in the integration settings (FR-SET-03).

    An empty user name logs in with the sender address (Gmail's case); the sender name, when set,
    is what the recipient sees instead of the address.
    """

    @staticmethod
    def send(*, to: str, subject: str, body: str) -> None:
        row = IntegrationSettingsRepository.get()
        if row is None or not row.smtp_host or not row.smtp_from_email:
            raise MailDeliveryError("The mail server is not configured.")
        try:
            connection = get_connection(
                backend=settings.EMAIL_BACKEND,
                host=row.smtp_host,
                port=row.smtp_port,
                username=row.smtp_username or row.smtp_from_email,
                password=decrypt_secret(row.smtp_password),
                use_tls=row.smtp_use_tls,
                timeout=SEND_TIMEOUT_SECONDS,
            )
            sender = (
                formataddr((row.smtp_from_name, row.smtp_from_email)) if row.smtp_from_name else row.smtp_from_email
            )
            EmailMessage(subject, body, sender, [to], connection=connection).send(fail_silently=False)
        except (SMTPException, OSError) as error:
            raise MailDeliveryError(str(error)[:300]) from error

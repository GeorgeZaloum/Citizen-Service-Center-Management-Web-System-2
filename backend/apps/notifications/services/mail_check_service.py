from apps.notifications.clients import MailDeliveryError, MailSender
from shared.exceptions import ExternalServiceError

TEST_SUBJECT = "رسالة تجريبية من مركز خدمات المواطنين"
TEST_BODY = (
    "مرحباً،\n\nهذه رسالة تجريبية للتأكد من إعدادات خادم البريد.\n"
    "وصولها يعني أن إشعارات البريد ستصل إلى المواطنين والكوادر من هذا العنوان."
)


class MailCheckService:
    """FR-SET-03: the administrator checks the saved mail server by sending one test email."""

    @staticmethod
    def send_test(*, to: str) -> None:
        try:
            MailSender.send(to=to, subject=TEST_SUBJECT, body=TEST_BODY)
        except MailDeliveryError as error:
            raise ExternalServiceError(
                "The test email could not be sent.", code="test_email_failed", details={"reason": str(error)}
            ) from error

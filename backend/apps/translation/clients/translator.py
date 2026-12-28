from abc import ABC, abstractmethod

from django.conf import settings
from django.utils.module_loading import import_string


class TranslationUnavailable(Exception):
    """The engine could not translate now (no network, refused, limit reached)."""


class Translator(ABC):
    """The one interface the system translates through (Adapter/Strategy, like PaymentGateway).

    The free Google endpoint is the default; another engine is a new class named in the
    TRANSLATION_PROVIDER setting, with no change elsewhere.
    """

    name = ""

    @abstractmethod
    def translate(self, texts: list[str], *, source: str = "ar", target: str = "en") -> list[str]:
        """Translate every text, in order; raise TranslationUnavailable if it cannot."""


def get_translator() -> Translator:
    return import_string(settings.TRANSLATION_PROVIDER)()

from .translator import TranslationUnavailable, Translator


class OfflineTranslator(Translator):
    """No engine: every text stays to be translated by hand (TRANSLATION_PROVIDER for a closed network)."""

    name = "offline"

    def translate(self, texts, *, source="ar", target="en"):
        if texts:
            raise TranslationUnavailable("Machine translation is turned off.")
        return []

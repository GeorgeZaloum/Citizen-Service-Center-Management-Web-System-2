from apps.translation.clients import TranslationUnavailable, Translator


class FakeTranslator(Translator):
    """No network in tests: «EN:» before the text, markers kept so the glossary is exercised.

    conftest.py installs it (TRANSLATION_PROVIDER). Set `FakeTranslator.down = True` to simulate
    an unavailable engine.
    """

    name = "fake"
    down = False
    calls: list[list[str]] = []

    def translate(self, texts, *, source="ar", target="en"):
        if FakeTranslator.down:
            raise TranslationUnavailable("engine down")
        FakeTranslator.calls.append(list(texts))
        return [f"EN:{text}" for text in texts]

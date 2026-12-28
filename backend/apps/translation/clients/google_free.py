import requests

from .translator import TranslationUnavailable, Translator

GOOGLE_URL = "https://translate.googleapis.com/translate_a/single"
MYMEMORY_URL = "https://api.mymemory.translated.net/get"
TIMEOUT_SECONDS = 8
# One request carries several texts joined by this line; Google keeps line breaks.
SEPARATOR = "\n§§§\n"
MAX_REQUEST_CHARS = 4500


class GoogleFreeTranslator(Translator):
    """Google Translate's free web endpoint (no key, no account), MyMemory as a fallback.

    Free and without registration, so it suits the project; it has no service guarantee,
    which is why a failure never blocks a save (TranslationService marks the text FAILED).
    """

    name = "google-free"

    def translate(self, texts, *, source="ar", target="en"):
        if not texts:
            return []
        try:
            return self._google(texts, source, target)
        except (requests.RequestException, ValueError, KeyError, IndexError, TypeError):
            pass
        try:
            return [self._mymemory(text, source, target) for text in texts]
        except (requests.RequestException, ValueError, KeyError, TypeError) as error:
            raise TranslationUnavailable(str(error)) from error

    # ------------------------------------------------------------------ Google
    def _google(self, texts, source, target):
        results = []
        for batch in _batches(texts):
            joined = SEPARATOR.join(batch)
            response = requests.get(
                GOOGLE_URL,
                params={"client": "gtx", "sl": source, "tl": target, "dt": "t", "q": joined},
                timeout=TIMEOUT_SECONDS,
            )
            response.raise_for_status()
            translated = "".join(part[0] for part in response.json()[0] if part and part[0])
            pieces = [piece.strip() for piece in translated.split("§§§")]
            if len(pieces) != len(batch):  # the separator was lost: one request per text
                pieces = [self._google_one(text, source, target) for text in batch]
            results.extend(pieces)
        return results

    def _google_one(self, text, source, target):
        response = requests.get(
            GOOGLE_URL,
            params={"client": "gtx", "sl": source, "tl": target, "dt": "t", "q": text},
            timeout=TIMEOUT_SECONDS,
        )
        response.raise_for_status()
        return "".join(part[0] for part in response.json()[0] if part and part[0]).strip()

    # ------------------------------------------------------------------ MyMemory
    def _mymemory(self, text, source, target):
        response = requests.get(
            MYMEMORY_URL, params={"q": text[:480], "langpair": f"{source}|{target}"}, timeout=TIMEOUT_SECONDS
        )
        response.raise_for_status()
        data = response.json()
        if int(data.get("responseStatus", 500)) != 200:
            raise ValueError(data.get("responseDetails") or "MyMemory refused")
        return data["responseData"]["translatedText"].strip()


def _batches(texts):
    batch, size = [], 0
    for text in texts:
        if batch and size + len(text) > MAX_REQUEST_CHARS:
            yield batch
            batch, size = [], 0
        batch.append(text)
        size += len(text) + len(SEPARATOR)
    if batch:
        yield batch

import logging

from apps.translation.clients import TranslationUnavailable, get_translator
from apps.translation.selectors import exact, protect, remembered, restore

logger = logging.getLogger(__name__)

TRANSLATION_MACHINE = "MACHINE"  # filled by the engine, not yet read by a person
TRANSLATION_REVIEWED = "REVIEWED"  # read (and maybe corrected) by its author
TRANSLATION_FAILED = "FAILED"  # the engine was unavailable: the English is to be written or retried
TRANSLATION_STATUS_CHOICES = [
    (TRANSLATION_MACHINE, "Machine translation"),
    (TRANSLATION_REVIEWED, "Reviewed"),
    (TRANSLATION_FAILED, "Translation failed"),
]

MAX_TEXTS = 60
MAX_TEXT_CHARS = 5000


class TranslationService:
    """Arabic → English when content is written, stored next to the Arabic (`*_en` columns).

    Translating at write time, not at read time, means switching the interface language needs no
    request and no engine: both texts are already in every response. A failed engine never blocks
    a save; the English stays empty and the record is marked FAILED.
    """

    @staticmethod
    def translate(texts: list[str]) -> list[str] | None:
        """The English of every text (empty stays empty), or None if the engine is unavailable."""
        result, complete = TranslationService.translate_known(texts)
        return result if complete else None

    @staticmethod
    def translate_known(texts: list[str]) -> tuple[list[str], bool]:
        """The English of every text; when the engine is unavailable, what the glossary and the
        translation memory know is still returned, the rest is empty, and `complete` is False."""
        result = [""] * len(texts)
        wanted = []
        for index, text in enumerate(texts):
            text = (text or "").strip()
            if not text:
                continue
            known = exact(text) or remembered(text)
            if known:
                result[index] = known
            else:
                wanted.append((index, text))
        if not wanted:
            return result, True
        protected = [protect(text) for _, text in wanted]
        try:
            translated = get_translator().translate([text for text, _ in protected])
        except TranslationUnavailable as error:
            logger.warning("Machine translation unavailable: %s", error)
            return result, False
        if len(translated) != len(wanted):
            return result, False
        for (index, _), (_, found), english in zip(wanted, protected, translated, strict=True):
            result[index] = restore(english, found).strip()
        return result, True

    @staticmethod
    def fill(values: dict, pairs: dict[str, str], *, before: dict | None = None) -> tuple[dict, str | None]:
        """The English to store for the Arabic in `values`.

        `pairs` maps each Arabic attribute to its English one. An English value the author sent is
        kept as is; otherwise the Arabic is translated when it is new (`before` is None) or changed.
        A value is a text, a list of texts (drop-down options), or a list of {name, description}
        (landmarks). Returns ({english attribute: value}, status): status is MACHINE, FAILED, or
        None when nothing was translated.
        """
        targets = [
            (arabic, english)
            for arabic, english in pairs.items()
            if arabic in values and english not in values and (before is None or before.get(arabic) != values[arabic])
        ]
        if not targets:
            return {}, None
        flat, shapes = [], []
        for arabic, _ in targets:
            texts, shape = _flatten(values[arabic])
            shapes.append((len(flat), len(texts), shape))
            flat.extend(texts)
        translated, complete = TranslationService.translate_known(flat)
        status = TRANSLATION_MACHINE if complete else TRANSLATION_FAILED
        result = {}
        for (_, english), (start, count, shape) in zip(targets, shapes, strict=True):
            result[english] = _unflatten(translated[start : start + count], shape)
        return result, status


def _flatten(value):
    if isinstance(value, str):
        return [value], "text"
    if isinstance(value, list) and all(isinstance(item, dict) for item in value):
        texts = []
        for item in value:
            texts.extend([item.get("name", ""), item.get("description", "")])
        return texts, "pairs"
    if isinstance(value, list):
        return [str(item) for item in value], "list"
    return [], "text"


def _unflatten(texts, shape):
    if shape == "text":
        return texts[0] if texts else ""
    if shape == "pairs":
        return [{"name": texts[i], "description": texts[i + 1]} for i in range(0, len(texts), 2)]
    return list(texts)

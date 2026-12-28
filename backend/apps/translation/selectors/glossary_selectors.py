"""Official terms the engine must not paraphrase.

TERMS: a text that is exactly one of these terms (a field label, an option, a stamp name) gets the
official English directly. NAMES: proper names kept inside sentences: each is replaced by a marker
before the text is sent ([T0], [T1]…, which the engine leaves alone) and put back in English after.
Only names go in NAMES, because a marker inside a phrase can break its grammar.
"""

TERMS = {
    "مركز خدمة المواطن": "Citizen Service Center",
    "السجل المدني": "Civil Registry",
    "الأحوال المدنية": "Civil Affairs",
    "إخراج قيد فردي": "Individual civil record extract",
    "إخراج قيد عائلي": "Family civil record extract",
    "إخراج قيد": "Civil record extract",
    "بيان عائلي": "Family statement",
    "بيان زواج": "Marriage statement",
    "دفتر العائلة": "Family booklet",
    "البطاقة الشخصية": "National ID card",
    "الهوية الشخصية": "National ID card",
    "الرقم الوطني": "National number",
    "جواز السفر": "Passport",
    "غير محكوم": "Criminal record certificate",
    "سند إقامة": "Residence certificate",
    "إجازة السوق": "Driving licence",
    "طابع مالي": "Fiscal stamp",
    "طابع الهلال الأحمر": "Red Crescent stamp",
    "طابع الشهيد": "Martyr stamp",
    "طابع الإدارة المحلية": "Local administration stamp",
    "طابع المساهمة العسكرية": "Military support stamp",
    "طابع إعادة الإعمار": "Reconstruction stamp",
    "طابع نقابة المحامين": "Bar Association stamp",
    "البلدية": "Municipality",
    "المرور": "Traffic",
    "خاصة": "Private",
    "عامة": "Public",
    "أخرى": "Other",
}

NAMES = {
    "مركز خدمة المواطن": "Citizen Service Center",
    "مركز خدمات المواطنين": "Citizen Service Center",
    "السجل المدني": "Civil Registry",
    "ل.س": "SYP",
}

_NAMES = sorted(NAMES, key=len, reverse=True)


def exact(text: str) -> str | None:
    return TERMS.get(text.strip())


def protect(text: str) -> tuple[str, list[str]]:
    """Replace the proper names in `text` by markers; returns the text and the English of each marker."""
    found = []
    for name in _NAMES:
        if name in text:
            text = text.replace(name, f"[T{len(found)}]")
            found.append(NAMES[name])
    return text, found


def restore(text: str, found: list[str]) -> str:
    for index, english in enumerate(found):
        for marker in (f"[T{index}]", f"[ T{index} ]", f"[t{index}]"):
            text = text.replace(marker, english)
    return text

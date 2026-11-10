"""The demo transactions of the basic departments (seed_demo_services and seed_demo_requests).

Documents and fees follow the sources named in the project reference file: the civil-registry fee
table of the Homs Governorate (service fee 400, fiscal stamp 300, local stamps 100 + 100, Red
Crescent stamp 200 old SYP), Ministry of Interior decision 951 on registering rent contracts, the
Aleppo City Council guide for shop licences, and published guides for driving licence renewal.
Amounts are in new Syrian pounds (old amounts divided by 100). Where no source gave an amount,
it is a plausible estimate and the reference file says so.

Each field: (label, type, required, options, sample answer for the demo requests).
Each attachment: (name, description, allowed types, max size MB, required).
Stamps: {stamp code: quantity}.
"""

ALL = ["PDF", "JPG", "PNG"]
PHOTO = ["JPG", "PNG"]
PURPOSES = ["معاملة رسمية", "سفر", "زواج", "تسجيل في مدرسة أو جامعة", "أخرى"]

DEMO_CATALOG = {
    "البلدية": [
        {
            "name": "تسجيل عقد إيجار",
            "description": "تسجيل عقد إيجار سكني أو تجاري أو مهني أو صناعي لدى الوحدة الإدارية، وفق قرار وزارة "
            "الداخلية 951 الذي يوجب تسجيل عقود الإيجار.",
            "days": 3,
            "fee": 15,
            "stamps": {"FISCAL": 2, "LOCAL": 1, "RED_CRESCENT": 1, "MARTYR": 1},
            "fields": [
                ("عنوان العقار", "TEXT", True, [], "دمشق - المزة - شارع الجلاء - بناء 12"),
                ("المنطقة العقارية ورقم العقار", "TEXT", True, [], "المزة - العقار 2154/3"),
                ("نوع الإيجار", "LIST", True, ["سكني", "تجاري", "مهني", "صناعي"], "سكني"),
                ("مدة العقد بالأشهر", "NUMBER", True, [], 12),
                ("الأجرة الشهرية بالليرة السورية", "NUMBER", True, [], 3500),
                ("تاريخ بدء العقد", "DATE", True, [], "2026-11-01"),
            ],
            "attachments": [
                ("عقد الإيجار موقّعاً من الطرفين", "", ALL, 5, True),
                ("إثبات ملكية العقار", "بيان قيد عقاري، أو عقد الجمعية السكنية أو مؤسسة الإسكان", ALL, 5, True),
                ("صورة البطاقة الشخصية للمؤجر", "", ALL, 3, True),
                ("صورة البطاقة الشخصية للمستأجر", "", ALL, 3, True),
                ("آخر إيصال كهرباء أو براءة ذمة من مؤسسة الكهرباء", "", ALL, 3, True),
                ("براءة ذمة مالية للطرفين", "من مديرية المالية", ALL, 3, True),
                ("وكالة مصدّقة", "إن كان أحد الطرفين وكيلاً، على ألا يتجاوز تصديقها ثلاثة أشهر", ALL, 5, False),
            ],
        },
        {
            "name": "ترخيص مؤقت لمحل تجاري",
            "description": "ترخيص مؤقت لممارسة نشاط تجاري في محل ضمن حدود المدينة إلى حين صدور الترخيص الدائم.",
            "days": 10,
            "fee": 100,
            "stamps": {"FISCAL": 2, "RED_CRESCENT": 1, "MARTYR": 1},
            "fields": [
                ("اسم المحل التجاري", "TEXT", True, [], "بقالية الياسمين"),
                ("نوع النشاط", "LIST", True, ["مواد غذائية", "ألبسة", "مطعم أو مقهى", "خدمات", "أخرى"], "مواد غذائية"),
                ("عنوان المحل", "TEXT", True, [], "دمشق - ركن الدين - شارع أسد الدين"),
                ("مساحة المحل بالمتر المربع", "NUMBER", True, [], 40),
            ],
            "attachments": [
                ("وثيقة حق الانتفاع", "سند ملكية المحل أو عقد إيجار مسجل", ALL, 5, True),
                ("صورة البطاقة الشخصية", "", ALL, 3, True),
                ("البطاقة الصحية", "", ALL, 3, True),
                ("براءة ذمة", "", ALL, 3, True),
                ("سند تعهد موثّق لدى الكاتب بالعدل", "", ALL, 5, True),
            ],
        },
        {
            "name": "سند إقامة",
            "description": "وثيقة تثبت مكان سكن المواطن ضمن حدود الوحدة الإدارية.",
            "days": 2,
            "fee": 3,
            "stamps": {"FISCAL": 1, "LOCAL": 1},
            "fields": [
                ("الحي", "TEXT", True, [], "باب توما"),
                ("العنوان التفصيلي", "TEXT", True, [], "دمشق - باب توما - حارة الجوّانية - بناء 4"),
                ("مدة الإقامة بالسنوات", "NUMBER", False, [], 6),
                ("الغاية من السند", "LIST", True, PURPOSES, "معاملة رسمية"),
            ],
            "attachments": [
                ("إثبات السكن", "عقد إيجار مسجل أو سند ملكية", ALL, 5, True),
                ("فاتورة كهرباء أو مياه حديثة", "", ALL, 3, False),
            ],
        },
    ],
    "المرور": [
        {
            "name": "تجديد إجازة السوق",
            "description": "تجديد إجازة سوق منتهية أو قاربت على الانتهاء، بعد فحص طبي للنظر والسمع في مركز معتمد.",
            "days": 7,
            "fee": 2000,
            "stamps": {"FISCAL": 2, "RED_CRESCENT": 1, "MARTYR": 1},
            "fields": [
                ("رقم إجازة السوق", "TEXT", True, [], "1234567"),
                ("فئة الإجازة", "LIST", True, ["خاصة", "عامة", "دراجة نارية", "آليات ثقيلة"], "خاصة"),
                ("تاريخ انتهاء الإجازة", "DATE", True, [], "2026-12-15"),
            ],
            "attachments": [
                ("صورة البطاقة الشخصية", "سارية المفعول", ALL, 3, True),
                ("صورتان شخصيتان حديثتان", "بخلفية بيضاء", PHOTO, 2, True),
                ("إجازة السوق القديمة", "", ALL, 3, True),
                ("تقرير الفحص الطبي", "فحص النظر والسمع من مركز معتمد", ALL, 5, True),
            ],
        },
        {
            "name": "بدل ضائع لإجازة السوق",
            "description": "إصدار إجازة سوق بدل الإجازة الضائعة أو التالفة.",
            "days": 7,
            "fee": 1500,
            "stamps": {"FISCAL": 2, "RED_CRESCENT": 1},
            "fields": [
                ("رقم إجازة السوق المفقودة", "TEXT", False, [], "7654321"),
                ("فئة الإجازة", "LIST", True, ["خاصة", "عامة", "دراجة نارية", "آليات ثقيلة"], "عامة"),
                ("سبب الطلب", "LIST", True, ["ضياع", "تلف"], "ضياع"),
            ],
            "attachments": [
                ("صورة البطاقة الشخصية", "سارية المفعول", ALL, 3, True),
                ("صورتان شخصيتان حديثتان", "بخلفية بيضاء", PHOTO, 2, True),
                ("ضبط الشرطة بالضياع أو الإجازة التالفة", "", ALL, 5, True),
            ],
        },
    ],
    "السجل المدني": [
        {
            "name": "بيان عائلي",
            "description": "بيان بأفراد الأسرة المسجلين على قيد رب الأسرة في السجل المدني.",
            "days": 1,
            "fee": 5,
            "stamps": {"FISCAL": 1, "LOCAL": 2, "RED_CRESCENT": 1},
            "fields": [
                ("اسم رب الأسرة", "TEXT", True, [], "محمود المصري"),
                ("محل القيد ورقمه", "TEXT", False, [], "دمشق - الميدان - 215"),
                ("الغاية من البيان", "LIST", True, PURPOSES, "معاملة رسمية"),
            ],
            "attachments": [("صورة البطاقة الأسرية", "إن وُجدت", ALL, 3, False)],
        },
        {
            "name": "إخراج قيد فردي",
            "description": "وثيقة بالبيانات المدنية لشخص واحد كما هي مسجلة في السجل المدني.",
            "days": 1,
            "fee": 5,
            "stamps": {"FISCAL": 1, "LOCAL": 2, "RED_CRESCENT": 1},
            "fields": [
                ("اسم الأم", "TEXT", True, [], "فاطمة"),
                ("محل القيد ورقمه", "TEXT", False, [], "دمشق - الميدان - 215"),
                ("الغاية من الإخراج", "LIST", True, PURPOSES, "سفر"),
            ],
            "attachments": [],
        },
        {
            "name": "بيان زواج",
            "description": "بيان بواقعة الزواج المسجلة في السجل المدني.",
            "days": 1,
            "fee": 5,
            "stamps": {"FISCAL": 1, "LOCAL": 2, "RED_CRESCENT": 1},
            "fields": [
                ("اسم الزوج", "TEXT", True, [], "أحمد المصري"),
                ("اسم الزوجة", "TEXT", True, [], "سلمى يوسف"),
                ("تاريخ تسجيل الزواج", "DATE", False, [], "2020-06-14"),
            ],
            "attachments": [],
        },
    ],
}

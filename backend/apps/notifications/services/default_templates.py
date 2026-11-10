from apps.notifications.models import Notification

N = Notification
REQUEST_PLACEHOLDERS = ["citizen_name", "reference_number", "service_name", "status", "reason"]
OVERDUE_PLACEHOLDERS = ["recipient_name", "reference_number", "service_name", "status", "due_date"]
COMPLAINT_PLACEHOLDERS = ["citizen_name", "complaint_number", "reference_number", "service_name", "action"]

# The default text of every email event, in the language of the interface. FR-SET-02 edits them.
DEFAULTS = {
    N.EVENT_REQUEST_SUBMITTED: (
        "تم استلام طلبك {reference_number}",
        "مرحباً {citizen_name}،\n\nاستلمنا طلبك لخدمة {service_name}.\nالرقم المرجعي: {reference_number}\n"
        "يمكنك متابعة الطلب من حسابك بهذا الرقم.",
    ),
    N.EVENT_REQUEST_TAKEN: (
        "بدأت معالجة طلبك {reference_number}",
        "مرحباً {citizen_name}،\n\nبدأ موظف القسم معالجة طلبك لخدمة {service_name}.\nالحالة الآن: {status}.",
    ),
    N.EVENT_DOCUMENTS_REQUESTED: (
        "مطلوب مستندات إضافية للطلب {reference_number}",
        "مرحباً {citizen_name}،\n\nيحتاج طلبك لخدمة {service_name} إلى مستندات إضافية.\nالسبب: {reason}\n"
        "ارفع المستندات المطلوبة من حسابك على الطلب نفسه.",
    ),
    N.EVENT_REQUEST_COMPLETED: (
        "تم إنجاز طلبك {reference_number}",
        "مرحباً {citizen_name}،\n\nتم إنجاز طلبك لخدمة {service_name}.\nتجد النتيجة أو موعد الاستلام في حسابك.",
    ),
    N.EVENT_REQUEST_REJECTED: (
        "تم رفض طلبك {reference_number}",
        "مرحباً {citizen_name}،\n\nتم رفض طلبك لخدمة {service_name}.\nالسبب: {reason}\n"
        "إن كنت قد دفعت الرسوم فسيتم استردادها.",
    ),
    N.EVENT_REQUEST_CANCELLED: (
        "تم إلغاء طلبك {reference_number}",
        "مرحباً {citizen_name}،\n\nتم إلغاء طلبك لخدمة {service_name} بناءً على طلبك.\n"
        "إن كنت قد دفعت الرسوم فسيتم استردادها.",
    ),
    N.EVENT_REQUEST_OVERDUE: (
        "الطلب {reference_number} تجاوز موعد إنجازه",
        "مرحباً {recipient_name}،\n\nتجاوز الطلب {reference_number} لخدمة {service_name} موعد إنجازه ({due_date}).\n"
        "حالته الآن: {status}.",
    ),
    N.EVENT_COMPLAINT_CLOSED: (
        "تمت معالجة شكواك {complaint_number}",
        "مرحباً {citizen_name}،\n\nتمت معالجة شكواك {complaint_number} على الطلب {reference_number} "
        "لخدمة {service_name}.\nالإجراء المتخذ: {action}",
    ),
}

_SPECIAL_PLACEHOLDERS = {
    N.EVENT_REQUEST_OVERDUE: OVERDUE_PLACEHOLDERS,
    N.EVENT_COMPLAINT_CLOSED: COMPLAINT_PLACEHOLDERS,
}
ALLOWED_PLACEHOLDERS = {event: _SPECIAL_PLACEHOLDERS.get(event, REQUEST_PLACEHOLDERS) for event in DEFAULTS}

STATUS_NAMES = {
    "NEW": "جديد",
    "IN_PROGRESS": "قيد المعالجة",
    "AWAITING_DOCUMENTS": "بانتظار مستندات",
    "COMPLETED": "منجز",
    "REJECTED": "مرفوض",
    "CANCELLED": "ملغى",
}

SAMPLE_CONTEXT = {
    "citizen_name": "رنا خوري",
    "recipient_name": "سامر حداد",
    "reference_number": "REQ-2026-000123",
    "service_name": "سند إقامة",
    "status": STATUS_NAMES["IN_PROGRESS"],
    "reason": "صورة العقد غير واضحة",
    "due_date": "2026-11-20",
    "complaint_number": "CMP-2026-000007",
    "action": "تمت مراجعة الطلب مع الموظف وتسريع إنجازه.",
}

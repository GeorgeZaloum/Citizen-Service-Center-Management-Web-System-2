from django.db import models

from .notification import Notification

N = Notification
REQUEST_PLACEHOLDERS = ["citizen_name", "reference_number", "service_name", "status", "reason"]
OVERDUE_PLACEHOLDERS = ["recipient_name", "reference_number", "service_name", "status", "due_date"]
DELAY_PLACEHOLDERS = [*OVERDUE_PLACEHOLDERS, "department_name", "employee_name", "late_by", "remaining"]
CLOSING_CITIZEN_PLACEHOLDERS = [
    "citizen_name",
    "reference_number",
    "service_name",
    "department_name",
    "deadline",
    "message",
    "redirect",
]
STAFF_PLACEHOLDERS = ["recipient_name", "department_name", "deadline", "open_requests", "message", "remaining"]
ARCHIVE_PLACEHOLDERS = ["recipient_name", "period", "items", "reason"]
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
    N.EVENT_REQUEST_DUE_SOON: (
        "اقترب موعد إنجاز الطلب {reference_number}",
        "مرحباً {recipient_name}،\n\nيبقى على موعد إنجاز الطلب {reference_number} لخدمة {service_name} "
        "{remaining} من وقت العمل (الموعد: {due_date}).\nحالته الآن: {status}.",
    ),
    N.EVENT_REQUEST_ESCALATED: (
        "تصعيد: الطلب {reference_number} متأخر في قسم {department_name}",
        "مرحباً {recipient_name}،\n\nالطلب {reference_number} لخدمة {service_name} في قسم {department_name} "
        "متأخر {late_by} من وقت العمل عن موعده ({due_date}).\nالموظف المسؤول: {employee_name}.\n"
        "حالته الآن: {status}.",
    ),
    N.EVENT_DEPARTMENT_CLOSING: (
        "قسم {department_name} سيُغلق: طلبك {reference_number}",
        "مرحباً {citizen_name}،\n\nسيُغلق قسم {department_name}، وسيُنجز طلبك {reference_number} لخدمة "
        "{service_name} قبل {deadline}.\n{message}\n{redirect}",
    ),
    N.EVENT_DEPARTMENT_CLOSING_STAFF: (
        "إغلاق قسم {department_name} في {deadline}",
        "مرحباً {recipient_name}،\n\nتقرر إغلاق قسم {department_name}. توقف استقبال الطلبات الجديدة، "
        "ويجب إنجاز الطلبات المفتوحة ({open_requests}) قبل {deadline}.\n{message}",
    ),
    N.EVENT_CLOSURE_REMINDER: (
        "تذكير: يبقى {remaining} على إغلاق قسم {department_name}",
        "مرحباً {recipient_name}،\n\nيبقى {remaining} من وقت العمل على موعد إغلاق قسم {department_name} "
        "({deadline}). الطلبات المفتوحة: {open_requests}.",
    ),
    N.EVENT_CLOSURE_CANCELLED: (
        "أُلغي إغلاق قسم {department_name}",
        "مرحباً {recipient_name}،\n\nأُلغي قرار إغلاق قسم {department_name}، ويعود العمل فيه كالمعتاد.",
    ),
    N.EVENT_DEPARTMENT_CLOSED: (
        "أُغلق قسم {department_name}",
        "مرحباً {recipient_name}،\n\nأُنجزت كل طلبات قسم {department_name} وأُغلق القسم.\n{message}",
    ),
    N.EVENT_MONTHLY_ARCHIVE_DONE: (
        "اكتملت الأرشفة الشهرية لـ {period}",
        "مرحباً {recipient_name}،\n\nاكتملت أرشفة شهر {period} آلياً: {items} سجلاً، "
        "في حزمة موقّعة ببصمة SHA-256 ومربوطة بالحزمة السابقة.",
    ),
    N.EVENT_MONTHLY_ARCHIVE_FAILED: (
        "فشلت الأرشفة الشهرية لـ {period}",
        "مرحباً {recipient_name}،\n\nفشلت أرشفة شهر {period}: {reason}\nستُعاد المحاولة في نافذة الراحة التالية.",
    ),
    N.EVENT_COMPLAINT_CLOSED: (
        "تمت معالجة شكواك {complaint_number}",
        "مرحباً {citizen_name}،\n\nتمت معالجة شكواك {complaint_number} على الطلب {reference_number} "
        "لخدمة {service_name}.\nالإجراء المتخذ: {action}",
    ),
}

_SPECIAL_PLACEHOLDERS = {
    N.EVENT_REQUEST_OVERDUE: DELAY_PLACEHOLDERS,
    N.EVENT_REQUEST_DUE_SOON: DELAY_PLACEHOLDERS,
    N.EVENT_REQUEST_ESCALATED: DELAY_PLACEHOLDERS,
    N.EVENT_DEPARTMENT_CLOSING: CLOSING_CITIZEN_PLACEHOLDERS,
    N.EVENT_DEPARTMENT_CLOSING_STAFF: STAFF_PLACEHOLDERS,
    N.EVENT_CLOSURE_REMINDER: STAFF_PLACEHOLDERS,
    N.EVENT_CLOSURE_CANCELLED: STAFF_PLACEHOLDERS,
    N.EVENT_DEPARTMENT_CLOSED: STAFF_PLACEHOLDERS,
    N.EVENT_MONTHLY_ARCHIVE_DONE: ARCHIVE_PLACEHOLDERS,
    N.EVENT_MONTHLY_ARCHIVE_FAILED: ARCHIVE_PLACEHOLDERS,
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
    "department_name": "البلدية",
    "employee_name": "سامر حداد",
    "late_by": "يوما عمل و3 ساعات",
    "remaining": "يوم عمل واحد",
    "deadline": "2026-12-31 15:00",
    "message": "دُمجت إجراءات القسم في قسم المالية.",
    "redirect": "القسم الجديد: المالية",
    "open_requests": "7",
    "period": "2026-11",
    "items": "1843",
}


class NotificationTemplate(models.Model):
    """The edited text of an event's email (FR-SET-02). An event without a row uses its default text."""

    event = models.CharField(max_length=30, choices=Notification.EVENT_CHOICES, unique=True)
    subject = models.CharField(max_length=200)
    body = models.TextField()
    updated_by = models.ForeignKey("accounts.User", on_delete=models.PROTECT, null=True, blank=True, related_name="+")
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "notification_templates"
        ordering = ["event"]

    def __str__(self):
        return self.event

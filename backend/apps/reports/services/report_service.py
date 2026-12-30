from datetime import date, datetime

from django.utils import timezone

from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.center_settings.selectors import current_center_settings
from apps.reports import selectors
from apps.reports.clients import ExcelWriter, PdfWriter, ReportFileError
from shared.exceptions import BusinessRuleViolation, ExternalServiceError, ValidationFailed

TYPE_REQUESTS = "REQUESTS"
TYPE_PROCESSING_TIME = "PROCESSING_TIME"
TYPE_PRODUCTIVITY = "PRODUCTIVITY"
TYPE_SATISFACTION = "SATISFACTION"
TYPE_REVENUE = "REVENUE"
REPORT_TYPES = [TYPE_REQUESTS, TYPE_PROCESSING_TIME, TYPE_PRODUCTIVITY, TYPE_SATISFACTION, TYPE_REVENUE]

FORMAT_PDF = "pdf"
FORMAT_EXCEL = "xlsx"
FORMATS = {
    FORMAT_PDF: ("application/pdf", PdfWriter),
    FORMAT_EXCEL: ("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ExcelWriter),
}

# The screen shows the labels in the language of the interface; the exported file is in Arabic.
TITLES = {
    TYPE_REQUESTS: "تقرير الطلبات",
    TYPE_PROCESSING_TIME: "تقرير زمن المعالجة",
    TYPE_PRODUCTIVITY: "تقرير إنتاجية الموظفين",
    TYPE_SATISFACTION: "تقرير الرضا والتقييمات",
    TYPE_REVENUE: "تقرير الإيرادات (مبالغ اختبارية)",
}
TITLES_EN = {
    TYPE_REQUESTS: "Requests report",
    TYPE_PROCESSING_TIME: "Processing time report",
    TYPE_PRODUCTIVITY: "Employee productivity report",
    TYPE_SATISFACTION: "Satisfaction and ratings report",
    TYPE_REVENUE: "Revenue report (test amounts)",
}
STATUS_NAMES = {
    "NEW": "جديد",
    "IN_PROGRESS": "قيد المعالجة",
    "AWAITING_DOCUMENTS": "بانتظار مستندات",
    "COMPLETED": "منجز",
    "REJECTED": "مرفوض",
    "CANCELLED": "ملغى",
    "SUCCEEDED": "مدفوع",
    "REFUNDED": "مسترد",
}

STATUS_NAMES_EN = {
    "NEW": "New",
    "IN_PROGRESS": "In progress",
    "AWAITING_DOCUMENTS": "Awaiting documents",
    "COMPLETED": "Completed",
    "REJECTED": "Rejected",
    "CANCELLED": "Cancelled",
}


def _total(label, label_en, value):
    return {"label": label, "label_en": label_en, "value": value}


def _column(key, label, label_en, kind="text"):
    return {"key": key, "label": label, "label_en": label_en, "kind": kind}


COLUMNS = {
    TYPE_REQUESTS: [
        _column("reference_number", "الرقم المرجعي", "Reference number"),
        _column("service_name", "الخدمة", "Service"),
        _column("department_name", "القسم", "Department"),
        _column("status", "الحالة", "Status", "status"),
        _column("employee_name", "الموظف", "Employee"),
        _column("submitted_at", "تاريخ التقديم", "Submitted on", "datetime"),
        _column("closed_at", "تاريخ الإغلاق", "Closed on", "datetime"),
    ],
    TYPE_PROCESSING_TIME: [
        _column("reference_number", "الرقم المرجعي", "Reference number"),
        _column("service_name", "الخدمة", "Service"),
        _column("employee_name", "الموظف", "Employee"),
        _column("started_at", "بدء المعالجة", "Processing started", "datetime"),
        _column("closed_at", "الإنجاز", "Completed on", "datetime"),
        _column("hours", "المدة (ساعة)", "Duration (hours)", "number"),
    ],
    TYPE_PRODUCTIVITY: [
        _column("employee_name", "الموظف", "Employee"),
        _column("department_name", "القسم", "Department"),
        _column("completed", "منجزة", "Completed", "number"),
        _column("rejected", "مرفوضة", "Rejected", "number"),
        _column("processed", "المجموع", "Total", "number"),
        _column("open_now", "مفتوحة لديه الآن", "Open now", "number"),
        _column("avg_hours", "متوسط المدة (ساعة)", "Average duration (hours)", "number"),
    ],
    TYPE_SATISFACTION: [
        _column("reference_number", "الرقم المرجعي", "Reference number"),
        _column("service_name", "الخدمة", "Service"),
        _column("employee_name", "الموظف", "Employee"),
        _column("service_score", "تقييم الخدمة", "Service rating", "number"),
        _column("employee_score", "تقييم الموظف", "Employee rating", "number"),
        _column("comment", "التعليق", "Comment"),
        _column("created_at", "التاريخ", "Date", "datetime"),
    ],
    TYPE_REVENUE: [
        _column("receipt_number", "رقم الإيصال", "Receipt number"),
        _column("reference_number", "الرقم المرجعي", "Reference number"),
        _column("service_name", "الخدمة", "Service"),
        _column("department_name", "القسم", "Department"),
        _column("amount", "المبلغ (ل.س)", "Amount (SYP)", "number"),
        _column("status", "الحالة", "Status", "status"),
        _column("paid_at", "تاريخ الدفع", "Paid on", "datetime"),
        _column("refunded_at", "تاريخ الاسترداد", "Refunded on", "datetime"),
    ],
}


class ReportService:
    """UC-64 Filter Reports and UC-65 Export Report (FR-RPT-01, FR-RPT-02)."""

    @staticmethod
    def run(report_type, scope) -> dict:
        if report_type not in REPORT_TYPES:
            raise ValidationFailed(code="invalid_report_type", details={"type": ["Unknown report type."]})
        rows, totals = getattr(ReportService, f"_{report_type.lower()}")(scope)
        return {
            "type": report_type,
            "title": TITLES[report_type],
            "title_en": TITLES_EN[report_type],
            "filters": scope.filters(),
            "columns": COLUMNS[report_type],
            "rows": rows,
            "totals": totals,
        }

    # ------------------------------------------------------------------ the five reports
    @staticmethod
    def _requests(scope):
        rows = [
            {
                "reference_number": r.reference_number,
                "service_name": r.service.name,
                "service_name_en": r.service.name_en,
                "department_name": r.department.name,
                "department_name_en": r.department.name_en,
                "status": r.status,
                "employee_name": r.assigned_to.full_name if r.assigned_to_id else None,
                "submitted_at": r.submitted_at,
                "closed_at": r.closed_at,
            }
            for r in selectors.requests_submitted_in(scope)
        ]
        counts = selectors.request_counts(scope)
        totals = [_total("عدد الطلبات", "Requests", counts["total"])] + [
            {"label": STATUS_NAMES[s["status"]], "label_en": STATUS_NAMES_EN[s["status"]], "value": s["count"]}
            for s in counts["by_status"]
            if s["count"]
        ]
        return rows, totals

    @staticmethod
    def _processing_time(scope):
        rows = selectors.completed_with_times(scope)
        summary = selectors.processing_time(scope, rows)
        return rows, [
            _total("الطلبات المنجزة", "Completed requests", len(rows)),
            _total("متوسط المدة (ساعة)", "Average duration (hours)", summary["avg_hours"]),
        ]

    @staticmethod
    def _productivity(scope):
        rows = selectors.productivity(scope)
        return rows, [
            _total("منجزة", "Completed", sum(r["completed"] for r in rows)),
            _total("مرفوضة", "Rejected", sum(r["rejected"] for r in rows)),
            _total("المجموع", "Total", sum(r["processed"] for r in rows)),
        ]

    @staticmethod
    def _satisfaction(scope):
        rows = [
            {
                "reference_number": r.request.reference_number,
                "service_name": r.service.name,
                "service_name_en": r.service.name_en,
                "employee_name": r.employee.full_name,
                "service_score": r.service_score,
                "employee_score": r.employee_score,
                "comment": r.comment,
                "created_at": r.created_at,
            }
            for r in selectors.ratings_in_scope(scope)
        ]
        summary = selectors.satisfaction(scope)
        return rows, [
            _total("عدد التقييمات", "Ratings", summary["ratings"]),
            {
                "label": "متوسط تقييم الخدمة",
                "label_en": "Average service rating",
                "value": summary["avg_service_score"],
            },
            {
                "label": "متوسط تقييم الموظف",
                "label_en": "Average employee rating",
                "value": summary["avg_employee_score"],
            },
            _total("عدد الشكاوى", "Complaints", summary["complaints"]),
        ]

    @staticmethod
    def _revenue(scope):
        rows = [
            {
                "receipt_number": p.receipt_number,
                "reference_number": p.request.reference_number,
                "service_name": p.request.service.name,
                "service_name_en": p.request.service.name_en,
                "department_name": p.department.name,
                "department_name_en": p.department.name_en,
                "amount": p.amount,
                "status": p.status,
                "paid_at": p.paid_at,
                "refunded_at": p.refunded_at,
            }
            for p in selectors.payments_in_scope(scope)
        ]
        summary = selectors.revenue(scope)
        return rows, [
            _total("إجمالي المدفوع (ل.س)", "Total paid (SYP)", summary["gross"]),
            _total("المسترد (ل.س)", "Refunded (SYP)", summary["refunded"]),
            _total("الصافي (ل.س)", "Net (SYP)", summary["net"]),
        ]

    # ------------------------------------------------------------------ UC-65
    @staticmethod
    def export(*, actor, report_type, scope, file_format, ip=None):
        """Runs the report again on the server with the same filters, then writes the file.
        Returns (content, file name, content type)."""
        if file_format not in FORMATS:
            raise ValidationFailed(code="invalid_export_format", details={"format": ["Choose pdf or xlsx."]})
        report = ReportService.run(report_type, scope)
        if not report["rows"]:
            raise BusinessRuleViolation("There is nothing to export.", code="report_empty")
        content_type, writer = FORMATS[file_format]
        document = ReportService.document(report, scope)
        try:
            content = writer.write(document)
        except ReportFileError as error:
            AuditService.log(
                action=ActivityLog.ACTION_REPORT_EXPORT_FAILED,
                entity_type="report",
                actor=actor,
                department_id=scope.department_id,
                new_value={"type": report_type, "format": file_format, "reason": str(error)},
                ip=ip,
            )
            raise ExternalServiceError("The file could not be generated.", code="report_export_failed") from error
        AuditService.log(
            action=ActivityLog.ACTION_REPORT_EXPORTED,
            entity_type="report",
            actor=actor,
            department_id=scope.department_id,
            new_value={
                "type": report_type,
                "format": file_format,
                "filters": scope.filters(),
                "rows": len(report["rows"]),
            },
            ip=ip,
        )
        file_name = f"report-{report_type.lower()}-{scope.period.date_from}-{scope.period.date_to}.{file_format}"
        return content, file_name, content_type

    @staticmethod
    def document(report, scope) -> dict:
        """The report as text cells: what the PDF and Excel writers receive."""
        return {
            "title": report["title"],
            "center_name": current_center_settings().name,
            "filters": ReportService.describe_filters(scope),
            "generated_at": _text(timezone.localtime(), "datetime"),
            "headers": [column["label"] for column in report["columns"]],
            "kinds": [column["kind"] for column in report["columns"]],
            "rows": [[_text(row.get(c["key"]), c["kind"]) for c in report["columns"]] for row in report["rows"]],
            "totals": [(total["label"], _text(total["value"], "number")) for total in report["totals"]],
        }

    @staticmethod
    def describe_filters(scope) -> list[tuple[str, str]]:
        names = selectors.filter_names(
            department_id=scope.department_id, service_id=scope.service_id, employee_id=scope.employee_id
        )
        rows = [("الفترة", f"{scope.period.date_from} – {scope.period.date_to}")]
        rows.append(("القسم", names["department"] or "كل الأقسام"))
        if names["service"]:
            rows.append(("الخدمة", names["service"]))
        if names["employee"]:
            rows.append(("الموظف", names["employee"]))
        return rows


def _text(value, kind) -> str:
    if value is None or value == "":
        return "—"
    if kind == "status":
        return STATUS_NAMES.get(value, value)
    if isinstance(value, datetime):
        return timezone.localtime(value).strftime("%Y-%m-%d %H:%M")
    if isinstance(value, date):
        return value.isoformat()
    return str(value)

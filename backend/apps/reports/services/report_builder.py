from datetime import date, datetime

from django.utils import timezone

from apps.accounts.models import User
from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.center_settings.selectors import current_center_settings
from apps.departments.models import Department
from apps.reports import selectors
from apps.reports.clients import ExcelWriter, PdfWriter, ReportFileError
from apps.services.models import Service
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

# The reports are read in the language of the interface; the file carries the same labels.
TITLES = {
    TYPE_REQUESTS: "تقرير الطلبات",
    TYPE_PROCESSING_TIME: "تقرير زمن المعالجة",
    TYPE_PRODUCTIVITY: "تقرير إنتاجية الموظفين",
    TYPE_SATISFACTION: "تقرير الرضا والتقييمات",
    TYPE_REVENUE: "تقرير الإيرادات (مبالغ اختبارية)",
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


def _column(key, label, kind="text"):
    return {"key": key, "label": label, "kind": kind}


COLUMNS = {
    TYPE_REQUESTS: [
        _column("reference_number", "الرقم المرجعي"),
        _column("service_name", "الخدمة"),
        _column("department_name", "القسم"),
        _column("status", "الحالة", "status"),
        _column("employee_name", "الموظف"),
        _column("submitted_at", "تاريخ التقديم", "datetime"),
        _column("closed_at", "تاريخ الإغلاق", "datetime"),
    ],
    TYPE_PROCESSING_TIME: [
        _column("reference_number", "الرقم المرجعي"),
        _column("service_name", "الخدمة"),
        _column("employee_name", "الموظف"),
        _column("started_at", "بدء المعالجة", "datetime"),
        _column("closed_at", "الإنجاز", "datetime"),
        _column("hours", "المدة (ساعة)", "number"),
    ],
    TYPE_PRODUCTIVITY: [
        _column("employee_name", "الموظف"),
        _column("department_name", "القسم"),
        _column("completed", "منجزة", "number"),
        _column("rejected", "مرفوضة", "number"),
        _column("processed", "المجموع", "number"),
        _column("open_now", "مفتوحة لديه الآن", "number"),
        _column("avg_hours", "متوسط المدة (ساعة)", "number"),
    ],
    TYPE_SATISFACTION: [
        _column("reference_number", "الرقم المرجعي"),
        _column("service_name", "الخدمة"),
        _column("employee_name", "الموظف"),
        _column("service_score", "تقييم الخدمة", "number"),
        _column("employee_score", "تقييم الموظف", "number"),
        _column("comment", "التعليق"),
        _column("created_at", "التاريخ", "datetime"),
    ],
    TYPE_REVENUE: [
        _column("receipt_number", "رقم الإيصال"),
        _column("reference_number", "الرقم المرجعي"),
        _column("service_name", "الخدمة"),
        _column("department_name", "القسم"),
        _column("amount", "المبلغ (ل.س)", "number"),
        _column("status", "الحالة", "status"),
        _column("paid_at", "تاريخ الدفع", "datetime"),
        _column("refunded_at", "تاريخ الاسترداد", "datetime"),
    ],
}


class ReportBuilder:
    """UC-64 Filter Reports and UC-65 Export Report (FR-RPT-01, FR-RPT-02)."""

    @staticmethod
    def run(report_type, scope) -> dict:
        if report_type not in REPORT_TYPES:
            raise ValidationFailed(code="invalid_report_type", details={"type": ["Unknown report type."]})
        rows, totals = getattr(ReportBuilder, f"_{report_type.lower()}")(scope)
        return {
            "type": report_type,
            "title": TITLES[report_type],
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
                "department_name": r.department.name,
                "status": r.status,
                "employee_name": r.assigned_to.full_name if r.assigned_to_id else None,
                "submitted_at": r.submitted_at,
                "closed_at": r.closed_at,
            }
            for r in selectors.requests_submitted_in(scope)
        ]
        counts = selectors.request_counts(scope)
        totals = [{"label": "عدد الطلبات", "value": counts["total"]}] + [
            {"label": STATUS_NAMES[s["status"]], "value": s["count"]} for s in counts["by_status"] if s["count"]
        ]
        return rows, totals

    @staticmethod
    def _processing_time(scope):
        rows = selectors.completed_with_times(scope)
        summary = selectors.processing_time(scope, rows)
        return rows, [
            {"label": "الطلبات المنجزة", "value": len(rows)},
            {"label": "متوسط المدة (ساعة)", "value": summary["avg_hours"]},
        ]

    @staticmethod
    def _productivity(scope):
        rows = selectors.productivity(scope)
        return rows, [
            {"label": "منجزة", "value": sum(r["completed"] for r in rows)},
            {"label": "مرفوضة", "value": sum(r["rejected"] for r in rows)},
            {"label": "المجموع", "value": sum(r["processed"] for r in rows)},
        ]

    @staticmethod
    def _satisfaction(scope):
        rows = [
            {
                "reference_number": r.request.reference_number,
                "service_name": r.service.name,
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
            {"label": "عدد التقييمات", "value": summary["ratings"]},
            {"label": "متوسط تقييم الخدمة", "value": summary["avg_service_score"]},
            {"label": "متوسط تقييم الموظف", "value": summary["avg_employee_score"]},
            {"label": "عدد الشكاوى", "value": summary["complaints"]},
        ]

    @staticmethod
    def _revenue(scope):
        rows = [
            {
                "receipt_number": p.receipt_number,
                "reference_number": p.request.reference_number,
                "service_name": p.request.service.name,
                "department_name": p.department.name,
                "amount": p.amount,
                "status": p.status,
                "paid_at": p.paid_at,
                "refunded_at": p.refunded_at,
            }
            for p in selectors.payments_in_scope(scope)
        ]
        summary = selectors.revenue(scope)
        return rows, [
            {"label": "إجمالي المدفوع (ل.س)", "value": summary["gross"]},
            {"label": "المسترد (ل.س)", "value": summary["refunded"]},
            {"label": "الصافي (ل.س)", "value": summary["net"]},
        ]

    # ------------------------------------------------------------------ UC-65
    @staticmethod
    def export(*, actor, report_type, scope, file_format, ip=None):
        """Runs the report again on the server with the same filters, then writes the file.
        Returns (content, file name, content type)."""
        if file_format not in FORMATS:
            raise ValidationFailed(code="invalid_export_format", details={"format": ["Choose pdf or xlsx."]})
        report = ReportBuilder.run(report_type, scope)
        if not report["rows"]:
            raise BusinessRuleViolation("There is nothing to export.", code="report_empty")
        content_type, writer = FORMATS[file_format]
        document = ReportBuilder.document(report, scope)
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
            "filters": ReportBuilder.describe_filters(scope),
            "generated_at": _text(timezone.localtime(), "datetime"),
            "headers": [column["label"] for column in report["columns"]],
            "kinds": [column["kind"] for column in report["columns"]],
            "rows": [[_text(row.get(c["key"]), c["kind"]) for c in report["columns"]] for row in report["rows"]],
            "totals": [(total["label"], _text(total["value"], "number")) for total in report["totals"]],
        }

    @staticmethod
    def describe_filters(scope) -> list[tuple[str, str]]:
        names = [("الفترة", f"{scope.period.date_from} – {scope.period.date_to}")]
        if scope.department_id:
            names.append(("القسم", Department.objects.get(id=scope.department_id).name))
        else:
            names.append(("القسم", "كل الأقسام"))
        if scope.service_id:
            names.append(("الخدمة", Service.objects.get(id=scope.service_id).name))
        if scope.employee_id:
            names.append(("الموظف", User.objects.get(id=scope.employee_id).full_name))
        return names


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

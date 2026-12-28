from datetime import timedelta

from django.db.models import Min, Q, QuerySet

from apps.accounts.models import User
from apps.archive.models import ArchivedRequest, MonthlyArchive
from apps.audit.models import ActivityLog
from apps.center_settings.models import CalendarEntry
from apps.departments.models import Department, DepartmentClosure, DepartmentNotice
from apps.feedback.models import Complaint, Rating
from apps.notifications.models import Notification
from apps.payments.models import Payment
from apps.requests.models import Request, RequestStatusChange
from apps.services.models import Service
from shared.constants import ROLE_CITIZEN
from shared.filters import ChoiceColumn, ColumnFilterSet, DateColumn, NumberColumn

MONTHLY_ARCHIVE_COLUMNS = ColumnFilterSet(
    {
        "period": DateColumn("period", is_datetime=False),
        "status": ChoiceColumn("status", MonthlyArchive.STATUS_CHOICES),
        "trigger": ChoiceColumn("trigger", MonthlyArchive.TRIGGER_CHOICES),
        "total_records": NumberColumn("total_records"),
        "package_size": NumberColumn("package_size"),
        "started_at": DateColumn("started_at"),
        "finished_at": DateColumn("finished_at"),
    },
    default_ordering=["-period"],
)


def monthly_archives() -> QuerySet[MonthlyArchive]:
    return MonthlyArchive.objects.select_related("started_by")


def get_monthly_archive(archive_id: int):
    return monthly_archives().filter(id=archive_id).first()


def completed_archive(period):
    return MonthlyArchive.objects.filter(period=period, status=MonthlyArchive.STATUS_COMPLETED).first()


def previous_completed_archive(period):
    return (
        MonthlyArchive.objects.filter(period__lt=period, status=MonthlyArchive.STATUS_COMPLETED)
        .order_by("-period")
        .first()
    )


def last_archive():
    return MonthlyArchive.objects.order_by("-period").first()


def first_activity_date():
    """The first day the system holds data for: where the chain of monthly packages starts."""
    candidates = [
        Request.objects.aggregate(first=Min("created_at"))["first"],
        ActivityLog.objects.aggregate(first=Min("created_at"))["first"],
    ]
    candidates = [moment for moment in candidates if moment]
    return min(candidates) if candidates else None


def recent_user_actions(since) -> int:
    """Operations by people (not by the system itself) since `since`: is the system at rest?"""
    return ActivityLog.objects.filter(created_at__gte=since, user__isnull=False).count()


def closed_requests_missing_from_archive() -> QuerySet[Request]:
    """A safety net: completed or rejected requests without their frozen record (FR-ARC-01)."""
    return (
        Request.objects.filter(
            status__in=[Request.STATUS_COMPLETED, Request.STATUS_REJECTED], archive_entry__isnull=True
        )
        .select_related("citizen", "service", "service_version", "assigned_to")
        .prefetch_related("attachments", "document_requests", "payments")
    )


# ---------------------------------------------------------------------- the datasets of a month
def _in_month(field, start, end) -> Q:
    return Q(**{f"{field}__gte": start, f"{field}__lt": end})


def month_datasets(start, end) -> dict:
    """{file name: queryset of plain rows} for the month [start, end). Activity is what happened in the
    month; the reference data is its state when the package is built. No password, no secret, no file
    content: the package documents the work, the files stay behind their permission checks."""
    requests = Request.objects.exclude(status=Request.STATUS_DRAFT).filter(
        _in_month("submitted_at", start, end) | _in_month("closed_at", start, end)
    )
    return {
        "requests": requests.values(
            "id",
            "reference_number",
            "citizen_id",
            "service_id",
            "service_version__number",
            "department_id",
            "status",
            "assigned_to_id",
            "form_data",
            "rejection_reason",
            "appointment_at",
            "submitted_at",
            "closed_at",
            "due_at",
            "delay_level",
        ).order_by("id"),
        "request_status_changes": RequestStatusChange.objects.filter(_in_month("created_at", start, end))
        .values("id", "request_id", "from_status", "to_status", "changed_by_id", "note", "created_at")
        .order_by("id"),
        "archived_requests": ArchivedRequest.objects.filter(_in_month("archived_at", start, end))
        .values(
            "id",
            "request_id",
            "department_id",
            "reference_number",
            "service_name",
            "final_status",
            "record",
            "submitted_at",
            "closed_at",
            "archived_at",
        )
        .order_by("id"),
        "payments": Payment.objects.filter(_in_month("created_at", start, end) | _in_month("paid_at", start, end))
        .values(
            "id",
            "request_id",
            "department_id",
            "citizen_id",
            "amount",
            "currency",
            "gateway",
            "status",
            "receipt_number",
            "created_at",
            "paid_at",
            "refunded_at",
        )
        .order_by("id"),
        "notifications": Notification.objects.filter(_in_month("created_at", start, end))
        .values("id", "user_id", "request_id", "event", "title", "email_status", "read_at", "created_at")
        .order_by("id"),
        "ratings": Rating.objects.filter(_in_month("created_at", start, end)).values().order_by("id"),
        "complaints": Complaint.objects.filter(_in_month("created_at", start, end)).values().order_by("id"),
        "activity_logs": ActivityLog.objects.filter(_in_month("created_at", start, end)).values().order_by("id"),
        # Reference data, as it stands when the package is built.
        "departments": Department.objects.values().order_by("id"),
        "department_closures": DepartmentClosure.objects.values().order_by("id"),
        "department_notices": DepartmentNotice.objects.values().order_by("id"),
        "services": Service.objects.values(
            "id", "department_id", "name", "status", "current_version", "completion_days", "fee", "stamp_value"
        ).order_by("id"),
        "staff_accounts": User.objects.exclude(role=ROLE_CITIZEN)
        .values("id", "full_name", "role", "status", "department_id", "job_title", "created_at")
        .order_by("id"),
        "calendar_entries": CalendarEntry.objects.filter(
            Q(repeats_yearly=True) | Q(start_date__lte=end.date(), end_date__gte=(start - timedelta(days=1)).date())
        )
        .values("id", "name", "entry_type", "start_date", "end_date", "repeats_yearly")
        .order_by("id"),
    }

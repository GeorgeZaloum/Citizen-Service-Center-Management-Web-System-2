from django.db.models import Count, Prefetch, Q, QuerySet

from apps.accounts.models import User
from apps.requests.models import DocumentRequest, InternalNote, Request, RequestStatusChange
from apps.requests.models.request import DELAY_LEVEL_CHOICES
from shared.constants import ACCOUNT_ACTIVE, ROLE_DEPT_MANAGER, ROLE_EMPLOYEE, ROLE_SYSTEM_ADMIN
from shared.filters import ChoiceColumn, ColumnFilterSet, DateColumn, IdColumn, SortOnlyColumn, TextColumn

# Staff tables of requests: every column filters except the expected date, which only sorts (the user's decision).
REQUEST_COLUMNS = ColumnFilterSet(
    {
        "reference_number": TextColumn("reference_number"),
        "service": TextColumn("service__name"),
        "citizen": TextColumn("citizen__full_name", "citizen__national_id"),
        "department": IdColumn("department_id"),
        "status": ChoiceColumn("status", Request.STATUS_CHOICES),
        "assigned_to": IdColumn("assigned_to_id"),
        "delay_level": ChoiceColumn("delay_level", [str(value) for value, _ in DELAY_LEVEL_CHOICES]),
        "submitted_at": DateColumn("submitted_at"),
        "closed_at": DateColumn("closed_at"),
        "due_at": SortOnlyColumn("due_at"),
    }
)

CITIZEN_REQUEST_COLUMNS = ColumnFilterSet(
    {
        "reference_number": TextColumn("reference_number"),
        "service": TextColumn("service__name"),
        "department": IdColumn("department_id"),
        "status": ChoiceColumn("status", Request.STATUS_CHOICES),
        "created_at": DateColumn("created_at"),
        "submitted_at": DateColumn("submitted_at"),
        "closed_at": DateColumn("closed_at"),
        "due_at": SortOnlyColumn("due_at"),
    }
)


def submitted_requests() -> QuerySet[Request]:
    """Every request except drafts, which stay private to their citizen (FR-REQ-06)."""
    return Request.objects.exclude(status=Request.STATUS_DRAFT)


def requests_visible_to(actor) -> QuerySet[Request]:
    """The requests a staff member may open (FR-USR-08: department isolation on the server).

    Employee and Department Manager: their own department only. System Administrator:
    every department, for viewing (FR-PRC-11). Citizens use citizen_requests().
    """
    queryset = (
        submitted_requests()
        .select_related("service", "service_version", "department", "citizen", "assigned_to")
        .prefetch_related("payments")
    )
    if actor.role == ROLE_SYSTEM_ADMIN:
        return queryset
    if actor.role in (ROLE_EMPLOYEE, ROLE_DEPT_MANAGER) and actor.department_id:
        return queryset.filter(department_id=actor.department_id)
    return queryset.none()


def get_visible_request(actor, request_id: int):
    return (
        requests_visible_to(actor)
        .prefetch_related(
            "attachments",
            "document_requests",
            "payments",
            Prefetch("status_changes", queryset=RequestStatusChange.objects.select_related("changed_by")),
            Prefetch("internal_notes", queryset=InternalNote.objects.select_related("author")),
            "citizen__identity_documents",
        )
        .filter(id=request_id)
        .first()
    )


def filter_requests(
    queryset,
    *,
    status=None,
    search=None,
    assigned_to_me=None,
    assigned_to=None,
    unassigned=None,
    department=None,
    actor=None,
) -> QuerySet[Request]:
    """Ordered by age, oldest first (FR-PRC-01), always inside the scope of `queryset`."""
    if status:
        queryset = queryset.filter(status=status)
    if search:
        queryset = queryset.filter(
            Q(reference_number__icontains=search)
            | Q(citizen__full_name__icontains=search)
            | Q(service__name__icontains=search)
            | Q(service__name_en__icontains=search)
        )
    if assigned_to_me and actor is not None:
        queryset = queryset.filter(assigned_to=actor)
    if assigned_to:
        queryset = queryset.filter(assigned_to_id=assigned_to)
    if unassigned:
        queryset = queryset.filter(assigned_to__isnull=True)
    if department:
        queryset = queryset.filter(department_id=department)
    return queryset.order_by("submitted_at", "id")


# ---------------------------------------------------------------------- assignment and overdue
def assignable_employees(request) -> QuerySet[User]:
    """UC-47: the department's active employees other than the current one, with the open requests each holds."""
    return (
        User.objects.filter(department_id=request.department_id, role=ROLE_EMPLOYEE, status=ACCOUNT_ACTIVE)
        .exclude(id=request.assigned_to_id)
        .annotate(
            open_requests=Count("assigned_requests", filter=Q(assigned_requests__status__in=Request.OPEN_STATUSES))
        )
        .order_by("full_name", "id")
    )


def open_requests_of(employee, department_id: int) -> QuerySet[Request]:
    return Request.objects.filter(assigned_to=employee, department_id=department_id, status__in=Request.OPEN_STATUSES)


def delay_candidates(until) -> QuerySet[Request]:
    """Open requests whose clock runs (not waiting for the citizen) and whose due date comes before `until`:
    the requests the delay ladder may have to alert about."""
    return (
        Request.objects.filter(
            status__in=Request.OPEN_STATUSES, sla_paused_at__isnull=True, due_at__isnull=False, due_at__lte=until
        )
        .select_related("service", "assigned_to", "department")
        .order_by("due_at", "id")
    )


def get_open_request_for_deadline(request_id: int):
    return open_requests_for_deadlines().filter(id=request_id).first()


def open_requests_for_deadlines(*, department_id=None) -> QuerySet[Request]:
    """Open requests with what their due date is computed from (version, payments, status history)."""
    queryset = (
        submitted_requests()
        .filter(status__in=Request.OPEN_STATUSES)
        .select_related("service_version")
        .prefetch_related("payments", "status_changes")
    )
    if department_id:
        queryset = queryset.filter(department_id=department_id)
    return queryset.order_by("id")


# ---------------------------------------------------------------------- citizen
def citizen_requests(citizen, *, status=None) -> QuerySet[Request]:
    """FR-REQ-07: the citizen's own requests and drafts, newest first."""
    queryset = (
        Request.objects.filter(citizen=citizen)
        .select_related("service", "service_version", "department")
        .prefetch_related("payments")
    )
    if status:
        queryset = queryset.filter(status=status)
    return queryset.order_by("-created_at", "-id")


def get_citizen_request(citizen, request_id: int):
    return (
        citizen_requests(citizen)
        .prefetch_related(
            "attachments", Prefetch("document_requests", queryset=DocumentRequest.objects.prefetch_related("files"))
        )
        .filter(id=request_id)
        .first()
    )


def find_by_reference(reference_number: str):
    return submitted_requests().filter(reference_number=reference_number).first()


def request_timeline(request) -> list[dict]:
    """FR-TRK-02: the stages of the request for its citizen, without staff names or internal notes.

    The note of a step is what the citizen is meant to read: the reason of a rejection, of a
    request for documents or of their own cancellation.
    """
    asked = list(request.document_requests.order_by("created_at", "id"))
    stages = []
    for change in request.status_changes.order_by("created_at", "id"):
        items = []
        if change.to_status == Request.STATUS_AWAITING_DOCUMENTS and asked:
            items = asked.pop(0).items
        stages.append({"status": change.to_status, "at": change.created_at, "note": change.note, "items": items})
    return stages


# ---------------------------------------------------------------------- shared reads
def form_answers(request) -> list[dict]:
    """The answers in the order and with the labels of the version the request belongs to."""
    return [
        {
            "field_id": field["id"],
            "label": field["label"],
            "label_en": field.get("label_en", ""),
            "field_type": field["field_type"],
            "is_required": field["is_required"],
            "help_text": field.get("help_text", ""),
            "options": field.get("options", []),
            "help_text_en": field.get("help_text_en", ""),
            "options_en": field.get("options_en", []),
            "value": request.form_data.get(str(field["id"])),
        }
        for field in request.service_version.definition.get("fields", [])
    ]


def count_department_requests(department_id: int) -> int:
    return submitted_requests().filter(department_id=department_id).count()


def count_open_department_requests(department_id: int) -> int:
    return Request.objects.filter(department_id=department_id, status__in=Request.OPEN_STATUSES).count()

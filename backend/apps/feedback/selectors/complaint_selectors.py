from django.db.models import Count, Q, QuerySet

from apps.accounts.models import User
from apps.feedback.models import Complaint
from shared.constants import ACCOUNT_ACTIVE, ROLE_DEPT_MANAGER, ROLE_EMPLOYEE, ROLE_SYSTEM_ADMIN
from shared.filters import ChoiceColumn, ColumnFilterSet, DateColumn, TextColumn

COMPLAINT_COLUMNS = ColumnFilterSet(
    {
        "number": TextColumn("number"),
        "reference_number": TextColumn("request__reference_number"),
        "citizen": TextColumn("citizen__full_name"),
        "subject_user": TextColumn("subject_user__full_name"),
        "subject_type": ChoiceColumn("subject_type", Complaint.SUBJECT_CHOICES),
        "routed_to": ChoiceColumn("routed_to", Complaint.LEVEL_CHOICES),
        "status": ChoiceColumn("status", Complaint.STATUS_CHOICES),
        "text": TextColumn("text"),
        "handled_by": TextColumn("handled_by__full_name"),
        "created_at": DateColumn("created_at"),
        "closed_at": DateColumn("closed_at"),
    }
)

MY_COMPLAINT_COLUMNS = ColumnFilterSet(
    {
        "number": TextColumn("number"),
        "reference_number": TextColumn("request__reference_number"),
        "subject_type": ChoiceColumn("subject_type", Complaint.SUBJECT_CHOICES),
        "status": ChoiceColumn("status", Complaint.STATUS_CHOICES),
        "created_at": DateColumn("created_at"),
        "closed_at": DateColumn("closed_at"),
    }
)


def _with_relations(queryset):
    return queryset.select_related("request", "request__service", "citizen", "department", "subject_user", "handled_by")


# ---------------------------------------------------------------------- who is involved
def request_handler(request) -> User | None:
    """The employee who handled the request: the one holding it now, otherwise the last
    employee who moved it (a request released after a transfer keeps its history)."""
    if request.assigned_to_id:
        return request.assigned_to
    change = (
        request.status_changes.filter(changed_by__role=ROLE_EMPLOYEE)
        .select_related("changed_by")
        .order_by("-created_at", "-id")
        .first()
    )
    return change.changed_by if change else None


def complaint_timeline(request):
    """The steps of the request a complaint is about, each with who made it (UC-58 step 2)."""
    return request.status_changes.select_related("changed_by").order_by("created_at", "id")


def get_citizen_complaint(citizen, complaint_id: int):
    return citizen_complaints(citizen).filter(id=complaint_id).first()


def get_visible_complaint(actor, complaint_id: int):
    return complaints_visible_to(actor).filter(id=complaint_id).first()


def department_managers(department_id: int) -> QuerySet[User]:
    return User.objects.filter(department_id=department_id, role=ROLE_DEPT_MANAGER, status=ACCOUNT_ACTIVE).order_by(
        "id"
    )


def system_admins() -> QuerySet[User]:
    return User.objects.filter(role=ROLE_SYSTEM_ADMIN, status=ACCOUNT_ACTIVE).order_by("id")


def complaint_subjects(request) -> dict:
    """UC-56 step 2: the subjects the citizen may choose for this request, by role (FR-CMP-02).

    Each entry gives the person complained about and the level the complaint goes to.
    """
    has_manager = department_managers(request.department_id).exists()
    subjects = {}
    handler = request_handler(request)
    if handler is not None:
        subjects[Complaint.SUBJECT_EMPLOYEE] = {
            "subject_user": handler,
            "routed_to": Complaint.LEVEL_DEPT_MANAGER if has_manager else Complaint.LEVEL_SYSTEM_ADMIN,
        }
    if has_manager:
        subjects[Complaint.SUBJECT_DEPT_MANAGER] = {"subject_user": None, "routed_to": Complaint.LEVEL_SYSTEM_ADMIN}
    return subjects


def active_complaint(request_id: int, subject_type: str) -> Complaint | None:
    return Complaint.objects.filter(
        request_id=request_id, subject_type=subject_type, status__in=Complaint.ACTIVE_STATUSES
    ).first()


# ---------------------------------------------------------------------- scope (FR-CMP-03, FR-USR-08)
def citizen_complaints(citizen) -> QuerySet[Complaint]:
    """UC-57: the citizen's own complaints, newest first."""
    return _with_relations(Complaint.objects.filter(citizen=citizen)).order_by("-created_at", "-id")


def complaints_visible_to(actor) -> QuerySet[Complaint]:
    """The complaints a manager may list and open.

    Department Manager: the complaints routed to the managers of the manager's own department,
    never one against the manager (a complaint against "the department's manager" is routed to
    the System Administrator, so no manager of the department sees it). System Administrator:
    every complaint, for oversight (FR-CMP-06). Employees and citizens: none here.
    """
    queryset = _with_relations(Complaint.objects.all())
    if actor.role == ROLE_SYSTEM_ADMIN:
        return queryset
    if actor.role == ROLE_DEPT_MANAGER and actor.department_id:
        return queryset.filter(department_id=actor.department_id, routed_to=Complaint.LEVEL_DEPT_MANAGER).exclude(
            subject_user=actor
        )
    return queryset.none()


def can_handle(actor, complaint) -> bool:
    """UC-58: only the level the complaint is routed to records the action; never its subject."""
    if complaint.subject_user_id == actor.id:
        return False
    if actor.role == ROLE_SYSTEM_ADMIN:
        return complaint.routed_to == Complaint.LEVEL_SYSTEM_ADMIN
    return (
        actor.role == ROLE_DEPT_MANAGER
        and complaint.routed_to == Complaint.LEVEL_DEPT_MANAGER
        and complaint.department_id == actor.department_id
    )


def filter_complaints(
    queryset, *, status=None, subject_type=None, department=None, routed_to=None, search=None
) -> QuerySet[Complaint]:
    if status:
        queryset = queryset.filter(status=status)
    if subject_type:
        queryset = queryset.filter(subject_type=subject_type)
    if department:
        queryset = queryset.filter(department_id=department)
    if routed_to:
        queryset = queryset.filter(routed_to=routed_to)
    if search:
        queryset = queryset.filter(
            Q(number__icontains=search)
            | Q(request__reference_number__icontains=search)
            | Q(citizen__full_name__icontains=search)
        )
    return queryset.order_by("-created_at", "-id")


def open_complaints_by_department() -> list[dict]:
    """UC-59 step 2: the number of complaints still being handled in each department."""
    rows = (
        Complaint.objects.filter(status__in=Complaint.ACTIVE_STATUSES)
        .order_by()
        .values("department_id", "department__name", "department__name_en")
        .annotate(open=Count("id"))
        .order_by("department__name")
    )
    return [
        {
            "department_id": r["department_id"],
            "department_name": r["department__name"],
            "department_name_en": r["department__name_en"],
            "open": r["open"],
        }
        for r in rows
    ]

from apps.audit.selectors import filter_logs, logs_visible_to, staff_of_department
from apps.audit.services.audit_service import AuditService
from shared.constants import ROLE_SYSTEM_ADMIN
from shared.exceptions import PermissionDeniedDomain
from shared.utils import parse_period


class ActivityLogQueryService:
    """UC-66 and UC-67: the log pages within the reader's scope. Reading never changes an entry."""

    @staticmethod
    def search(*, actor, user=None, department=None, action=None, date_from=None, date_to=None, ip=None):
        period = parse_period(date_from, date_to, required=False)
        if actor.role != ROLE_SYSTEM_ADMIN:
            outside = (department and department != actor.department_id) or (
                user and not staff_of_department(actor.department_id).filter(id=user).exists()
            )
            if outside:
                # UC-66 4b: an employee or department outside the manager's own.
                AuditService.log_unauthorized(
                    actor=actor,
                    entity_type="activity_log",
                    entity_id=None,
                    reason=f"activity log filter outside the department (user={user}, department={department})",
                    ip=ip,
                )
                raise PermissionDeniedDomain("The filter is outside your department.", code="outside_scope")
            department = None
        return filter_logs(logs_visible_to(actor), user=user, department=department, action=action, period=period)

from dataclasses import dataclass

from django.conf import settings

from apps.accounts.models import User
from apps.audit.selectors import staff_of_department
from apps.audit.services import AuditService
from apps.departments.models import Department
from apps.services.models import Service
from shared.constants import ROLE_SYSTEM_ADMIN, STAFF_ROLES
from shared.exceptions import PermissionDeniedDomain, ValidationFailed
from shared.utils import Period, parse_period


@dataclass(frozen=True)
class ReportScope:
    """What an indicator or a report may read: the manager's department, or the whole center
    (or one department) for the System Administrator (FR-USR-08), within a period."""

    actor: User
    period: Period
    department_id: int | None = None
    service_id: int | None = None
    employee_id: int | None = None

    @property
    def is_admin(self) -> bool:
        return self.actor.role == ROLE_SYSTEM_ADMIN

    def filters(self) -> dict:
        return {
            **self.period.as_dict(),
            "department": self.department_id,
            "service": self.service_id,
            "employee": self.employee_id,
        }


class ReportScopeService:
    """Validates the period and the filters within the user's scope (UC-60 4a, 4b; UC-64 4a, 4c).

    A filter outside a Department Manager's department is refused and recorded, never answered
    with another department's data.
    """

    @staticmethod
    def resolve(*, actor, date_from=None, date_to=None, department=None, service=None, employee=None, ip=None):
        period = parse_period(date_from, date_to, default_days=settings.KPI_DEFAULT_PERIOD_DAYS)
        if actor.role == ROLE_SYSTEM_ADMIN:
            ReportScopeService._check_exists(department, service, employee)
            return ReportScope(actor, period, department, service, employee)
        own = actor.department_id
        outside = (
            (department and department != own)
            or (service and not Service.objects.filter(id=service, department_id=own).exists())
            or (employee and not staff_of_department(own).filter(id=employee).exists())
        )
        if outside:
            AuditService.log_unauthorized(
                actor=actor,
                entity_type="report",
                entity_id=None,
                reason=f"report filter outside the department (department={department}, service={service}, "
                f"employee={employee})",
                ip=ip,
            )
            raise PermissionDeniedDomain("The filter is outside your department.", code="outside_scope")
        return ReportScope(actor, period, own, service, employee)

    @staticmethod
    def _check_exists(department, service, employee):
        errors = {}
        if department and not Department.objects.filter(id=department).exists():
            errors["department"] = ["Unknown department."]
        if service and not Service.objects.filter(id=service).exists():
            errors["service"] = ["Unknown service."]
        if employee and not User.objects.filter(id=employee, role__in=STAFF_ROLES).exists():
            errors["employee"] = ["Unknown employee."]
        if errors:
            raise ValidationFailed(code="invalid_report_filter", details=errors)

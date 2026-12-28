from django.db import transaction

from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.departments.models import Department
from apps.departments.models.department import MAX_FEATURED_DEPARTMENTS
from apps.departments.repositories import DepartmentRepository
from apps.departments.selectors import departments_by_ids, featured_departments
from shared.exceptions import BusinessRuleViolation, ValidationFailed

REASON_LEFT_ACTIVE = "DEPARTMENT_LEFT_ACTIVE"


class FeaturedDepartmentService:
    """The departments shown on the landing page (at most three), chosen and ordered by the System Administrator.

    Only an active department may be featured. A department that leaves ACTIVE (suspended, scheduled for
    closure, archived, deleted) leaves the list at once, and the ones after it move up.
    """

    @staticmethod
    def current_ids() -> list[int]:
        return [department.id for department in featured_departments()]

    @staticmethod
    def set_featured(*, actor, department_ids, ip=None):
        """Replace the whole list; its order is the display order. An empty list features none."""
        department_ids = list(department_ids)
        if len(department_ids) > MAX_FEATURED_DEPARTMENTS:
            raise ValidationFailed(
                f"Choose at most {MAX_FEATURED_DEPARTMENTS} departments.",
                code="too_many_featured_departments",
                details={"department_ids": [f"Choose at most {MAX_FEATURED_DEPARTMENTS} departments."]},
            )
        if len(set(department_ids)) != len(department_ids):
            raise ValidationFailed(
                "A department is chosen twice.",
                code="duplicate_departments",
                details={"department_ids": ["A department is chosen twice."]},
            )
        found = departments_by_ids(department_ids)
        missing = [department_id for department_id in department_ids if department_id not in found]
        if missing:
            raise ValidationFailed(
                "Some departments do not exist.",
                code="department_not_found",
                details={
                    "department_ids": [f"Department {department_id} does not exist." for department_id in missing]
                },
            )
        inactive = [
            found[department_id]
            for department_id in department_ids
            if found[department_id].status != Department.STATUS_ACTIVE
        ]
        if inactive:
            raise BusinessRuleViolation(
                "Only active departments can be featured.",
                code="department_not_active",
                details={"departments": [{"id": d.id, "name": d.name, "status": d.status} for d in inactive]},
            )
        old_ids = FeaturedDepartmentService.current_ids()
        if old_ids != department_ids:
            with transaction.atomic():
                DepartmentRepository.set_featured(department_ids)
                FeaturedDepartmentService._log(actor, old_ids, department_ids, ip)
        return list(featured_departments())

    @staticmethod
    def unfeature(*, department, actor=None, ip=None):
        """Called whenever a department leaves ACTIVE: it leaves the landing page, the others move up."""
        if department.featured_order is None:
            return
        old_ids = FeaturedDepartmentService.current_ids()
        new_ids = [department_id for department_id in old_ids if department_id != department.id]
        DepartmentRepository.set_featured(new_ids)
        department.featured_order = None
        FeaturedDepartmentService._log(
            actor, old_ids, new_ids, ip, reason=REASON_LEFT_ACTIVE, department_id=department.id
        )

    @staticmethod
    def _log(actor, old_ids, new_ids, ip, reason=None, department_id=None):
        new_value = {"department_ids": new_ids}
        if reason:
            new_value["reason"] = reason
        AuditService.log(
            action=ActivityLog.ACTION_FEATURED_DEPARTMENTS_UPDATED,
            entity_type="department",
            entity_id=department_id,
            actor=actor,
            department_id=department_id,
            old_value={"department_ids": old_ids},
            new_value=new_value,
            ip=ip,
        )

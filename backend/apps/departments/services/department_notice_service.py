from django.db import transaction
from django.utils import timezone

from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.departments.models import Department, DepartmentNotice
from apps.departments.repositories import DepartmentNoticeRepository, DepartmentRepository
from apps.departments.selectors import notice_of
from shared.exceptions import ResourceNotFound, ValidationFailed

NOTICE_FIELDS = [
    "kind",
    "title",
    "message",
    "redirect_department_id",
    "catalog_mode",
    "expected_return_on",
    "show_until",
]


class DepartmentNoticeService:
    """The guidance a citizen reads about a department that is suspended, closing or closed
    (the professor's note 5): written by the System Administrator, shown in the public catalog."""

    @staticmethod
    def save(*, actor, department, attrs, ip=None):
        clean = DepartmentNoticeService._clean(department, attrs)
        before = notice_of(department.id)
        old_value = {field: getattr(before, field) for field in NOTICE_FIELDS} if before else None
        with transaction.atomic():
            notice = DepartmentNoticeRepository.update_or_create(department, updated_by=actor, **clean)
            AuditService.log(
                action=ActivityLog.ACTION_DEPARTMENT_NOTICE_SAVED,
                entity_type="department",
                entity_id=department.id,
                actor=actor,
                department_id=department.id,
                old_value=old_value,
                new_value={field: getattr(notice, field) for field in NOTICE_FIELDS},
                ip=ip,
            )
        return notice_of(department.id)

    @staticmethod
    @transaction.atomic
    def remove(*, actor, department, ip=None):
        notice = notice_of(department.id)
        if notice is None:
            raise ResourceNotFound("The department has no notice.")
        AuditService.log(
            action=ActivityLog.ACTION_DEPARTMENT_NOTICE_REMOVED,
            entity_type="department",
            entity_id=department.id,
            actor=actor,
            department_id=department.id,
            old_value={field: getattr(notice, field) for field in NOTICE_FIELDS},
            ip=ip,
        )
        DepartmentNoticeRepository.delete(notice)

    @staticmethod
    def _clean(department, attrs) -> dict:
        errors = {}
        title = attrs["title"].strip()
        message = attrs["message"].strip()
        if len(title) < 3:
            errors["title"] = ["At least 3 characters."]
        if not 20 <= len(message) <= 2000:
            errors["message"] = ["Between 20 and 2000 characters: tell the citizens clearly what to do."]
        redirect_id = attrs.get("redirect_department_id")
        if redirect_id is not None:
            target = DepartmentRepository.get_by_id(redirect_id)
            if target is None or target.status != Department.STATUS_ACTIVE or target.id == department.id:
                errors["redirect_department_id"] = ["Choose another active department."]
        elif attrs["kind"] in (DepartmentNotice.KIND_MERGED, DepartmentNotice.KIND_MOVED):
            errors["redirect_department_id"] = ["Choose the department that took over the procedures."]
        today = timezone.localdate()
        if attrs.get("expected_return_on") and attrs["expected_return_on"] < today:
            errors["expected_return_on"] = ["The date has passed."]
        if attrs.get("show_until") and attrs["show_until"] < today:
            errors["show_until"] = ["The date has passed."]
        if errors:
            raise ValidationFailed(details=errors)
        return {
            "kind": attrs["kind"],
            "title": title,
            "message": message,
            "redirect_department_id": redirect_id,
            "catalog_mode": attrs.get("catalog_mode") or DepartmentNotice.MODE_GUIDE,
            "expected_return_on": attrs.get("expected_return_on"),
            "show_until": attrs.get("show_until"),
        }

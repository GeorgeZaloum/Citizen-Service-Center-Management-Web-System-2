from django.db import transaction

from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.departments.models import Department
from apps.services.models import Service
from apps.services.repositories import ServiceRepository, ServiceStampRepository, StampTypeRepository
from apps.services.selectors import get_visible_service
from shared.constants import ROLE_DEPT_MANAGER, ROLE_SYSTEM_ADMIN
from shared.exceptions import BusinessRuleViolation, InvalidStateTransition, ResourceNotFound, ValidationFailed
from shared.utils import changed_values, snapshot

from .service_version_service import ServiceVersionService

SERVICE_FIELDS = ["name", "description", "completion_days", "fee", "stamp_value", "status"]
EDITABLE_FIELDS = ["name", "description", "completion_days", "fee", "stamp_value"]  # stamp_value follows the stamps


class ServiceService:
    """Services and their lifecycle (UC-20, UC-23 – UC-26).

    DRAFT -> ACTIVE <-> SUSPENDED. The Department Manager builds the services of their own
    department; the System Administrator supervises all of them and may only suspend or
    reactivate (a service suspended by the administrator stays suspended for the manager).
    """

    # ------------------------------------------------------------------ scope
    @staticmethod
    def get_visible_or_404(*, actor, service_id, ip=None):
        """A service outside the caller's scope looks like "not found" and the attempt is
        recorded (UC-21 4b, UC-22 4b, UC-24 4b)."""
        service = get_visible_service(actor, service_id)
        if service is not None:
            return service
        if ServiceRepository.get_by_id(service_id) is not None:
            AuditService.log_unauthorized(
                actor=actor, entity_type="service", entity_id=service_id, reason="service outside scope", ip=ip
            )
        raise ResourceNotFound("Service not found.")

    @staticmethod
    def get_manageable(*, actor, service_id, ip=None):
        """Only the Department Manager of the owning department builds a service."""
        if actor.role != ROLE_DEPT_MANAGER:
            raise ResourceNotFound("Service not found.")
        return ServiceService.get_visible_or_404(actor=actor, service_id=service_id, ip=ip)

    @staticmethod
    def allowed_actions(service, actor):
        if actor.role == ROLE_SYSTEM_ADMIN:
            if service.status == Service.STATUS_ACTIVE:
                return ["SUSPEND"]
            if service.status == Service.STATUS_SUSPENDED and service.suspended_by_admin:
                return ["ACTIVATE"]
            return []
        actions = ["EDIT", "ADD_FIELD", "ADD_ATTACHMENT", "PREVIEW"]
        if service.status == Service.STATUS_DRAFT:
            actions.append("PUBLISH")
        elif service.status == Service.STATUS_ACTIVE:
            actions.append("SUSPEND")
        elif not service.suspended_by_admin:
            actions.append("ACTIVATE")
        return actions

    # ------------------------------------------------------------------ UC-20
    @staticmethod
    @transaction.atomic
    def create_service(*, actor, name, description, completion_days, fee=0, stamps=(), is_free=False, ip=None):
        """A new service is a draft of the manager's department, not shown in the catalog.

        `stamps` is a list of {stamp_type_id, quantity}; their total becomes the stamp value
        (FR-SRV-04). "Free of charge" means no fee and no stamps.
        """
        if not actor.department_id:
            raise BusinessRuleViolation("You are not linked to a department.", code="manager_without_department")
        ServiceService._ensure_name_available(actor.department_id, name)
        items = [] if is_free else ServiceService._stamp_items(stamps)
        service = ServiceRepository.create(
            department_id=actor.department_id,
            name=name.strip(),
            description=description.strip(),
            completion_days=completion_days,
            fee=0 if is_free else fee,
            stamp_value=sum(stamp.price * quantity for stamp, quantity in items),
        )
        ServiceStampRepository.replace(service, items)
        ServiceService._log(
            ActivityLog.ACTION_SERVICE_CREATED, actor, service, new_value=snapshot(service, SERVICE_FIELDS), ip=ip
        )
        return service

    @staticmethod
    def _stamp_items(stamps):
        """Validates the chosen stamps: known kinds, each kind once, 1 – 99 of each."""
        ids = [item["stamp_type_id"] for item in stamps]
        if len(ids) != len(set(ids)):
            raise ValidationFailed(details={"stamps": ["Each stamp kind can be chosen once."]})
        known = StampTypeRepository.by_ids(ids)
        if missing := [stamp_id for stamp_id in ids if stamp_id not in known]:
            raise ValidationFailed(details={"stamps": [f"Unknown stamp kind: {missing[0]}."]})
        return [(known[item["stamp_type_id"]], item["quantity"]) for item in stamps]

    @staticmethod
    def _ensure_name_available(department_id, name, exclude_id=None):
        if ServiceRepository.find_by_name(department_id, name, exclude_id=exclude_id):
            raise BusinessRuleViolation(
                "A service with the same name already exists in the department.",
                code="service_name_taken",
                details={"name": ["A service with the same name already exists in the department."]},
            )

    # ------------------------------------------------------------------ UC-24
    @staticmethod
    @transaction.atomic
    def update_service(*, actor, service, attrs, ip=None):
        """A published service gets a new version; previous requests keep theirs."""
        if "name" in attrs:
            ServiceService._ensure_name_available(service.department_id, attrs["name"], exclude_id=service.id)
        before = {**snapshot(service, EDITABLE_FIELDS), "stamps": ServiceService._stamps_snapshot(service)}
        changes = {
            field: value.strip() if isinstance(value, str) else value
            for field, value in attrs.items()
            if field in EDITABLE_FIELDS
        }
        if attrs.get("is_free"):
            changes["fee"] = 0
            attrs = {**attrs, "stamps": []}
        if "stamps" in attrs:
            items = ServiceService._stamp_items(attrs["stamps"])
            changes["stamp_value"] = sum(stamp.price * quantity for stamp, quantity in items)
            changes["stamps"] = [{"code": stamp.code, "quantity": quantity} for stamp, quantity in items]
        old_value, new_value = changed_values(before, {**before, **changes})
        if new_value:
            if "stamps" in new_value:
                ServiceStampRepository.replace(service, items)
            ServiceRepository.save(service, **{key: value for key, value in new_value.items() if key != "stamps"})
            version = ServiceVersionService.after_change(service=service, actor=actor)
            ServiceService._log(
                ActivityLog.ACTION_SERVICE_UPDATED,
                actor,
                service,
                old_value=old_value,
                new_value={**new_value, "version": version.number if version else None},
                ip=ip,
            )
        return service

    @staticmethod
    def _stamps_snapshot(service):
        return [
            {"code": stamp.stamp_type.code, "quantity": stamp.quantity} for stamp in ServiceStampRepository.of(service)
        ]

    # ------------------------------------------------------------------ UC-23
    @staticmethod
    @transaction.atomic
    def publish(*, actor, service, ip=None):
        if service.status != Service.STATUS_DRAFT:
            raise InvalidStateTransition("Only a draft service can be published.", code="service_not_draft")
        if not service.fields.exists() and not service.required_attachments.exists():
            raise BusinessRuleViolation(
                "Define at least one form field or required attachment before publishing.", code="service_empty"
            )
        ServiceService._ensure_department_active(
            service, "Services cannot be published while the department is suspended."
        )
        ServiceRepository.save(service, status=Service.STATUS_ACTIVE)
        version = ServiceVersionService.save_new_version(service=service, actor=actor)
        ServiceService._log(
            ActivityLog.ACTION_SERVICE_PUBLISHED,
            actor,
            service,
            old_value={"status": Service.STATUS_DRAFT},
            new_value={"status": Service.STATUS_ACTIVE, "version": version.number},
            ip=ip,
        )
        return service

    # ------------------------------------------------------------------ UC-25, UC-26
    @staticmethod
    @transaction.atomic
    def change_status(*, actor, service, to_status, reason="", ip=None):
        """Suspend or reactivate. Existing requests keep being processed either way.

        UC-25 1a: the manager cannot reactivate a service suspended by the System
        Administrator. UC-26: the administrator gives a reason when suspending (4a).
        """
        from_status = service.status
        if from_status == Service.STATUS_DRAFT:
            raise InvalidStateTransition("Publish the service first.", code="service_not_published")
        if from_status == to_status:
            raise InvalidStateTransition(
                f"The service is already {to_status.lower()}.",
                details={"from_status": from_status, "to_status": to_status},
            )
        by_admin = actor.role == ROLE_SYSTEM_ADMIN
        if to_status == Service.STATUS_SUSPENDED:
            if by_admin and not reason.strip():
                raise ValidationFailed(details={"reason": ["The suspension reason is required."]})
            ServiceRepository.save(
                service, status=to_status, suspended_by_admin=by_admin, suspension_reason=reason.strip()
            )
            action = ActivityLog.ACTION_SERVICE_SUSPENDED
        else:
            if service.suspended_by_admin and not by_admin:
                raise BusinessRuleViolation(
                    "The service was suspended by the System Administrator, who alone can reactivate it.",
                    code="service_suspended_by_admin",
                    details={"suspension_reason": service.suspension_reason},
                )
            ServiceService._ensure_department_active(service, "The department is suspended.")
            ServiceRepository.save(service, status=to_status, suspended_by_admin=False, suspension_reason="")
            action = ActivityLog.ACTION_SERVICE_ACTIVATED
        ServiceService._log(
            action,
            actor,
            service,
            old_value={"status": from_status},
            new_value={"status": to_status, "by_admin": by_admin, "reason": reason.strip()},
            ip=ip,
        )
        return service

    # ------------------------------------------------------------------ helpers
    @staticmethod
    def _ensure_department_active(service, message):
        if service.department.status != Department.STATUS_ACTIVE:
            raise BusinessRuleViolation(message, code="department_not_active")

    @staticmethod
    def _log(action, actor, service, *, old_value=None, new_value=None, ip=None):
        AuditService.log(
            action=action,
            entity_type="service",
            entity_id=service.id,
            actor=actor,
            department_id=service.department_id,
            old_value=old_value,
            new_value=new_value,
            ip=ip,
        )

import contextlib

from django.db import transaction

from apps.accounts.repositories import IdentityDocumentRepository, UserRepository
from apps.accounts.selectors import get_visible_user
from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from shared.constants import ROLE_CITIZEN, STAFF_ROLES
from shared.exceptions import BusinessRuleViolation, ResourceNotFound, ValidationFailed
from shared.validators import id_image_problem

from .user_service import UserService


def _delete_file(storage, name):
    """Removes a replaced file; a file still open elsewhere (Windows) stays as an orphan."""
    with contextlib.suppress(OSError):
        storage.delete(name)


class ProfilePhotoService:
    """The optional photo of an employee or a department manager, and the citizen's ID images.

    The photo is set or changed by the account owner, or by the manager who manages the account
    (the Department Manager for their employees, the System Administrator for staff accounts).
    The citizen replaces their own ID card images; nobody reviews them (FR-VER-01).
    """

    # ------------------------------------------------------------------ staff photo
    @staticmethod
    def target_for_change(*, actor, user_id=None, ip=None):
        """The account itself, or an account the manager may edit (scope checked like UC-15)."""
        if user_id is None or user_id == actor.id:
            target = actor
        else:
            target = UserService.get_managed_user(actor=actor, user_id=user_id, operation="edit", ip=ip)
        if target.role not in STAFF_ROLES:
            raise BusinessRuleViolation(
                "Only employees and department managers have a photo.", code="photo_not_allowed"
            )
        return target

    @staticmethod
    def target_for_view(*, actor, user_id):
        target = actor if user_id == actor.id else get_visible_user(actor, user_id)
        if target is None or not target.photo:
            raise ResourceNotFound("Photo not found.")
        return target

    @staticmethod
    @transaction.atomic
    def set_photo(*, actor, target, file, ip=None):
        if problem := id_image_problem(file):
            raise ValidationFailed(details={"photo": [problem]})
        old = target.photo.name if target.photo else None
        file.seek(0)
        target.photo.save(file.name, file, save=False)
        UserRepository.save(target, photo=target.photo)
        if old:
            _delete_file(target.photo.storage, old)
        ProfilePhotoService._log(ActivityLog.ACTION_PHOTO_UPDATED, actor, target, ip)
        return target

    @staticmethod
    @transaction.atomic
    def remove_photo(*, actor, target, ip=None):
        if target.photo:
            storage, name = target.photo.storage, target.photo.name
            UserRepository.save(target, photo=None)
            _delete_file(storage, name)
            ProfilePhotoService._log(ActivityLog.ACTION_PHOTO_REMOVED, actor, target, ip)
        return target

    @staticmethod
    def _log(action, actor, target, ip):
        AuditService.log(
            action=action,
            entity_type="user",
            entity_id=target.id,
            actor=actor,
            department_id=target.department_id,
            ip=ip,
        )

    # ------------------------------------------------------------------ citizen ID images
    @staticmethod
    @transaction.atomic
    def replace_identity_document(*, citizen, side, file, ip=None):
        if citizen.role != ROLE_CITIZEN:
            raise BusinessRuleViolation("Only citizens have ID card images.", code="photo_not_allowed")
        if problem := id_image_problem(file):
            raise ValidationFailed(details={"image": [problem]})
        document = IdentityDocumentRepository.get(user_id=citizen.id, side=side)
        if document is None:
            IdentityDocumentRepository.create(user=citizen, side=side, file=file)
        else:
            IdentityDocumentRepository.replace_file(document, file)
        AuditService.log(
            action=ActivityLog.ACTION_IDENTITY_DOCUMENT_REPLACED,
            entity_type="identity_document",
            entity_id=citizen.id,
            actor=citizen,
            new_value={"side": side},
            ip=ip,
        )

from datetime import time

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.accounts.repositories import UserRepository
from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.center_settings.repositories import CenterSettingsRepository
from apps.center_settings.services import CenterSettingsService
from apps.departments.repositories import DepartmentRepository
from apps.departments.services import DepartmentService
from apps.services.repositories import StampTypeRepository
from shared.constants import ROLE_SYSTEM_ADMIN
from shared.validators import password_problems

# name, authority, description, and the English name of earlier installations (renamed in place).
BASIC_DEPARTMENTS = [
    ("البلدية", "مجلس المدينة", "عقود الإيجار وتراخيص المحلات وسندات الإقامة والخدمات المحلية.", "Municipality"),
    ("المرور", "مديرية النقل - فرع المرور", "إجازات السوق وتسجيل المركبات.", "Traffic"),
    ("السجل المدني", "مديرية الشؤون المدنية", "البيانات العائلية وإخراجات القيد وبيانات الزواج.", "Civil Registry"),
]

# Fiscal stamps, unit prices in new Syrian pounds (100 old SYP = 1 new SYP since 1 January 2026,
# decree 293 of 2025). Old values are those of the Homs Governorate civil-registry fee table and
# of the laws named in each description.
STAMP_TYPES = [
    (
        "FISCAL",
        "طابع مالي",
        3,
        "رسم الطابع المالي (المرسوم التشريعي 44 لعام 2005)؛ 300 ل.س قديمة في جدول رسوم السجل المدني.",
    ),
    ("LOCAL", "طابع الإدارة المحلية", 1, "رسم محلي لصالح الوحدة الإدارية؛ 100 ل.س قديمة في جدول رسوم السجل المدني."),
    ("RED_CRESCENT", "طابع الهلال الأحمر", 2, "القانون 8 لعام 2004؛ 200 ل.س قديمة في جدول رسوم السجل المدني."),
    ("MARTYR", "طابع الشهيد", 2, "المرسوم التشريعي 28 لعام 1982، وقيمته 200 ل.س قديمة بالقانون 8 لعام 2022."),
]

ENGLISH_DEFAULTS = {"center_name": "Citizen Service Center", "admin_name": "System Administrator"}


class Command(BaseCommand):
    help = "Installation data: basic departments, stamp kinds, center information, first System Administrator."

    @transaction.atomic
    def handle(self, *args, **options):
        self._seed_departments()
        self._seed_stamp_types()
        self._seed_center_settings()
        self._seed_system_admin(settings.SEED_ADMIN)

    def _seed_departments(self):
        """FR-DEP-01: the basic departments, editable later."""
        for name, authority, description, english_name in BASIC_DEPARTMENTS:
            if DepartmentRepository.find_by_name(name):
                self.stdout.write(f"exists   department {name}")
                continue
            legacy = DepartmentRepository.find_by_name(english_name)
            if legacy:
                DepartmentService.update_department(
                    actor=None,
                    department=legacy,
                    attrs={"name": name, "authority": authority, "description": description},
                )
                self.stdout.write(self.style.SUCCESS(f"renamed  department {english_name} -> {name}"))
                continue
            DepartmentService.create_department(actor=None, name=name, authority=authority, description=description)
            self.stdout.write(self.style.SUCCESS(f"created  department {name}"))

    def _seed_stamp_types(self):
        """FR-SRV-04: the stamp kinds a service can require, with their unit prices."""
        for order, (code, name, price, description) in enumerate(STAMP_TYPES, start=1):
            _, created = StampTypeRepository.upsert(
                code=code, name=name, price=price, description=description, order=order
            )
            self.stdout.write(self.style.SUCCESS(f"{'created ' if created else 'updated '} stamp {name} ({price})"))

    def _seed_center_settings(self):
        current = CenterSettingsRepository.get()
        if current and current.name != ENGLISH_DEFAULTS["center_name"]:
            self.stdout.write("exists   center settings")
            return
        CenterSettingsService.update(
            actor=None,
            attrs={
                "name": "مركز خدمة المواطن",
                "address": "يحدده مدير النظام من إعدادات المركز",
                "contact_phones": "يحددها مدير النظام",
                "work_start": time(8, 0),
                "work_end": time(15, 0),
            },
        )
        self.stdout.write(self.style.SUCCESS("saved    center settings"))

    def _seed_system_admin(self, admin):
        """The only way to create a System Administrator (no endpoint creates this role)."""
        full_name = "مدير النظام" if admin["full_name"] == ENGLISH_DEFAULTS["admin_name"] else admin["full_name"]
        existing = UserRepository.get_by_email(admin["email"])
        if existing:
            if existing.full_name == ENGLISH_DEFAULTS["admin_name"]:
                UserRepository.save(existing, full_name=full_name)
            self.stdout.write(f"exists   System Administrator {admin['email']}")
            return
        if problems := password_problems(admin["password"]):
            raise CommandError("SEED_ADMIN_PASSWORD in .env is not strong enough: " + " ".join(problems))
        user = UserRepository.create_user(
            email=admin["email"],
            password=admin["password"],
            full_name=full_name,
            phone=admin["phone"],
            role=ROLE_SYSTEM_ADMIN,
        )
        AuditService.log(
            action=ActivityLog.ACTION_STAFF_ACCOUNT_CREATED,
            entity_type="user",
            entity_id=user.id,
            new_value={"email": user.email, "role": user.role},
        )
        self.stdout.write(self.style.SUCCESS(f"created  System Administrator {user.email}"))

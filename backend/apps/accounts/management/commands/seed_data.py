from datetime import time
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.accounts.repositories import UserRepository
from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.center_settings.models.center_settings import DEFAULT_ABOUT, DEFAULT_ABOUT_EN
from apps.center_settings.repositories import CenterSettingsRepository
from apps.center_settings.services import CenterSettingsService
from apps.departments.repositories import DepartmentRepository
from apps.departments.services import DepartmentService
from apps.services.repositories import StampTypeRepository
from apps.services.services import StampTypeService
from shared.constants import ROLE_SYSTEM_ADMIN
from shared.validators import password_problems

# name, authority, description, and the English name of earlier installations (renamed in place).
# Their English (name, authority, description) is written here, so installation needs no translation engine.
BASIC_DEPARTMENTS_EN = {
    "Municipality": ("City Council", "Lease contracts, shop licences, residence certificates and local services."),
    "Traffic": ("Transport Directorate - Traffic Branch", "Driving licences and vehicle registration."),
    "Civil Registry": (
        "Civil Affairs Directorate",
        "Family statements, civil record extracts and marriage statements.",
    ),
}
BASIC_DEPARTMENTS = [
    ("البلدية", "مجلس المدينة", "عقود الإيجار وتراخيص المحلات وسندات الإقامة والخدمات المحلية.", "Municipality"),
    ("المرور", "مديرية النقل - فرع المرور", "إجازات السوق وتسجيل المركبات.", "Traffic"),
    ("السجل المدني", "مديرية الشؤون المدنية", "البيانات العائلية وإخراجات القيد وبيانات الزواج.", "Civil Registry"),
]

# The sign of each basic department on the public pages (apps/departments/models/department_icons.py).
BASIC_DEPARTMENT_ICONS = {"Municipality": "municipality", "Traffic": "traffic", "Civil Registry": "civil_registry"}

# Fiscal stamps, unit prices in new Syrian pounds (100 old SYP = 1 new SYP since 1 January 2026,
# decree 293 of 2025). Old values are those of the Homs Governorate civil-registry fee table and
# of the laws named in each description.
# (code, name, English name, price, description, English description, colour, emblem).
# The photos are in seed_assets/stamps/<code>.jpg (real Syrian revenue stamps, see SOURCES.md there);
# a kind without a photo is drawn by the interface in its colour and emblem.
# Prices: the first three from the Homs civil-registry fee table and the laws named; the others are
# demonstration values the System Administrator corrects from the stamps page.
STAMP_TYPES = [
    (
        "FISCAL",
        "طابع مالي",
        "Fiscal stamp",
        3,
        "رسم الطابع المالي (المرسوم التشريعي 44 لعام 2005)؛ 300 ل.س قديمة في جدول رسوم السجل المدني.",
        "Fiscal stamp duty (Legislative Decree 44 of 2005); 300 old SYP in the civil-registry fee table.",
        "#1A9FB0",
        "column",
    ),
    (
        "LOCAL",
        "طابع الإدارة المحلية",
        "Local administration stamp",
        1,
        "رسم محلي لصالح الوحدة الإدارية؛ 100 ل.س قديمة في جدول رسوم السجل المدني.",
        "Local fee for the administrative unit; 100 old SYP in the civil-registry fee table.",
        "#2F8FD0",
        "tower",
    ),
    (
        "RED_CRESCENT",
        "طابع الهلال الأحمر",
        "Red Crescent stamp",
        2,
        "القانون 8 لعام 2004؛ 200 ل.س قديمة في جدول رسوم السجل المدني.",
        "Law 8 of 2004; 200 old SYP in the civil-registry fee table.",
        "#B3261E",
        "crescent",
    ),
    (
        "MILITARY_SUPPORT",
        "طابع المساهمة العسكرية",
        "Military support stamp",
        5,
        "طابع دعم المجهود الحربي على المعاملات الرسمية. قيمة تجريبية.",
        "Military support stamp on official transactions. Demonstration value.",
        "#C2185B",
        "eagle",
    ),
    (
        "RECONSTRUCTION",
        "طابع إعادة الإعمار",
        "Reconstruction stamp",
        5,
        "رسم إعادة الإعمار على المعاملات. قيمة تجريبية.",
        "Reconstruction levy on transactions. Demonstration value.",
        "#AD1457",
        "column",
    ),
    (
        "BAR_ASSOCIATION",
        "طابع نقابة المحامين",
        "Bar Association stamp",
        5,
        "طابع صندوق التقاعد والوفاة لنقابة المحامين على الوكالات والدعاوى. قيمة تجريبية.",
        "Bar Association retirement and death fund stamp on powers of attorney and lawsuits. Demonstration value.",
        "#33415C",
        "scales",
    ),
    (
        "CONSULAR",
        "طابع قنصلي",
        "Consular stamp",
        25,
        "رسم تصديق الوثائق للاستعمال خارج سوريا. قيمة تجريبية.",
        "Fee for certifying documents for use outside Syria. Demonstration value.",
        "#D81B60",
        "shield",
    ),
    (
        "GENERAL_SECURITY",
        "طابع الأمن العام",
        "General Security stamp",
        10,
        "رسم معاملات الهجرة والجوازات والإقامة. قيمة تجريبية.",
        "Fee for immigration, passport and residence transactions. Demonstration value.",
        "#2E7D32",
        "shield",
    ),
]
STAMP_PHOTOS = Path(__file__).resolve().parents[4] / "seed_assets" / "stamps"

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
            authority_en, description_en = BASIC_DEPARTMENTS_EN[english_name]
            english = {"name_en": english_name, "authority_en": authority_en, "description_en": description_en}
            legacy = DepartmentRepository.find_by_name(english_name)
            if legacy:
                DepartmentService.update_department(
                    actor=None,
                    department=legacy,
                    attrs={"name": name, "authority": authority, "description": description, **english},
                )
                self.stdout.write(self.style.SUCCESS(f"renamed  department {english_name} -> {name}"))
                continue
            DepartmentService.create_department(
                actor=None,
                name=name,
                authority=authority,
                description=description,
                icon=BASIC_DEPARTMENT_ICONS.get(english_name, "general"),
                **english,
            )
            self.stdout.write(self.style.SUCCESS(f"created  department {name}"))

    def _seed_stamp_types(self):
        """FR-SRV-04: the stamp kinds a service can require, with their unit prices."""
        for order, row in enumerate(STAMP_TYPES, start=1):
            code, name, name_en, price, description, description_en, color, emblem = row
            stamp, created = StampTypeRepository.upsert(
                code=code,
                name=name,
                name_en=name_en,
                price=price,
                description=description,
                description_en=description_en,
                color=color,
                emblem=emblem,
                order=order,
            )
            photo = STAMP_PHOTOS / f"{code.lower()}.jpg"
            if photo.exists() and not stamp.image:
                with photo.open("rb") as handle:
                    StampTypeService.store_seed_image(stamp, handle)
            self.stdout.write(self.style.SUCCESS(f"{'created ' if created else 'updated '} stamp {name} ({price})"))

    def _seed_center_settings(self):
        current = CenterSettingsRepository.get()
        if current and current.name != ENGLISH_DEFAULTS["center_name"]:
            self.stdout.write("exists   center settings")
            return
        CenterSettingsService.update(
            actor=None,
            attrs={
                "name": "مركز خدمات المواطنين",
                "name_en": "Citizen Service Center",
                "about": DEFAULT_ABOUT,
                "about_en": DEFAULT_ABOUT_EN,
                "address": "يحدده مدير النظام من إعدادات المركز",
                "address_en": "To be set by the System Administrator",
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

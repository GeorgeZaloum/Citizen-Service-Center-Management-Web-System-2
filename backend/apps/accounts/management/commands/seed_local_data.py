import io

from django.conf import settings
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from PIL import Image, ImageDraw

from apps.accounts.repositories import UserRepository
from apps.accounts.services import AuthService, UserService
from apps.departments.models import Department
from apps.departments.services import FeaturedDepartmentService
from shared.constants import ROLE_DEPT_MANAGER, ROLE_EMPLOYEE

DEMO_PASSWORD = "Demo-Pass1"
DEMO_DOMAIN = "demo.csc"

# Department name -> e-mail slug, and the Arabic names of its manager and two employees
# (name, job title). Departments outside this list get generic names.
DEMO_STAFF = {
    "البلدية": (
        "municipality",
        ("سامر الحلبي", "مدير البلدية"),
        [("لينا حداد", "موظفة عقود"), ("عمر الخطيب", "موظف تراخيص")],
    ),
    "المرور": (
        "traffic",
        ("ريم العلي", "مديرة فرع المرور"),
        [("هبة الأحمد", "موظفة إجازات سوق"), ("يوسف درويش", "موظف تسجيل")],
    ),
    "السجل المدني": (
        "civil-registry",
        ("خالد الشامي", "مدير الشؤون المدنية"),
        [("مايا السيد", "موظفة قيود"), ("طارق النجار", "موظف بيانات")],
    ),
}
DEMO_CITIZENS = [("أحمد المصري", "90000000001"), ("سلمى يوسف", "90000000002")]


class Command(BaseCommand):
    """Demo accounts for testing the front end (never in production). Run `seed_data` first.

    For every active department: one manager (created by the System Administrator, UC-04)
    and two employees (created by that manager, UC-05); plus two citizens with placeholder
    ID card images (UC-01). Every demo password is Demo-Pass1. Safe to run again: existing
    demo accounts keep their password and get their Arabic names.
    """

    help = "Create demo managers, employees and citizens (after seed_data)."

    @transaction.atomic
    def _seed_featured(self, admin):
        """The landing page's featured departments (professor's note 9), when none are chosen yet."""
        if Department.objects.filter(featured_order__isnull=False).exists():
            return
        names = ["السجل المدني", "البلدية", "المرور"]
        ids = [d.id for name in names for d in Department.objects.filter(name=name, status=Department.STATUS_ACTIVE)]
        if ids:
            FeaturedDepartmentService.set_featured(actor=admin, department_ids=ids)
            self.stdout.write(self.style.SUCCESS(f"featured {', '.join(names[: len(ids)])}"))

    def handle(self, *args, **options):
        admin = UserRepository.get_by_email(settings.SEED_ADMIN["email"])
        if admin is None:
            raise CommandError("Run `python manage.py seed_data` first: the System Administrator is missing.")
        self._next_phone = 1
        self._seed_featured(admin)

        for department in Department.objects.filter(status=Department.STATUS_ACTIVE).order_by("id"):
            slug, manager_names, employee_names = DEMO_STAFF.get(
                department.name,
                (
                    f"department{department.id}",
                    (f"مدير {department.name}", "مدير قسم"),
                    [("موظف أول", "موظف"), ("موظف ثان", "موظف")],
                ),
            )
            manager = self._staff(admin, ROLE_DEPT_MANAGER, f"manager.{slug}", manager_names, department.id)
            for number, names in enumerate(employee_names, start=1):
                self._staff(manager, ROLE_EMPLOYEE, f"employee{number}.{slug}", names, None)
        for number, (full_name, national_id) in enumerate(DEMO_CITIZENS, start=1):
            self._citizen(number, full_name, national_id)
        self.stdout.write(f"Every demo account uses the password {DEMO_PASSWORD}")

    def _phone(self):
        phone = f"0990{self._next_phone:06d}"
        self._next_phone += 1
        return phone

    def _staff(self, actor, role, name, names, department_id):
        full_name, job_title = names
        email = f"{name}@{DEMO_DOMAIN}"
        phone = self._phone()
        existing = UserRepository.get_by_email(email)
        if existing:
            if (existing.full_name, existing.job_title) != (full_name, job_title):
                UserRepository.save(existing, full_name=full_name, job_title=job_title)
                self.stdout.write(self.style.SUCCESS(f"renamed  {role:<13} {email}"))
            else:
                self.stdout.write(f"exists   {role:<13} {email}")
            return existing
        user = UserService.create_staff_account(
            actor=actor,
            role=role,
            full_name=full_name,
            email=email,
            phone=phone,
            password=DEMO_PASSWORD,
            job_title=job_title,
            department_id=department_id,
        )
        self.stdout.write(self.style.SUCCESS(f"created  {role:<13} {email}"))
        return user

    def _citizen(self, number, full_name, national_id):
        email = f"citizen{number}@{DEMO_DOMAIN}"
        phone = self._phone()
        existing = UserRepository.get_by_email(email)
        if existing:
            if existing.full_name != full_name:
                UserRepository.save(existing, full_name=full_name)
                self.stdout.write(self.style.SUCCESS(f"renamed  CITIZEN       {email}"))
            else:
                self.stdout.write(f"exists   CITIZEN       {email}")
            return
        AuthService.register_citizen(
            full_name=full_name,
            national_id=national_id,
            email=email,
            phone=phone,
            password=DEMO_PASSWORD,
            id_card_front=_placeholder_id_card(f"citizen{number}-front.png", "FRONT"),
            id_card_back=_placeholder_id_card(f"citizen{number}-back.png", "BACK"),
        )
        self.stdout.write(self.style.SUCCESS(f"created  CITIZEN       {email}"))


def _placeholder_id_card(name, label):
    """A placeholder picture of a card (no text), never a real document."""
    image = Image.new("RGB", (340, 210), "#e8eef7")
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((8, 8, 332, 202), radius=14, outline="#1f3864", width=3)
    if label == "FRONT":
        draw.rectangle((24, 40, 104, 140), fill="#b8c7e0")  # photo
        for row, width in enumerate((180, 150, 170, 120)):
            draw.rectangle((316 - width, 44 + row * 26, 316, 56 + row * 26), fill="#8aa1c8")
    else:
        for row in range(5):
            draw.rectangle((24, 36 + row * 26, 316, 46 + row * 26), fill="#8aa1c8")
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return SimpleUploadedFile(name, buffer.getvalue(), content_type="image/png")

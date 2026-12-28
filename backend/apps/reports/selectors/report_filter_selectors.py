from apps.accounts.models import User
from apps.audit.selectors import staff_of_department
from apps.departments.models import Department
from apps.services.models import Service
from shared.constants import ROLE_EMPLOYEE, STAFF_ROLES


def report_filter_options(actor, *, is_admin: bool) -> dict:
    """UC-64 step 2: the departments (administrator only), services and employees a user may filter by."""
    if is_admin:
        services = Service.objects.exclude(status=Service.STATUS_DRAFT)
        employees = User.objects.filter(role=ROLE_EMPLOYEE)
        departments = [{"id": d.id, "name": d.name, "name_en": d.name_en} for d in Department.objects.order_by("name")]
    else:
        services = Service.objects.filter(department_id=actor.department_id)
        employees = staff_of_department(actor.department_id).filter(role=ROLE_EMPLOYEE)
        departments = None
    return {
        "departments": departments,
        "services": [
            {"id": s.id, "name": s.name, "name_en": s.name_en, "department_id": s.department_id}
            for s in services.order_by("name")
        ],
        "employees": [
            {"id": u.id, "name": u.full_name, "department_id": u.department_id}
            for u in employees.order_by("full_name", "id")
        ],
    }


def service_in_department(service_id: int, department_id: int) -> bool:
    return Service.objects.filter(id=service_id, department_id=department_id).exists()


def staff_in_department(user_id: int, department_id: int) -> bool:
    return staff_of_department(department_id).filter(id=user_id).exists()


def unknown_filters(*, department=None, service=None, employee=None) -> dict:
    """The filters that name no existing department, service or staff member (UC-64 4a)."""
    errors = {}
    if department and not Department.objects.filter(id=department).exists():
        errors["department"] = ["Unknown department."]
    if service and not Service.objects.filter(id=service).exists():
        errors["service"] = ["Unknown service."]
    if employee and not User.objects.filter(id=employee, role__in=STAFF_ROLES).exists():
        errors["employee"] = ["Unknown employee."]
    return errors


def filter_names(*, department_id=None, service_id=None, employee_id=None) -> dict:
    """The names printed on an exported report for the chosen filters."""
    return {
        "department": Department.objects.get(id=department_id).name if department_id else None,
        "service": Service.objects.get(id=service_id).name if service_id else None,
        "employee": User.objects.get(id=employee_id).full_name if employee_id else None,
    }

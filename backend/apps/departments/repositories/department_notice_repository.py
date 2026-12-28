from apps.departments.models import DepartmentNotice


class DepartmentNoticeRepository:
    @staticmethod
    def get_for(department_id: int):
        return DepartmentNotice.objects.filter(department_id=department_id).first()

    @staticmethod
    def update_or_create(department, **fields) -> DepartmentNotice:
        notice, _ = DepartmentNotice.objects.update_or_create(department=department, defaults=fields)
        return notice

    @staticmethod
    def delete(notice: DepartmentNotice) -> None:
        notice.delete()

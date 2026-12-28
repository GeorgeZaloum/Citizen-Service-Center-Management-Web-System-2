from apps.departments.models import DepartmentClosure


class DepartmentClosureRepository:
    @staticmethod
    def create(**fields) -> DepartmentClosure:
        return DepartmentClosure.objects.create(**fields)

    @staticmethod
    def save(closure: DepartmentClosure, **changes) -> DepartmentClosure:
        for field, value in changes.items():
            setattr(closure, field, value)
        closure.save(update_fields=list(changes.keys()))
        return closure

from apps.services.models import Service


class ServiceRepository:
    @staticmethod
    def get_by_id(service_id: int) -> Service | None:
        return Service.objects.select_related("department").filter(id=service_id).first()

    @staticmethod
    def find_by_name(department_id: int, name: str, exclude_id=None) -> Service | None:
        """Names are unique inside a department, ignoring case (UC-20 4b)."""
        return (
            Service.objects.filter(department_id=department_id, name__iexact=name.strip())
            .exclude(id=exclude_id)
            .first()
        )

    @staticmethod
    def create(**kwargs) -> Service:
        return Service.objects.create(**kwargs)

    @staticmethod
    def save(service: Service, **attrs) -> Service:
        for key, value in attrs.items():
            setattr(service, key, value)
        service.save(update_fields=[*attrs.keys(), "updated_at"])
        return service

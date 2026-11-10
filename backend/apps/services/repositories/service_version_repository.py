from apps.services.models import ServiceVersion


class ServiceVersionRepository:
    @staticmethod
    def create(**kwargs) -> ServiceVersion:
        return ServiceVersion.objects.create(**kwargs)

    @staticmethod
    def get(service_id: int, number: int) -> ServiceVersion | None:
        return ServiceVersion.objects.filter(service_id=service_id, number=number).first()

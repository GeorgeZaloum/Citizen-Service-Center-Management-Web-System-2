from apps.requests.models import RequestStatusChange


class RequestStatusChangeRepository:
    @staticmethod
    def create(**kwargs) -> RequestStatusChange:
        return RequestStatusChange.objects.create(**kwargs)

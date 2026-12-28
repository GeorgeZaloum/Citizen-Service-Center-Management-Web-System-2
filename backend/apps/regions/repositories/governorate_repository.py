from apps.regions.models import Governorate


class GovernorateRepository:
    @staticmethod
    def get_by_slug(slug: str) -> Governorate | None:
        return Governorate.objects.select_related("region").filter(slug=slug).first()

    @staticmethod
    def create(**attrs) -> Governorate:
        return Governorate.objects.create(**attrs)

    @staticmethod
    def save(governorate: Governorate, **attrs) -> Governorate:
        for key, value in attrs.items():
            setattr(governorate, key, value)
        governorate.save(update_fields=[*attrs.keys(), "updated_at"])
        return governorate

    @staticmethod
    def store_image(governorate: Governorate, *, name: str, content, credit: dict, updated_by=None) -> str | None:
        """Saves the new file with its credit; returns the name of the replaced file (to delete), if any."""
        old = governorate.image.name if governorate.image else None
        governorate.image.save(name, content, save=False)
        GovernorateRepository.save(governorate, image=governorate.image, updated_by=updated_by, **credit)
        return old

    @staticmethod
    def delete_file(governorate: Governorate, name: str) -> None:
        governorate.image.storage.delete(name)

    @staticmethod
    def delete_all() -> None:
        Governorate.objects.all().delete()

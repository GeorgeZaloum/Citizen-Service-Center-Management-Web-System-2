import io
from pathlib import Path

from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image

from apps.regions.clients import ImageLibrary, ImageNotAvailable, LibraryImage, is_free_licence
from apps.regions.models import Governorate, Region

REGIONS = [
    {"slug": "south", "name": "الجنوبية", "order": 1, "description": "South"},
    {"slug": "north", "name": "الشمالية", "order": 2, "description": "North"},
]


def governorate_item(slug, name, region, wing, feather, image_title=None):
    return {
        "slug": slug,
        "name": name,
        "region": region,
        "wing": wing,
        "feather_order": feather,
        "summary": f"Summary of {name}",
        "article": ["First paragraph.", "Second paragraph."],
        "landmarks": [{"name": "Landmark", "description": "Description"}],
        "image_title": image_title,
        "image_alt": f"Photo of {name}",
    }


GOVERNORATES = [
    governorate_item("damascus", "دمشق", "south", "LEFT", 1, "File:Free.jpg"),
    governorate_item("daraa", "درعا", "south", "LEFT", 2, "File:NonFree.jpg"),
    governorate_item("aleppo", "حلب", "north", "RIGHT", 1, "File:Free.jpg"),
    governorate_item("idlib", "إدلب", "north", "RIGHT", 2),
]


def image_bytes(width=40, height=20, image_format="PNG", mode="RGB"):
    buffer = io.BytesIO()
    Image.new(mode, (width, height), "white").save(buffer, format=image_format)
    return buffer.getvalue()


def upload(name="photo.png", content=None, image_format="PNG"):
    return SimpleUploadedFile(name, content or image_bytes(image_format=image_format))


class FakeImageLibrary(ImageLibrary):
    """Stands in for Wikimedia Commons in every test (conftest.py): two titles, one free and one not."""

    calls = []
    licences = {"File:Free.jpg": "CC BY-SA 4.0", "File:NonFree.jpg": "CC BY-NC 2.0"}

    def fetch(self, title, folder: Path) -> LibraryImage:
        FakeImageLibrary.calls.append(title)
        licence = self.licences.get(title)
        if licence is None:
            raise ImageNotAvailable(f"{title}: not found.")
        if not is_free_licence(licence):
            raise ImageNotAvailable(f"{title}: licence '{licence}' is not free.")
        path = folder / "download.jpg"
        path.write_bytes(image_bytes(width=2600, height=1300, image_format="JPEG"))
        return LibraryImage(
            path=path,
            author="Jane Photographer",
            licence=licence,
            source_url=f"https://commons.wikimedia.org/wiki/{title}",
        )


def make_region(slug="south", order=1, name=None):
    return Region.objects.create(slug=slug, name=name or slug, order=order)


def make_governorate(slug, region, wing="LEFT", feather=1, **fields):
    fields.setdefault("name", slug)
    fields.setdefault("summary", f"Summary of {slug}")
    fields.setdefault("article", "One.\n\nTwo.\n\nThree.")
    return Governorate.objects.create(slug=slug, region=region, wing=wing, feather_order=feather, **fields)

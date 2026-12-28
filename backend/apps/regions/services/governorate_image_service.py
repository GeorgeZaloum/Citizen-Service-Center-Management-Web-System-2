import io

from django.conf import settings
from django.core.files.base import ContentFile
from PIL import Image, ImageOps, UnidentifiedImageError

ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}
MAX_WIDTH = 2000
JPEG_QUALITY = 85


class GovernorateImageService:
    """Checks a hero photo by its content (never by its name or declared type) and prepares it for storage:
    turned upright, at most 2000 pixels wide, re-encoded without its metadata (EXIF, GPS)."""

    @staticmethod
    def problem(file) -> str | None:
        """Why an uploaded photo is refused, or None if it is accepted."""
        if file is None:
            return "Attach the photo."
        max_bytes = settings.GOVERNORATE_IMAGE_MAX_BYTES
        if file.size > max_bytes:
            return f"The photo must not exceed {max_bytes // (1024 * 1024)} MB."
        if GovernorateImageService._format(file) not in ALLOWED_FORMATS:
            return "Only JPG, PNG and WebP photos are accepted."
        return None

    @staticmethod
    def _format(file) -> str | None:
        try:
            file.seek(0)
            with Image.open(file) as image:
                image.verify()
                return image.format
        except (UnidentifiedImageError, OSError, SyntaxError, ValueError):
            return None
        finally:
            file.seek(0)

    @staticmethod
    def prepare(file, slug: str) -> ContentFile:
        """The stored rendition: JPEG, or PNG when the photo has transparency."""
        file.seek(0)
        with Image.open(file) as source:
            image = ImageOps.exif_transpose(source)
            if image.width > MAX_WIDTH:
                height = round(image.height * MAX_WIDTH / image.width)
                image = image.resize((MAX_WIDTH, height), Image.Resampling.LANCZOS)
            buffer = io.BytesIO()
            if image.mode in ("RGBA", "LA") or (image.mode == "P" and "transparency" in image.info):
                image.save(buffer, format="PNG", optimize=True)
                extension = "png"
            else:
                image.convert("RGB").save(buffer, format="JPEG", quality=JPEG_QUALITY, optimize=True, progressive=True)
                extension = "jpg"
        return ContentFile(buffer.getvalue(), name=f"{slug}.{extension}")

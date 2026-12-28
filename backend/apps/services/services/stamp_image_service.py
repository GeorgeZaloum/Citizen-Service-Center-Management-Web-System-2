import io

from django.core.files.base import ContentFile
from PIL import Image, ImageOps, UnidentifiedImageError

ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}
MAX_BYTES = 2 * 1024 * 1024
MAX_SIDE = 600
JPEG_QUALITY = 88


class StampImageService:
    """Checks a stamp photo by its content and prepares it: upright, at most 600 pixels on its longer
    side, re-encoded without metadata; PNG when it has transparency (a cut-out stamp), else JPEG."""

    @staticmethod
    def problem(file) -> str | None:
        if file is None:
            return "Attach the photo."
        if file.size > MAX_BYTES:
            return f"The photo must not exceed {MAX_BYTES // (1024 * 1024)} MB."
        try:
            file.seek(0)
            with Image.open(file) as image:
                image.verify()
                kind = image.format
        except (UnidentifiedImageError, OSError, SyntaxError, ValueError):
            kind = None
        finally:
            file.seek(0)
        if kind not in ALLOWED_FORMATS:
            return "Only JPG, PNG and WebP photos are accepted."
        return None

    @staticmethod
    def prepare(file, code: str) -> ContentFile:
        file.seek(0)
        with Image.open(file) as source:
            image = ImageOps.exif_transpose(source)
            image.thumbnail((MAX_SIDE, MAX_SIDE), Image.Resampling.LANCZOS)
            buffer = io.BytesIO()
            if image.mode in ("RGBA", "LA") or (image.mode == "P" and "transparency" in image.info):
                image.save(buffer, format="PNG", optimize=True)
                extension = "png"
            else:
                image.convert("RGB").save(buffer, format="JPEG", quality=JPEG_QUALITY, optimize=True)
                extension = "jpg"
        return ContentFile(buffer.getvalue(), name=f"{code.lower()}.{extension}")

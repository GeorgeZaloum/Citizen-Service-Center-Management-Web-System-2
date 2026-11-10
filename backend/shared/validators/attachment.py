from PIL import Image, UnidentifiedImageError

from .document import PDF_SIGNATURE

# Image formats read by Pillow -> the attachment type names of the service builder (FR-SRV-03).
IMAGE_TYPES = {"JPEG": "JPG", "PNG": "PNG"}


def detected_type(file):
    """PDF, JPG or PNG read from the file content (never from its name or declared type), or None."""
    file.seek(0)
    header = file.read(len(PDF_SIGNATURE))
    file.seek(0)
    if header == PDF_SIGNATURE:
        return "PDF"
    try:
        with Image.open(file) as image:
            image.verify()
            image_format = image.format
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError):
        image_format = None
    finally:
        file.seek(0)
    return IMAGE_TYPES.get(image_format)


def attachment_problem(file, allowed_types, max_size_mb):
    """Why an uploaded document is refused (FR-REQ-02), or None if it is accepted."""
    if file is None:
        return "Attach the document."
    if file.size > max_size_mb * 1024 * 1024:
        return f"The document must not exceed {max_size_mb} MB."
    if detected_type(file) not in allowed_types:
        return f"Only {', '.join(allowed_types)} documents are accepted."
    return None

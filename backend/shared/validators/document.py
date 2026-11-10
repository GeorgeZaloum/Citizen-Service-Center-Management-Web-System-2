from django.conf import settings

PDF_SIGNATURE = b"%PDF-"


def pdf_problem(file):
    """Why a resulting document is refused (UC-32 4a), or None if it is accepted.

    The type is read from the file content, not from its name or declared type.
    """
    if file is None:
        return "Attach the resulting document."
    if file.size > settings.RESULT_DOCUMENT_MAX_BYTES:
        return f"The document must not exceed {settings.RESULT_DOCUMENT_MAX_BYTES // (1024 * 1024)} MB."
    file.seek(0)
    header = file.read(len(PDF_SIGNATURE))
    file.seek(0)
    if header != PDF_SIGNATURE:
        return "Only PDF documents are accepted."
    return None

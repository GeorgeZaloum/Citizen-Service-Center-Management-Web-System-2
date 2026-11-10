from django.core.files.uploadedfile import SimpleUploadedFile

from apps.accounts.repositories import IdentityDocumentRepository
from apps.accounts.tests.helpers import image_file
from apps.requests.models import Request
from apps.requests.repositories import RequestAttachmentRepository, RequestRepository, RequestStatusChangeRepository
from apps.requests.services import RequestService

PDF_BYTES = b"%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n"


def pdf_file(name="result.pdf", content=PDF_BYTES):
    return SimpleUploadedFile(name, content, content_type="application/pdf")


def give_id_card(citizen):
    IdentityDocumentRepository.create(user=citizen, side="FRONT", file=image_file("front.png"))
    IdentityDocumentRepository.create(user=citizen, side="BACK", file=image_file("back.jpg", "JPEG"))


def make_request(service, citizen, *, status=Request.STATUS_IN_PROGRESS, assigned_to=None, with_attachment=False):
    """A sample request; taking it (NEW -> IN_PROGRESS) is built in Sprint 4, so tests set it directly."""
    field_id = str(service.fields.first().id) if service.fields.exists() else "0"
    request = RequestService.create_request(citizen=citizen, service=service, form_data={field_id: "Family housing"})
    if status != Request.STATUS_NEW:
        RequestRepository.save(request, status=status, assigned_to=assigned_to)
        RequestStatusChangeRepository.create(
            request=request, from_status=Request.STATUS_NEW, to_status=status, changed_by=assigned_to
        )
    elif assigned_to:
        RequestRepository.save(request, assigned_to=assigned_to)
    if with_attachment:
        RequestAttachmentRepository.create(request=request, name="Lease contract", file_path=pdf_file("lease.pdf"))
    return request

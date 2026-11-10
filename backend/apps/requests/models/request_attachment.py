import uuid
from pathlib import PurePath

from django.db import models


def request_attachment_path(attachment, filename):
    return f"request_attachments/{attachment.request_id}/{uuid.uuid4().hex}{PurePath(filename).suffix.lower()}"


class RequestAttachment(models.Model):
    """A document the citizen uploaded with the request (FR-REQ-02) or later on request (FR-REQ-08).

    `requirement_id` is the required attachment it answers, as numbered in the service version;
    `document_request` and `item_index` the additional document an employee asked for (UC-30).
    `name` is copied from either, so the file keeps its meaning if the service changes.
    """

    request = models.ForeignKey("requests.Request", on_delete=models.CASCADE, related_name="attachments")
    name = models.CharField(max_length=150)
    file_path = models.FileField(upload_to=request_attachment_path, max_length=255)
    requirement_id = models.PositiveBigIntegerField(null=True, blank=True)
    document_request = models.ForeignKey(
        "requests.DocumentRequest", on_delete=models.CASCADE, null=True, blank=True, related_name="files"
    )
    item_index = models.PositiveSmallIntegerField(null=True, blank=True)
    uploaded_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "request_attachments"
        ordering = ["uploaded_at", "id"]

    def __str__(self):
        return f"{self.request_id}:{self.name}"

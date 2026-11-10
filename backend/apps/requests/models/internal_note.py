from django.db import models

from shared.exceptions import PermissionDeniedDomain


class ImmutableNoteError(PermissionDeniedDomain):
    default_code = "internal_note_immutable"
    default_detail = "Internal notes cannot be edited or deleted."


class InternalNote(models.Model):
    """A note on a request for the department's staff and the System Administrator only
    (FR-PRC-08). Never shown to the citizen; cannot be edited or deleted after saving."""

    MAX_LENGTH = 1000

    request = models.ForeignKey("requests.Request", on_delete=models.CASCADE, related_name="internal_notes")
    author = models.ForeignKey("accounts.User", on_delete=models.PROTECT, related_name="+")
    text = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "internal_notes"
        ordering = ["-created_at", "-id"]

    def __str__(self):
        return f"InternalNote<{self.request_id}:{self.author_id}>"

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise ImmutableNoteError()
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ImmutableNoteError()

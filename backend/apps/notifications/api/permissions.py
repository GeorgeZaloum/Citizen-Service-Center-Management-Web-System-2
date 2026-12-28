from shared.permissions import IsSystemAdmin


class CanEditTemplates(IsSystemAdmin):
    """Only the System Administrator edits the email texts (FR-SET-02)."""


class CanSendTestEmail(IsSystemAdmin):
    """Only the System Administrator checks the mail server with a test email (FR-SET-03)."""


class CanManageDelayPolicy(IsSystemAdmin):
    """Only the System Administrator tunes when the delay alerts go out."""

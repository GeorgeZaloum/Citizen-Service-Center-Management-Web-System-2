from shared.permissions import IsSystemAdmin


class CanEditTemplates(IsSystemAdmin):
    """Only the System Administrator edits the email texts (FR-SET-02)."""

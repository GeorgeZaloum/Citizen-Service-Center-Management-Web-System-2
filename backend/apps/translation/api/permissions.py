from shared.permissions import IsAccountManager


class CanPreviewTranslation(IsAccountManager):
    """Those who write content: the Department Manager and the System Administrator."""

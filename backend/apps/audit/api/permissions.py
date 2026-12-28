from shared.permissions import IsAccountManager


class CanViewActivityLog(IsAccountManager):
    """FR-LOG-03 (Department Manager, own department) and FR-LOG-04 (System Administrator, everything)."""

from shared.permissions import IsAccountManager


class CanViewReports(IsAccountManager):
    """Department Managers (their department) and the System Administrator; never employees or citizens."""

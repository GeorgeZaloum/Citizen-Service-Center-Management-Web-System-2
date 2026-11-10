from shared.permissions import IsAccountManager, IsDepartmentManager


class CanBuildServices(IsDepartmentManager):
    """Building and editing services belongs to the Department Manager (FR-SRV-01 – 07)."""


class CanViewManagedServices(IsAccountManager):
    """Department Manager (own department) or System Administrator (all, FR-SRV-08)."""

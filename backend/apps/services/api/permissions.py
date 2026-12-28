from shared.permissions import IsAccountManager, IsDepartmentManager, IsSystemAdmin


class CanBuildServices(IsDepartmentManager):
    """Building and editing services belongs to the Department Manager (FR-SRV-01 – 07)."""


class CanViewManagedServices(IsAccountManager):
    """Department Manager (own department) or System Administrator (all, FR-SRV-08)."""


class CanManageStamps(IsSystemAdmin):
    """The stamp kinds, their prices and photos belong to the System Administrator."""

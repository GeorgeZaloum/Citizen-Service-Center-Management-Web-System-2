from shared.permissions import IsStaffOrAdmin, IsSystemAdmin


class CanSearchArchive(IsStaffOrAdmin):
    """Employees and Department Managers search their department's archive, the System Administrator all (FR-ARC-02)."""


class CanManageMonthlyArchive(IsSystemAdmin):
    """The monthly packages cover every department: the System Administrator only."""

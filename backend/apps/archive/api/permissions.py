from shared.permissions import IsStaffOrAdmin


class CanSearchArchive(IsStaffOrAdmin):
    """Employees and Department Managers search their department's archive, the System Administrator all (FR-ARC-02)."""

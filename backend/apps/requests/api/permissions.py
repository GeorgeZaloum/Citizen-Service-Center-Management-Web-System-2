from shared.permissions import IsCitizen, IsDepartmentManager, IsEmployee, IsStaffOrAdmin


class CanViewRequests(IsStaffOrAdmin):
    """Employees and Department Managers see their own department, the System Administrator all."""


class CanDecideRequests(IsEmployee):
    """Decisions and internal notes belong to the employee (FR-PRC-04 – FR-PRC-08)."""


class CanReassignRequests(IsDepartmentManager):
    """The Department Manager moves a request within the department (FR-PRC-10)."""


class CanSubmitRequests(IsCitizen):
    """Only a citizen applies, and only for themselves (FR-REQ-01 – FR-REQ-09)."""

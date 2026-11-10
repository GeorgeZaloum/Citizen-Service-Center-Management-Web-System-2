from shared.permissions import IsAccountManager, IsCitizen


class CanGiveFeedback(IsCitizen):
    """Only the citizen rates and complains, and only about their own requests (FR-FBK-01, FR-CMP-01)."""


class CanHandleComplaints(IsAccountManager):
    """Department Managers (their department) and the System Administrator (FR-CMP-04, FR-CMP-06).
    Employees never reach the complaints (FR-CMP-03)."""

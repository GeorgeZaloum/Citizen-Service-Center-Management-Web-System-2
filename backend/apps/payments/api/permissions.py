from shared.permissions import IsCitizen


class CanPay(IsCitizen):
    """A citizen pays the fees of their own requests and reads their own receipts (FR-PAY-01, FR-PAY-05)."""

from apps.feedback.models import Complaint


class ComplaintRepository:
    """There is no delete method on purpose: nobody deletes a complaint (FR-CMP-03)."""

    @staticmethod
    def create(**kwargs) -> Complaint:
        complaint = Complaint.objects.create(**kwargs)
        complaint.number = f"CMP-{complaint.created_at:%Y}-{complaint.id:06d}"
        complaint.save(update_fields=["number"])
        return complaint

    @staticmethod
    def get_by_id(complaint_id: int) -> Complaint | None:
        return Complaint.objects.filter(id=complaint_id).first()

    @staticmethod
    def lock(complaint_id: int) -> Complaint | None:
        return Complaint.objects.select_for_update().filter(id=complaint_id).first()

    @staticmethod
    def save(complaint: Complaint, **attrs) -> Complaint:
        for key, value in attrs.items():
            setattr(complaint, key, value)
        complaint.save(update_fields=list(attrs.keys()))
        return complaint

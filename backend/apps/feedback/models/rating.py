from django.db import models


class Rating(models.Model):
    """The citizen's rating of a completed request (ERD `ratings`, FR-FBK-01, FR-FBK-02).

    One per request (the unique key refuses a second one even from a double submission),
    and it is never modified or deleted.
    """

    SCORE_MIN = 1
    SCORE_MAX = 5
    COMMENT_MAX = 500

    request = models.OneToOneField("requests.Request", on_delete=models.PROTECT, related_name="rating")
    citizen = models.ForeignKey("accounts.User", on_delete=models.PROTECT, related_name="ratings_given")
    employee = models.ForeignKey("accounts.User", on_delete=models.PROTECT, related_name="ratings_received")
    service = models.ForeignKey("services.Service", on_delete=models.PROTECT, related_name="ratings")
    service_score = models.PositiveSmallIntegerField()
    employee_score = models.PositiveSmallIntegerField()
    comment = models.CharField(max_length=COMMENT_MAX, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "ratings"
        ordering = ["-created_at", "-id"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(service_score__gte=1, service_score__lte=5), name="ratings_service_score_1_5"
            ),
            models.CheckConstraint(
                condition=models.Q(employee_score__gte=1, employee_score__lte=5), name="ratings_employee_score_1_5"
            ),
        ]

    def __str__(self):
        return f"Rating<{self.request_id}:{self.service_score}/{self.employee_score}>"

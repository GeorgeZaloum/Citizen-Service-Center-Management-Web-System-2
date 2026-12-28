from dataclasses import replace

from apps.reports import selectors


class KpiService:
    """The dashboards (UC-60 – UC-63): every indicator is calculated on request from the live tables."""

    @staticmethod
    def dashboard(scope) -> dict:
        """UC-60 (a department) and UC-62 (the center, with the comparison of departments)."""
        processing = selectors.processing_time(scope)
        stalled = selectors.stalled_requests(scope)
        return {
            "filters": scope.filters(),
            "requests": selectors.request_counts(scope),
            "processing_time": processing,
            "productivity": selectors.productivity(scope, processing),
            "satisfaction": selectors.satisfaction(scope),
            "stalled": {"count": len(stalled), "top": stalled[:5]},
            "departments": KpiService.compare_departments(scope)
            if scope.is_admin and not scope.department_id
            else None,
        }

    @staticmethod
    def compare_departments(scope) -> list[dict]:
        """FR-KPI-06: the same indicators per department, each with the number of requests behind
        it, so a small sample is not read as better or worse (UC-62 postcondition)."""
        rows = []
        for department in selectors.departments_to_compare():
            sub = replace(scope, department_id=department.id, service_id=None, employee_id=None)
            counts = selectors.request_counts(sub)
            processing = selectors.processing_time(sub)
            feedback = selectors.satisfaction(sub)
            rows.append(
                {
                    "department_id": department.id,
                    "department_name": department.name,
                    "department_name_en": department.name_en,
                    "department_status": department.status,
                    "requests": counts["total"],
                    "completed": next(s["count"] for s in counts["by_status"] if s["status"] == "COMPLETED"),
                    "timed_requests": processing["count"],
                    "avg_hours": processing["avg_hours"],
                    "stalled": len(selectors.stalled_requests(sub)),
                    "ratings": feedback["ratings"],
                    "avg_service_score": feedback["avg_service_score"],
                    "avg_employee_score": feedback["avg_employee_score"],
                    "complaints": feedback["complaints"],
                }
            )
        return rows

    @staticmethod
    def stalled(scope) -> list[dict]:
        """UC-61."""
        return selectors.stalled_requests(scope)

    @staticmethod
    def revenue(scope) -> dict:
        """UC-63."""
        return {"filters": scope.filters(), **selectors.revenue(scope)}

    @staticmethod
    def trends(scope, interval=None) -> dict:
        """The line charts: the same indicators per day, week or month of the period."""
        return {"filters": scope.filters(), **selectors.trends(scope, interval)}

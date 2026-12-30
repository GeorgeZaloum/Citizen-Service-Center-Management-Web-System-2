import io
from datetime import timedelta
from unittest.mock import patch

from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.tests.helpers import error_code, logged_in_client, make_department, make_user
from apps.audit.models import ActivityLog
from apps.feedback.models import Complaint, Rating
from apps.feedback.tests.helpers import completed_request
from apps.payments.models import Payment
from apps.reports.clients import ReportFileError
from apps.requests.models import Request, RequestStatusChange
from apps.requests.tests.helpers import make_request
from apps.services.tests.helpers import make_service
from shared.constants import ROLE_CITIZEN, ROLE_DEPT_MANAGER, ROLE_EMPLOYEE, ROLE_SYSTEM_ADMIN


def pay(request, amount, *, refunded=False):
    now = timezone.now()
    return Payment.objects.create(
        request=request,
        department_id=request.department_id,
        citizen=request.citizen,
        amount=amount,
        gateway="demo",
        status=Payment.STATUS_REFUNDED if refunded else Payment.STATUS_SUCCEEDED,
        paid_at=now - timedelta(days=1),
        refunded_at=now if refunded else None,
        receipt_number=f"RCPT-T-{request.id}",
    )


class ReportsTestCase(APITestCase):
    def setUp(self):
        self.department = make_department("Civil Registry")
        self.other_department = make_department("Traffic")
        self.employee = make_user(ROLE_EMPLOYEE, department=self.department, full_name="Samer Haddad")
        self.colleague = make_user(ROLE_EMPLOYEE, department=self.department, full_name="Omar Khatib")
        self.manager = make_user(ROLE_DEPT_MANAGER, department=self.department)
        self.admin = make_user(ROLE_SYSTEM_ADMIN)
        self.citizen = make_user(ROLE_CITIZEN)
        self.service = make_service(self.department, name="Family Statement")
        self.other_service = make_service(self.other_department, name="Driving Licence")
        self.other_employee = make_user(ROLE_EMPLOYEE, department=self.other_department)

        self.fast = completed_request(self.service, self.citizen, self.employee, hours=4)
        self.slow = completed_request(self.service, self.citizen, self.employee, hours=8)
        self.open = make_request(self.service, self.citizen, assigned_to=self.colleague)
        self.elsewhere = completed_request(self.other_service, self.citizen, self.other_employee, hours=30)
        self.manager_client = logged_in_client(self.manager)
        self.admin_client = logged_in_client(self.admin)

    def dashboard(self, client=None, **params):
        return (client or self.manager_client).get(reverse("reports-dashboard"), params)

    def unauthorized(self):
        return ActivityLog.objects.filter(action=ActivityLog.ACTION_UNAUTHORIZED_ACCESS, entity_type="report")


class DepartmentDashboardTests(ReportsTestCase):
    """UC-60 View Department Dashboard."""

    def test_counts_times_and_productivity_of_the_department_only(self):
        response = self.dashboard()
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()["data"]["dashboard"]
        counts = {row["status"]: row["count"] for row in data["requests"]["by_status"]}
        self.assertEqual(data["requests"]["total"], 3)
        self.assertEqual((counts["COMPLETED"], counts["IN_PROGRESS"]), (2, 1))
        self.assertEqual(data["requests"]["by_service"][0]["service_name"], "Family Statement")
        self.assertEqual(data["processing_time"]["avg_hours"], 6.0)
        self.assertEqual(data["processing_time"]["by_employee"][0]["employee_name"], "Samer Haddad")
        people = {row["employee_name"]: row for row in data["productivity"]}
        self.assertEqual((people["Samer Haddad"]["completed"], people["Omar Khatib"]["open_now"]), (2, 1))
        self.assertNotIn("Driving Licence", str(data))
        self.assertIsNone(data["departments"])

    def test_satisfaction_counts_ratings_and_complaints_but_not_those_against_the_manager(self):
        Rating.objects.create(
            request=self.fast,
            citizen=self.citizen,
            employee=self.employee,
            service=self.service,
            service_score=4,
            employee_score=2,
        )
        for subject, user in ((Complaint.SUBJECT_EMPLOYEE, self.employee), (Complaint.SUBJECT_DEPT_MANAGER, None)):
            Complaint.objects.create(
                request=self.fast,
                citizen=self.citizen,
                department=self.department,
                subject_type=subject,
                subject_user=user,
                routed_to=Complaint.LEVEL_DEPT_MANAGER,
                text="x" * 30,
            )
        manager_view = self.dashboard().json()["data"]["dashboard"]["satisfaction"]
        self.assertEqual((manager_view["ratings"], manager_view["avg_employee_score"]), (1, 2.0))
        self.assertEqual(manager_view["complaints"], 1)
        self.assertEqual(manager_view["by_employee"][0]["complaints"], 1)
        admin_view = self.dashboard(self.admin_client).json()["data"]["dashboard"]["satisfaction"]
        self.assertEqual((admin_view["complaints"], admin_view["complaints_against_managers"]), (2, 1))

    def test_2a_no_data_gives_zero_counts_and_no_averages(self):
        old = (timezone.localdate() - timedelta(days=200)).isoformat()
        data = self.dashboard(date_from=old, date_to=old).json()["data"]["dashboard"]
        self.assertEqual(data["requests"]["total"], 0)
        self.assertIsNone(data["processing_time"]["avg_hours"])
        self.assertIsNone(data["satisfaction"]["avg_service_score"])

    def test_4a_an_invalid_period_is_refused(self):
        today = timezone.localdate()
        for params in (
            {"date_from": today.isoformat(), "date_to": (today - timedelta(days=3)).isoformat()},
            {"date_to": (today + timedelta(days=1)).isoformat()},
        ):
            response = self.dashboard(**params)
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertEqual(error_code(response), "invalid_period")

    def test_4b_another_department_or_its_service_or_employee_is_refused_and_recorded(self):
        for params in (
            {"department": self.other_department.id},
            {"service": self.other_service.id},
            {"employee": self.other_employee.id},
        ):
            response = self.dashboard(**params)
            self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
            self.assertEqual(error_code(response), "outside_scope")
        self.assertEqual(self.unauthorized().count(), 3)

    def test_a_service_or_employee_of_the_department_narrows_the_indicators(self):
        data = self.dashboard(employee=self.colleague.id).json()["data"]["dashboard"]
        self.assertEqual(data["requests"]["total"], 1)
        self.assertEqual([row["employee_name"] for row in data["productivity"]], ["Omar Khatib"])

    def test_employees_and_citizens_have_no_access(self):
        for user in (self.employee, self.citizen):
            response = self.dashboard(logged_in_client(user))
            self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)


class StalledRequestsTests(ReportsTestCase):
    """UC-61 View Stalled Requests."""

    def test_overdue_or_too_long_in_one_status_ordered_by_delay(self):
        now = timezone.now()
        Request.objects.filter(id=self.open.id).update(due_at=now - timedelta(days=3))
        waiting = make_request(self.service, self.citizen, assigned_to=self.employee)
        Request.objects.filter(id=waiting.id).update(due_at=now + timedelta(days=5))
        RequestStatusChange.objects.filter(request=waiting).update(created_at=now - timedelta(days=10))
        fresh = make_request(self.service, self.citizen, assigned_to=self.employee)
        Request.objects.filter(id=fresh.id).update(due_at=now + timedelta(days=5))

        response = self.manager_client.get(reverse("reports-stalled"))
        rows = response.json()["data"]["stalled"]
        self.assertEqual([row["request_id"] for row in rows], [waiting.id, self.open.id])
        self.assertEqual(rows[0]["days_in_status"], 10)
        self.assertEqual((rows[1]["days_overdue"], rows[1]["employee_name"]), (3, "Omar Khatib"))
        self.assertEqual(response.json()["data"]["limit_days"], 7)

    def test_2a_no_stalled_requests(self):
        Request.objects.filter(id=self.open.id).update(due_at=timezone.now() + timedelta(days=2))
        self.assertEqual(self.manager_client.get(reverse("reports-stalled")).json()["data"]["stalled"], [])


class CenterDashboardTests(ReportsTestCase):
    """UC-62 View Center Dashboard."""

    def test_the_center_compares_departments_with_the_number_of_requests_behind_each_value(self):
        data = self.dashboard(self.admin_client).json()["data"]["dashboard"]
        self.assertEqual(data["requests"]["total"], 4)
        rows = {row["department_name"]: row for row in data["departments"]}
        self.assertEqual((rows["Civil Registry"]["requests"], rows["Civil Registry"]["avg_hours"]), (3, 6.0))
        self.assertEqual((rows["Traffic"]["timed_requests"], rows["Traffic"]["avg_hours"]), (1, 30.0))

    def test_selecting_a_department_recalculates_for_it(self):
        data = self.dashboard(self.admin_client, department=self.other_department.id).json()["data"]["dashboard"]
        self.assertEqual(data["requests"]["total"], 1)
        self.assertIsNone(data["departments"])

    def test_an_unknown_department_is_a_validation_error(self):
        response = self.dashboard(self.admin_client, department=99999)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)


class RevenueTests(ReportsTestCase):
    """UC-63 View Revenue Statistics."""

    def setUp(self):
        super().setUp()
        pay(self.fast, 10)
        pay(self.slow, 6, refunded=True)
        pay(self.elsewhere, 25)

    def test_the_manager_sees_paid_refunded_and_net_of_the_department_as_test_amounts(self):
        revenue = self.manager_client.get(reverse("reports-revenue")).json()["data"]["revenue"]
        self.assertEqual((revenue["gross"], revenue["refunded"], revenue["net"]), (16, 6, 10))
        self.assertEqual((revenue["currency"], revenue["is_test_mode"]), ("SYP", True))
        self.assertEqual(revenue["by_service"][0]["service_name"], "Family Statement")
        self.assertEqual(len(revenue["by_day"]), 1)

    def test_the_administrator_sees_every_department(self):
        revenue = self.admin_client.get(reverse("reports-revenue")).json()["data"]["revenue"]
        self.assertEqual(revenue["net"], 35)
        self.assertEqual(len(revenue["by_department"]), 2)

    def test_2b_no_payments_in_the_period(self):
        old = (timezone.localdate() - timedelta(days=200)).isoformat()
        revenue = self.manager_client.get(reverse("reports-revenue"), {"date_from": old, "date_to": old}).json()
        self.assertEqual(revenue["data"]["revenue"]["gross"], 0)


class FilterReportsTests(ReportsTestCase):
    """UC-64 Filter Reports."""

    def run_report(self, report_type, client=None, **params):
        return (client or self.manager_client).get(reverse("reports-run"), {"type": report_type, **params})

    def test_the_filters_offered_follow_the_role(self):
        manager = self.manager_client.get(reverse("reports-filters")).json()["data"]["options"]
        self.assertIsNone(manager["departments"])
        self.assertEqual([s["name"] for s in manager["services"]], ["Family Statement"])
        self.assertEqual({e["name"] for e in manager["employees"]}, {"Samer Haddad", "Omar Khatib"})
        admin = self.admin_client.get(reverse("reports-filters")).json()["data"]["options"]
        self.assertEqual(len(admin["departments"]), 2)

    def test_every_report_type_returns_columns_rows_and_totals(self):
        Rating.objects.create(
            request=self.fast,
            citizen=self.citizen,
            employee=self.employee,
            service=self.service,
            service_score=5,
            employee_score=5,
        )
        pay(self.fast, 10)
        expected_rows = {"REQUESTS": 3, "PROCESSING_TIME": 2, "PRODUCTIVITY": 2, "SATISFACTION": 1, "REVENUE": 1}
        for report_type, count in expected_rows.items():
            response = self.run_report(report_type)
            self.assertEqual(response.status_code, status.HTTP_200_OK, report_type)
            report = response.json()["data"]["report"]
            self.assertEqual(len(report["rows"]), count, report_type)
            self.assertTrue(report["columns"] and report["totals"], report_type)
            # Every label is there in both languages, for the English interface (NFR-USE-01).
            for text in [report["title_en"], *(x["label_en"] for x in report["columns"] + report["totals"])]:
                self.assertRegex(text, r"^[A-Za-z][A-Za-z ()]+$")
            for column in ("service_name", "department_name"):
                if column in {x["key"] for x in report["columns"]}:
                    self.assertIn(f"{column}_en", report["rows"][0], report_type)
            self.assertEqual(report["filters"]["department"], self.department.id)

    def test_the_employee_filter_narrows_the_rows(self):
        report = self.run_report("REQUESTS", employee=self.colleague.id).json()["data"]["report"]
        self.assertEqual(len(report["rows"]), 1)

    def test_4a_invalid_period_4b_empty_4c_outside_scope(self):
        future = (timezone.localdate() + timedelta(days=2)).isoformat()
        self.assertEqual(error_code(self.run_report("REQUESTS", date_to=future)), "invalid_period")
        old = (timezone.localdate() - timedelta(days=200)).isoformat()
        empty = self.run_report("REQUESTS", date_from=old, date_to=old).json()["data"]["report"]
        self.assertEqual(empty["rows"], [])
        response = self.run_report("REQUESTS", service=self.other_service.id)
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(self.unauthorized().exists())

    def test_an_unknown_report_type_is_refused(self):
        self.assertEqual(self.run_report("SECRETS").status_code, status.HTTP_400_BAD_REQUEST)


class ExportReportTests(ReportsTestCase):
    """UC-65 Export Report."""

    def export(self, file_format, report_type="REQUESTS", **params):
        return self.manager_client.get(
            reverse("reports-export"), {"type": report_type, "file_format": file_format, **params}
        )

    def test_excel_file_with_the_report_and_the_export_recorded(self):
        response = self.export("xlsx")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("spreadsheetml", response["Content-Type"])
        self.assertIn("attachment;", response["Content-Disposition"])
        self.assertTrue(response.content.startswith(b"PK"))
        entry = ActivityLog.objects.get(action=ActivityLog.ACTION_REPORT_EXPORTED)
        self.assertEqual((entry.new_value["format"], entry.new_value["rows"]), ("xlsx", 3))
        self.assertEqual(entry.department_id, self.department.id)

    def test_pdf_file(self):
        response = self.export("pdf", report_type="PRODUCTIVITY")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response["Content-Type"], "application/pdf")
        self.assertTrue(response.content.startswith(b"%PDF"))

    def test_2a_nothing_to_export(self):
        old = (timezone.localdate() - timedelta(days=200)).isoformat()
        response = self.export("xlsx", date_from=old, date_to=old)
        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(error_code(response), "report_empty")

    def test_2b_a_file_that_cannot_be_generated_is_reported_and_recorded(self):
        with patch("apps.reports.clients.PdfWriter.write", side_effect=ReportFileError("no font")):
            response = self.export("pdf")
        self.assertEqual(response.status_code, status.HTTP_502_BAD_GATEWAY)
        self.assertEqual(error_code(response), "report_export_failed")
        self.assertTrue(ActivityLog.objects.filter(action=ActivityLog.ACTION_REPORT_EXPORT_FAILED).exists())

    def test_the_export_uses_the_managers_scope(self):
        response = self.export("xlsx", department=self.other_department.id)
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)


class TrendsTests(ReportsTestCase):
    """The line charts: the same indicators as the cards, per day, week or month."""

    def trends(self, client=None, **params):
        return (client or self.manager_client).get(reverse("reports-trends"), params)

    def test_points_add_up_to_the_dashboard_and_stay_in_the_department(self):
        pay(self.fast, 12)
        pay(self.slow, 7, refunded=True)
        pay(self.elsewhere, 100)
        response = self.trends()
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        trends = response.json()["data"]["trends"]
        self.assertEqual(trends["interval"], "day")
        self.assertEqual(len(trends["points"]), 30)
        dashboard = self.dashboard().json()["data"]["dashboard"]
        self.assertEqual(trends["totals"]["submitted"], dashboard["requests"]["total"])
        self.assertEqual(trends["totals"]["completed"], 2)
        self.assertEqual(trends["totals"]["gross"], 19)
        self.assertEqual(trends["totals"]["net"], 12)
        yesterday = (timezone.localdate() - timedelta(days=1)).isoformat()
        point = next(p for p in trends["points"] if p["start"] == yesterday)
        self.assertEqual(point["completed"], 2)
        self.assertEqual(point["avg_hours"], 6.0)
        self.assertEqual(trends["totals"]["avg_hours"], dashboard["processing_time"]["avg_hours"])

    def test_interval_from_the_period_or_chosen(self):
        today = timezone.localdate()
        long = {"date_from": (today - timedelta(days=200)).isoformat(), "date_to": today.isoformat()}
        self.assertEqual(self.trends(**long).json()["data"]["trends"]["interval"], "week")
        monthly = self.trends(**long, interval="month").json()["data"]["trends"]
        self.assertEqual(monthly["interval"], "month")
        self.assertTrue(all(p["start"].endswith("-01") for p in monthly["points"]))
        self.assertEqual(monthly["totals"]["completed"], 2)

    def test_admin_sees_the_center_and_others_are_refused(self):
        totals = self.trends(self.admin_client).json()["data"]["trends"]["totals"]
        self.assertEqual(totals["completed"], 3)
        self.assertEqual(self.trends(interval="year").status_code, status.HTTP_400_BAD_REQUEST)
        outside = self.trends(department=self.other_department.id)
        self.assertEqual(outside.status_code, status.HTTP_403_FORBIDDEN)
        employee = logged_in_client(self.employee).get(reverse("reports-trends"))
        self.assertEqual(employee.status_code, status.HTTP_403_FORBIDDEN)


class DemoHistoryCommandTests(ReportsTestCase):
    """seed_demo_history: closed requests over the past days for the line charts, removable."""

    def test_creates_a_closed_history_and_removes_it(self):
        from django.core.management import call_command

        before = Request.objects.count()
        call_command("seed_demo_history", days=40, per_day=3, stdout=io.StringIO())
        history = Request.objects.filter(form_data__demo_history=True)
        self.assertGreater(history.count(), 20)
        self.assertFalse(history.exclude(status__in=[Request.STATUS_COMPLETED, Request.STATUS_REJECTED]).exists())
        self.assertTrue(Rating.objects.filter(request__in=history).exists())
        totals = self.trends_totals()
        self.assertGreater(totals["submitted"], 10)
        call_command("seed_demo_history", reset=True, stdout=io.StringIO())
        self.assertEqual(Request.objects.count(), before)

    def trends_totals(self):
        today = timezone.localdate()
        params = {"date_from": (today - timedelta(days=60)).isoformat(), "date_to": today.isoformat()}
        return self.admin_client.get(reverse("reports-trends"), params).json()["data"]["trends"]["totals"]

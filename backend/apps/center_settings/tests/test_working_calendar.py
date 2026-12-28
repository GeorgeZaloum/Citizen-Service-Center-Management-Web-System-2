from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from django.test import SimpleTestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from apps.accounts.tests.helpers import error_code, logged_in_client, make_department, make_user
from apps.audit.models import ActivityLog
from apps.center_settings.models import CalendarEntry
from apps.center_settings.selectors import calendar_overrides
from apps.requests.models import Request
from apps.requests.tests.helpers import make_request
from apps.services.tests.helpers import make_service
from shared.constants import ROLE_CITIZEN, ROLE_DEPT_MANAGER, ROLE_SYSTEM_ADMIN
from shared.utils import WorkSchedule, format_working_duration, format_working_duration_en

DAMASCUS = ZoneInfo("Asia/Damascus")


def at(day, hour, minute=0):
    return datetime(day.year, day.month, day.day, hour, minute, tzinfo=DAMASCUS)


def schedule(overrides=None):
    """Sunday – Thursday, 08:00 – 15:00 (420 minutes), Friday and Saturday off."""
    return WorkSchedule(
        work_start=time(8, 0),
        work_end=time(15, 0),
        weekend={4, 5},
        overrides_for_year=lambda year: overrides or {},
        tz=DAMASCUS,
    )


SUNDAY = date(2026, 11, 1)
THURSDAY = date(2026, 11, 5)


class WorkScheduleTests(SimpleTestCase):
    """The working-time arithmetic behind every due date (the professor's note on accuracy)."""

    def test_a_working_day_is_the_working_hours_only(self):
        self.assertEqual(schedule().daily_minutes, 420)
        self.assertEqual(schedule().add_working_days(at(SUNDAY, 8), 1), at(SUNDAY, 15))
        self.assertEqual(schedule().add_working_days(at(SUNDAY, 10), 1), at(SUNDAY + timedelta(days=1), 10))

    def test_weekends_are_skipped(self):
        self.assertEqual(schedule().add_working_days(at(SUNDAY, 9), 3), at(SUNDAY + timedelta(days=3), 9))
        # Thursday 09:00 + 1 working day = Sunday 09:00, Friday and Saturday do not count.
        self.assertEqual(schedule().add_working_days(at(THURSDAY, 9), 1), at(THURSDAY + timedelta(days=3), 9))

    def test_after_hours_the_clock_starts_the_next_working_morning(self):
        evening = at(THURSDAY, 20)
        self.assertEqual(schedule().add_working_days(evening, 1), at(THURSDAY + timedelta(days=3), 15))
        early = at(SUNDAY, 6)
        self.assertEqual(schedule().add_working_minutes(early, 60), at(SUNDAY, 9))

    def test_holidays_are_skipped_and_an_exceptional_working_day_counts(self):
        monday, tuesday = SUNDAY + timedelta(days=1), SUNDAY + timedelta(days=2)
        friday = THURSDAY + timedelta(days=1)
        with_eid = schedule({monday: False, tuesday: False})
        self.assertEqual(with_eid.add_working_days(at(SUNDAY, 15), 1), at(SUNDAY + timedelta(days=3), 15))
        with_compensation = schedule({friday: True})
        self.assertEqual(with_compensation.add_working_days(at(THURSDAY, 15), 1), at(friday, 15))

    def test_working_minutes_between_ignore_nights_weekends_and_holidays(self):
        self.assertEqual(schedule().working_minutes_between(at(THURSDAY, 14), at(THURSDAY + timedelta(days=3), 9)), 120)
        self.assertEqual(schedule().working_minutes_between(at(SUNDAY, 9), at(SUNDAY, 8)), -60)
        monday = SUNDAY + timedelta(days=1)
        self.assertEqual(
            schedule({monday: False}).working_minutes_between(at(SUNDAY, 8), at(monday + timedelta(days=1), 8)), 420
        )

    def test_end_of_working_day_moves_off_a_day_off(self):
        self.assertEqual(
            schedule().end_of_working_day(THURSDAY + timedelta(days=1)), at(SUNDAY + timedelta(days=7), 15)
        )

    def test_durations_read_in_arabic(self):
        self.assertEqual(format_working_duration(0, 420), "أقل من دقيقة")
        self.assertEqual(format_working_duration(420 * 2 + 180, 420), "يوما عمل و3 ساعات")
        self.assertEqual(format_working_duration(60, 420), "ساعة")
        self.assertEqual(format_working_duration_en(420 * 2 + 60, 420), "2 working days, 1 hour")
        self.assertEqual(format_working_duration_en(0, 420), "less than a minute")


class CalendarEntryTests(APITestCase):
    """The System Administrator's calendar of holidays and exceptional working days."""

    def setUp(self):
        self.admin = make_user(ROLE_SYSTEM_ADMIN)
        self.client = logged_in_client(self.admin)
        self.url = reverse("calendar-entries")

    def add(self, **data):
        payload = {"name": "Eid al-Fitr", "start_date": "2027-03-10", "end_date": "2027-03-12", **data}
        return self.client.post(self.url, payload, format="json")

    def test_adding_a_holiday_is_recorded_and_shows_in_the_month(self):
        response = self.add()
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.json()["data"]["entry"]["days"], 3)
        self.assertTrue(ActivityLog.objects.filter(action=ActivityLog.ACTION_CALENDAR_ENTRY_CREATED).exists())
        month = APIClient().get(reverse("calendar-month"), {"year": 2027, "month": 3}).json()["data"]["calendar"]
        kinds = {day["date"]: day["kind"] for day in month["days"]}
        self.assertEqual(kinds["2027-03-10"], "HOLIDAY")
        self.assertEqual(kinds["2027-03-12"], "HOLIDAY")  # a Friday that is a holiday as well
        self.assertEqual(kinds["2027-03-13"], "WEEKEND")
        self.assertEqual(kinds["2027-03-14"], "WORKING")

    def test_a_yearly_holiday_comes_back_every_year(self):
        self.add(name="Evacuation Day", start_date="2026-04-17", end_date="2026-04-17", repeats_yearly=True)
        self.assertFalse(calendar_overrides(2030)[date(2030, 4, 17)])

    def test_an_exceptional_working_day_wins_over_a_holiday(self):
        self.add()
        self.add(name="Compensation", entry_type="WORKDAY", start_date="2027-03-11", end_date="2027-03-11")
        overrides = calendar_overrides(2027)
        self.assertEqual((overrides[date(2027, 3, 10)], overrides[date(2027, 3, 11)]), (False, True))

    def test_invalid_entries_are_refused_together(self):
        response = self.add(name="x", start_date="2027-03-10", end_date="2027-03-01")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertLessEqual({"name", "end_date"}, set(response.json()["error"]["details"]))
        too_long = self.add(start_date="2027-01-01", end_date="2027-03-01")
        self.assertIn("end_date", too_long.json()["error"]["details"])

    def test_only_the_administrator_changes_the_calendar_and_everyone_reads_it(self):
        manager = logged_in_client(make_user(ROLE_DEPT_MANAGER, department=make_department()))
        response = manager.post(self.url, {"name": "Holiday", "start_date": "2027-01-01"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(APIClient().get(self.url).status_code, status.HTTP_200_OK)

    def test_the_entries_table_filters_by_its_columns(self):
        self.add()
        self.add(name="Labour Day", start_date="2027-05-01", end_date="2027-05-01", repeats_yearly=True)
        data = self.client.get(self.url, {"repeats_yearly": "true"}).json()
        self.assertEqual([entry["name"] for entry in data["data"]["entries"]], ["Labour Day"])
        self.assertIn("columns", data["meta"]["filters"])
        by_month = self.client.get(self.url, {"start_date_from": "2027-03-01", "start_date_to": "2027-03-31"}).json()
        self.assertEqual(len(by_month["data"]["entries"]), 1)

    def test_expected_date_counts_working_days(self):
        start = at(THURSDAY, 9).isoformat()
        response = APIClient().get(reverse("calendar-expected-date"), {"days": 1, "start": start})
        expected = response.json()["data"]["expected"]
        self.assertEqual(timezone.localtime(datetime.fromisoformat(expected["due_at"])).date(), date(2026, 11, 8))
        self.assertEqual(expected["calendar_days"], 3)


class DueDatesFollowTheCalendarTests(APITestCase):
    """A holiday announced after submission gives its days back to the open requests."""

    def setUp(self):
        self.admin = make_user(ROLE_SYSTEM_ADMIN)
        department = make_department()
        self.service = make_service(department, completion_days=3)
        self.request = make_request(self.service, make_user(ROLE_CITIZEN), status=Request.STATUS_NEW)

    def test_a_new_holiday_moves_the_due_date_of_open_requests(self):
        before = self.request.due_at
        self.assertIsNotNone(before)
        first_day = timezone.localtime(timezone.now()).date() + timedelta(days=1)
        response = logged_in_client(self.admin).post(
            reverse("calendar-entries"),
            {
                "name": "Emergency holiday",
                "start_date": first_day.isoformat(),
                "end_date": (first_day + timedelta(days=6)).isoformat(),
            },
            format="json",
        )
        self.assertEqual(response.json()["data"]["requests_rescheduled"], 1)
        self.request.refresh_from_db()
        self.assertGreater(self.request.due_at, before)
        self.assertTrue(ActivityLog.objects.filter(action=ActivityLog.ACTION_REQUEST_DEADLINES_RECALCULATED).exists())

    def test_changing_the_weekend_moves_them_too(self):
        before = self.request.due_at
        data = {
            "name": "Center",
            "address": "Main Street",
            "contact_phones": "011",
            "work_start": "08:00",
            "work_end": "15:00",
            "weekend_days": [0, 1, 2],
        }
        with self.captureOnCommitCallbacks(execute=True):
            logged_in_client(self.admin).put(reverse("center-settings"), data, format="json")
        self.request.refresh_from_db()
        self.assertNotEqual(self.request.due_at, before)

    def test_more_than_three_days_off_are_refused(self):
        data = {
            "name": "Center",
            "address": "Main Street",
            "contact_phones": "011",
            "work_start": "08:00",
            "work_end": "15:00",
            "weekend_days": [0, 1, 2, 3],
        }
        response = logged_in_client(self.admin).put(reverse("center-settings"), data, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(error_code(response), "validation_error")


class EntryCountTests(APITestCase):
    def test_a_single_day_defaults_its_last_day(self):
        client = logged_in_client(make_user(ROLE_SYSTEM_ADMIN))
        response = client.post(reverse("calendar-entries"), {"name": "Martyrs' Day", "start_date": "2027-05-06"})
        self.assertEqual(response.json()["data"]["entry"]["end_date"], "2027-05-06")
        self.assertEqual(CalendarEntry.objects.count(), 1)

import shutil
import tempfile
import zipfile
from datetime import datetime, time, timedelta
from pathlib import Path
from unittest.mock import patch

from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.tests.helpers import error_code, logged_in_client, make_department, make_user
from apps.archive.models import ArchivedRequest, MonthlyArchive
from apps.archive.services import MonthlyArchiveService
from apps.archive.services.monthly_archive_service import (
    REASON_BUSY,
    REASON_OUTSIDE_WINDOW,
    REASON_WORKING_DAY,
    month_start,
)
from apps.audit.models import ActivityLog
from apps.notifications.models import Notification
from apps.requests.models import Request
from apps.requests.services import RequestService
from apps.services.tests.helpers import make_service
from shared.constants import ROLE_CITIZEN, ROLE_DEPT_MANAGER, ROLE_SYSTEM_ADMIN

SERVICE = "apps.archive.services.monthly_archive_service"


def next_weekday(weekday, hour):
    """The next given weekday (Monday 0) at `hour`, at least a day ahead, in the center's time zone."""
    day = timezone.localdate() + timedelta(days=1)
    while day.weekday() != weekday:
        day += timedelta(days=1)
    return timezone.make_aware(datetime.combine(day, time(hour, 0)))


def previous_month(months=1):
    period = month_start(timezone.localdate())
    for _ in range(months):
        period = month_start(period - timedelta(days=1))
    return period


class MonthlyArchiveTestCase(APITestCase):
    def setUp(self):
        self.media = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.media, ignore_errors=True)
        override = override_settings(MEDIA_ROOT=self.media)
        override.enable()
        self.addCleanup(override.disable)
        self.admin = make_user(ROLE_SYSTEM_ADMIN)
        department = make_department()
        self.service = make_service(department)
        self.citizen = make_user(ROLE_CITIZEN)

    def submit_in(self, period, *, closed=False):
        moment = timezone.make_aware(datetime.combine(period.replace(day=3), time(10, 0)))
        field_id = str(self.service.fields.first().id)
        request = RequestService.create_request(
            citizen=self.citizen, service=self.service, form_data={field_id: "x"}, submitted_at=moment
        )
        Request.objects.filter(id=request.id).update(created_at=moment)
        if closed:
            Request.objects.filter(id=request.id).update(status=Request.STATUS_COMPLETED, closed_at=moment)
        return request


class RestWindowTests(MonthlyArchiveTestCase):
    """The professor's note 1: only on a day off, in the quiet hours, while the system rests."""

    def test_a_working_day_is_never_a_rest_window(self):
        self.assertEqual(MonthlyArchiveService.rest_check(next_weekday(2, 2)), (False, REASON_WORKING_DAY))

    def test_a_day_off_outside_the_quiet_hours_waits(self):
        self.assertEqual(MonthlyArchiveService.rest_check(next_weekday(4, 12)), (False, REASON_OUTSIDE_WINDOW))

    def test_a_day_off_at_night_with_an_idle_system_may_run(self):
        self.assertEqual(MonthlyArchiveService.rest_check(next_weekday(4, 2)), (True, ""))

    def test_a_busy_system_waits_even_in_the_window(self):
        with patch(f"{SERVICE}.recent_user_actions", return_value=10):
            self.assertEqual(MonthlyArchiveService.rest_check(next_weekday(4, 2)), (False, REASON_BUSY))

    def test_the_next_window_is_a_day_off_at_the_quiet_hour(self):
        window = timezone.localtime(MonthlyArchiveService.next_window())
        self.assertIn(window.weekday(), (4, 5))
        self.assertLess(window.time(), time(5, 0))

    def test_outside_the_window_the_scheduled_run_does_nothing(self):
        self.submit_in(previous_month())
        with patch(f"{SERVICE}.MonthlyArchiveService.rest_check", return_value=(False, REASON_WORKING_DAY)):
            result = MonthlyArchiveService.run_scheduled()
        self.assertEqual((result["ran"], MonthlyArchive.objects.count()), (False, 0))


class PackageTests(MonthlyArchiveTestCase):
    def test_the_scheduled_run_archives_every_finished_month_oldest_first_as_a_chain(self):
        self.submit_in(previous_month(2))
        self.submit_in(previous_month(1), closed=True)
        with (
            patch(f"{SERVICE}.MonthlyArchiveService.rest_check", return_value=(True, "")),
            self.captureOnCommitCallbacks(execute=True),
        ):
            result = MonthlyArchiveService.run_scheduled()
        older, newer = sorted(result["archives"], key=lambda archive: archive.period)
        self.assertEqual((older.status, newer.status), (MonthlyArchive.STATUS_COMPLETED,) * 2)
        self.assertEqual(newer.previous_sha256, older.sha256)
        self.assertEqual(older.counts["requests"], 1)
        # The closed request that had no frozen record was added to the closed-request archive first.
        self.assertEqual(ArchivedRequest.objects.count(), 1)
        self.assertTrue(Notification.objects.filter(event=Notification.EVENT_MONTHLY_ARCHIVE_DONE).exists())
        with zipfile.ZipFile(Path(self.media) / newer.package.name) as package:
            self.assertIn("manifest.json", package.namelist())
            self.assertIn("activity_logs.jsonl", package.namelist())

    def test_verification_detects_a_changed_package(self):
        self.submit_in(previous_month())
        archive = MonthlyArchiveService.run_manual(actor=self.admin, period=previous_month())
        self.assertTrue(MonthlyArchiveService.verify(actor=self.admin, archive=archive)["valid"])
        path = Path(self.media) / archive.package.name
        path.write_bytes(path.read_bytes() + b"tampered")
        result = MonthlyArchiveService.verify(actor=self.admin, archive=archive)
        self.assertFalse(result["valid"])
        self.assertFalse(result["checks"]["package_hash"])

    def test_a_package_is_never_rewritten_and_the_current_month_cannot_be_archived(self):
        self.submit_in(previous_month())
        client = logged_in_client(self.admin)
        url = reverse("monthly-archive-run")
        first = client.post(url, {"period": previous_month().isoformat()}, format="json")
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(first.json()["data"]["archive"]["trigger"], "MANUAL")
        again = client.post(url, {"period": previous_month().isoformat()}, format="json")
        self.assertEqual(error_code(again), "month_already_archived")
        current = client.post(url, {"period": timezone.localdate().isoformat()}, format="json")
        self.assertEqual(current.status_code, status.HTTP_400_BAD_REQUEST)


class MonthlyArchiveApiTests(MonthlyArchiveTestCase):
    def setUp(self):
        super().setUp()
        self.submit_in(previous_month())
        self.archive = MonthlyArchiveService.run_manual(actor=self.admin, period=previous_month())
        self.client = logged_in_client(self.admin)

    def test_list_filter_download_and_verify_are_recorded(self):
        rows = self.client.get(reverse("monthly-archive-list"), {"status": "COMPLETED"}).json()["data"]["archives"]
        self.assertEqual(len(rows), 1)
        download = self.client.get(reverse("monthly-archive-download", args=[self.archive.id]))
        self.assertEqual(download.status_code, status.HTTP_200_OK)
        self.assertEqual(download["Content-Type"], "application/zip")
        verified = self.client.post(reverse("monthly-archive-verify", args=[self.archive.id])).json()
        self.assertTrue(verified["data"]["verification"]["valid"])
        actions = set(ActivityLog.objects.values_list("action", flat=True))
        self.assertLessEqual(
            {
                ActivityLog.ACTION_MONTHLY_ARCHIVE_COMPLETED,
                ActivityLog.ACTION_MONTHLY_ARCHIVE_DOWNLOADED,
                ActivityLog.ACTION_MONTHLY_ARCHIVE_VERIFIED,
            },
            actions,
        )

    def test_the_schedule_shows_the_next_window_and_the_policy_is_editable(self):
        schedule = self.client.get(reverse("monthly-archive-schedule")).json()["data"]["schedule"]
        self.assertIsNotNone(schedule["next_window"])
        policy = {
            "enabled": True,
            "quiet_start": "02:00",
            "quiet_end": "04:00",
            "idle_minutes": 60,
            "max_recent_actions": 0,
        }
        response = self.client.put(reverse("monthly-archive-schedule"), policy, format="json")
        self.assertEqual(response.json()["data"]["schedule"]["policy"]["quiet_start"], "02:00")
        wrong = self.client.put(reverse("monthly-archive-schedule"), {**policy, "quiet_end": "01:00"}, format="json")
        self.assertEqual(wrong.status_code, status.HTTP_400_BAD_REQUEST)

    def test_only_the_administrator(self):
        manager = logged_in_client(make_user(ROLE_DEPT_MANAGER, department=make_department()))
        self.assertEqual(manager.get(reverse("monthly-archive-list")).status_code, status.HTTP_403_FORBIDDEN)

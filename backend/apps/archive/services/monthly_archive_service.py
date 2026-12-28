from datetime import date, datetime, timedelta
from pathlib import Path

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.archive.clients import PackageError, PackageWriter, sha256_of_file
from apps.archive.models import MonthlyArchive
from apps.archive.repositories import MonthlyArchiveRepository
from apps.archive.selectors import (
    closed_requests_missing_from_archive,
    completed_archive,
    first_activity_date,
    month_datasets,
    previous_completed_archive,
    recent_user_actions,
)
from apps.audit.models import ActivityLog
from apps.audit.services import AuditService
from apps.center_settings.services import WorkingCalendarService
from apps.notifications.models import Notification
from apps.notifications.selectors import active_system_admins
from apps.notifications.services import NotificationService
from shared.exceptions import BusinessRuleViolation, ValidationFailed

from .archive_policy_service import ArchivePolicyService
from .archive_service import ArchiveService

MAX_MONTHS_PER_RUN = 24
LOOKAHEAD_DAYS = 62

REASON_DISABLED = "disabled"
REASON_WORKING_DAY = "working_day"
REASON_OUTSIDE_WINDOW = "outside_quiet_window"
REASON_BUSY = "system_busy"
REASON_NOTHING_DUE = "nothing_due"


def month_start(day: date) -> date:
    return day.replace(day=1)


def next_month(day: date) -> date:
    return (day.replace(day=28) + timedelta(days=4)).replace(day=1)


class MonthlyArchiveService:
    """The automatic monthly archive (the professor's note 1).

    Every month is packaged once, automatically, at rest: on the first weekly day off or official
    holiday after the month ends, inside the quiet window of the night (01:00 – 05:00 by default) and
    only while nobody is using the system. The scheduler (run_scheduled_jobs) calls `run_scheduled` often;
    it does nothing outside that window. The System Administrator may also start a month by hand.
    Before packaging, any closed request that is missing from the closed-request archive is added.
    """

    # ------------------------------------------------------------------ when
    @staticmethod
    def rest_check(now=None) -> tuple[bool, str]:
        """(may run now, reason if not)."""
        now = timezone.localtime(now or timezone.now())
        policy = ArchivePolicyService.current()
        if not policy.enabled:
            return False, REASON_DISABLED
        if WorkingCalendarService.schedule().is_working_day(now.date()):
            return False, REASON_WORKING_DAY
        if not policy.quiet_start <= now.time() < policy.quiet_end:
            return False, REASON_OUTSIDE_WINDOW
        if recent_user_actions(now - timedelta(minutes=policy.idle_minutes)) > policy.max_recent_actions:
            return False, REASON_BUSY
        return True, ""

    @staticmethod
    def next_window(now=None):
        """The start of the next rest window (a day off, at the quiet hour), or None within two months."""
        now = timezone.localtime(now or timezone.now())
        policy = ArchivePolicyService.current()
        schedule = WorkingCalendarService.schedule()
        for offset in range(LOOKAHEAD_DAYS):
            day = now.date() + timedelta(days=offset)
            if schedule.is_working_day(day):
                continue
            opens = datetime.combine(day, policy.quiet_start, tzinfo=now.tzinfo)
            closes = datetime.combine(day, policy.quiet_end, tzinfo=now.tzinfo)
            if closes > now:
                return max(opens, now)
        return None

    @staticmethod
    def pending_periods(today=None) -> list[date]:
        """Every finished month without a completed package, oldest first."""
        today = today or timezone.localdate()
        first = first_activity_date()
        if first is None:
            return []
        period = month_start(timezone.localtime(first).date())
        last = month_start(today)
        pending = []
        while period < last and len(pending) < MAX_MONTHS_PER_RUN:
            if completed_archive(period) is None:
                pending.append(period)
            period = next_month(period)
        return pending

    # ------------------------------------------------------------------ run
    @staticmethod
    def run_scheduled(now=None) -> dict:
        allowed, reason = MonthlyArchiveService.rest_check(now)
        if not allowed:
            return {"ran": False, "reason": reason, "archives": []}
        periods = MonthlyArchiveService.pending_periods()
        if not periods:
            return {"ran": False, "reason": REASON_NOTHING_DUE, "archives": []}
        archives = [
            MonthlyArchiveService.build(period=period, trigger=MonthlyArchive.TRIGGER_SCHEDULED) for period in periods
        ]
        return {"ran": True, "reason": "", "archives": archives}

    @staticmethod
    def run_manual(*, actor, period: date, ip=None):
        """The administrator archives a finished month now, outside the rest window (recorded)."""
        period = month_start(period)
        if period >= month_start(timezone.localdate()):
            raise ValidationFailed(details={"period": ["Only a month that has ended can be archived."]})
        if completed_archive(period) is not None:
            raise BusinessRuleViolation(
                "This month is already archived; a package is never rewritten.", code="month_already_archived"
            )
        return MonthlyArchiveService.build(period=period, trigger=MonthlyArchive.TRIGGER_MANUAL, actor=actor, ip=ip)

    @staticmethod
    def build(*, period: date, trigger, actor=None, ip=None):
        archive = MonthlyArchiveService._start(period, trigger, actor)
        if archive is None:
            return None
        try:
            MonthlyArchiveService._sweep_closed_requests()
            result = MonthlyArchiveService._write(archive)
        except (PackageError, OSError) as error:
            return MonthlyArchiveService._fail(archive, str(error), actor, ip)
        return MonthlyArchiveService._complete(archive, result, actor, ip)

    @staticmethod
    def _start(period, trigger, actor):
        """Claim the month: a second run of the same month at the same time finds it RUNNING and stops."""
        now = timezone.now()
        try:
            with transaction.atomic():
                archive, created = MonthlyArchiveRepository.get_or_create_running(
                    period, trigger=trigger, started_by=actor, started_at=now, attempts=1
                )
                if created:
                    return archive
                archive = MonthlyArchiveRepository.lock(period)
                if archive.status != MonthlyArchive.STATUS_FAILED:
                    return None
                return MonthlyArchiveRepository.save(
                    archive,
                    status=MonthlyArchive.STATUS_RUNNING,
                    trigger=trigger,
                    started_by=actor,
                    started_at=now,
                    error="",
                    attempts=archive.attempts + 1,
                )
        except IntegrityError:
            return None

    @staticmethod
    def _sweep_closed_requests():
        for request in closed_requests_missing_from_archive():
            with transaction.atomic():
                ArchiveService.archive_request(request=request)

    @staticmethod
    def _write(archive):
        start = datetime.combine(archive.period, datetime.min.time(), tzinfo=timezone.get_current_timezone())
        end = datetime.combine(next_month(archive.period), datetime.min.time(), tzinfo=start.tzinfo)
        previous = previous_completed_archive(archive.period)
        name = f"csc-archive-{archive.label}.zip"
        relative = f"monthly_archives/{archive.period:%Y}/{name}"
        header = {
            "system": "Citizen Service Center",
            "period": archive.label,
            "from": start,
            "to": end,
            "generated_at": timezone.now(),
            "trigger": archive.trigger,
            "previous_period": previous.label if previous else None,
            "previous_package_sha256": previous.sha256 if previous else None,
        }
        result = PackageWriter.write(
            path=Path(settings.MEDIA_ROOT) / relative, datasets=month_datasets(start, end), header=header
        )
        result["relative"] = relative
        result["previous_sha256"] = previous.sha256 if previous else ""
        return result

    @staticmethod
    def _complete(archive, result, actor, ip):
        counts = {name: entry["records"] for name, entry in result["manifest"]["datasets"].items()}
        total = sum(counts.values())
        with transaction.atomic():
            MonthlyArchiveRepository.save(
                archive,
                status=MonthlyArchive.STATUS_COMPLETED,
                finished_at=timezone.now(),
                counts=counts,
                total_records=total,
                package=result["relative"],
                package_size=result["size"],
                sha256=result["sha256"],
                previous_sha256=result["previous_sha256"],
            )
            AuditService.log(
                action=ActivityLog.ACTION_MONTHLY_ARCHIVE_COMPLETED,
                entity_type="monthly_archive",
                entity_id=archive.id,
                actor=actor,
                new_value={
                    "period": archive.label,
                    "trigger": archive.trigger,
                    "records": total,
                    "sha256": archive.sha256,
                },
                ip=ip,
            )
            NotificationService.notify_people(
                active_system_admins(),
                Notification.EVENT_MONTHLY_ARCHIVE_DONE,
                {"period": archive.label, "items": total},
                email=False,
            )
        return archive

    @staticmethod
    def _fail(archive, reason, actor, ip):
        with transaction.atomic():
            MonthlyArchiveRepository.save(
                archive, status=MonthlyArchive.STATUS_FAILED, finished_at=timezone.now(), error=reason[:500]
            )
            AuditService.log(
                action=ActivityLog.ACTION_MONTHLY_ARCHIVE_FAILED,
                entity_type="monthly_archive",
                entity_id=archive.id,
                actor=actor,
                new_value={"period": archive.label, "reason": reason[:300]},
                ip=ip,
            )
            NotificationService.notify_people(
                active_system_admins(),
                Notification.EVENT_MONTHLY_ARCHIVE_FAILED,
                {"period": archive.label, "reason": reason[:300]},
            )
        return archive

    # ------------------------------------------------------------------ verify and download
    @staticmethod
    def verify(*, actor, archive, ip=None) -> dict:
        """Recompute the package hash, every dataset hash, and the link to the previous package."""
        if archive.status != MonthlyArchive.STATUS_COMPLETED:
            raise BusinessRuleViolation("Only a completed package can be verified.", code="archive_not_completed")
        path = Path(settings.MEDIA_ROOT) / archive.package.name
        checks = {"package_exists": path.exists()}
        if checks["package_exists"]:
            checks["package_hash"] = sha256_of_file(path) == archive.sha256
            try:
                content = PackageWriter.check(path)
                checks["datasets"] = all(content["files"].values())
                checks["manifest_period"] = content["manifest"].get("period") == archive.label
                previous = previous_completed_archive(archive.period)
                checks["chain"] = (content["manifest"].get("previous_package_sha256") or "") == (
                    previous.sha256 if previous else ""
                )
            except PackageError:
                checks["datasets"] = False
        valid = all(value for value in checks.values())
        AuditService.log(
            action=ActivityLog.ACTION_MONTHLY_ARCHIVE_VERIFIED,
            entity_type="monthly_archive",
            entity_id=archive.id,
            actor=actor,
            new_value={"period": archive.label, "valid": valid, "checks": checks},
            ip=ip,
        )
        return {"valid": valid, "checks": checks}

    @staticmethod
    def open_package(*, actor, archive, ip=None):
        if archive.status != MonthlyArchive.STATUS_COMPLETED or not archive.package:
            raise BusinessRuleViolation("The package is not ready.", code="archive_not_completed")
        AuditService.log(
            action=ActivityLog.ACTION_MONTHLY_ARCHIVE_DOWNLOADED,
            entity_type="monthly_archive",
            entity_id=archive.id,
            actor=actor,
            new_value={"period": archive.label},
            ip=ip,
        )
        return archive.package.open("rb"), f"csc-archive-{archive.label}.zip"

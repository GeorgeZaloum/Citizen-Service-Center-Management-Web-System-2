from datetime import timedelta

from django.db import migrations, models

WEEKEND = {4, 5}


def _add_working_days(start, days):
    current = start
    remaining = days
    while remaining > 0:
        current += timedelta(days=1)
        if current.weekday() not in WEEKEND:
            remaining -= 1
    return current


def set_due_dates(apps, schema_editor):
    """Requests submitted before Sprint 4 get the due date of their service version."""
    Request = apps.get_model("requests", "Request")
    for request in Request.objects.filter(submitted_at__isnull=False, due_at__isnull=True).select_related("service_version"):
        days = request.service_version.definition.get("completion_days") or 0
        request.due_at = _add_working_days(request.submitted_at, days)
        request.save(update_fields=["due_at"])


class Migration(migrations.Migration):
    dependencies = [
        ("requests", "0002_drafts_and_uploads"),
    ]

    operations = [
        migrations.AddField(model_name="request", name="due_at", field=models.DateTimeField(blank=True, null=True)),
        migrations.AddField(model_name="request", name="overdue_alerted_at", field=models.DateTimeField(blank=True, null=True)),
        migrations.RunPython(set_due_dates, migrations.RunPython.noop),
    ]

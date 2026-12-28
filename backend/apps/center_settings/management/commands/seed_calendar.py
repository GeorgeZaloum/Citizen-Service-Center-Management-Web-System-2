from datetime import date

from django.core.management.base import BaseCommand

from apps.center_settings.models import CalendarEntry
from apps.translation.services import TranslationService

APPROXIMATE = "تاريخ تقديري: يثبّته مدير النظام وفق البلاغ الرسمي لرئاسة مجلس الوزراء."

# Fixed-date occasions come back every year. Feasts that follow the Hijri calendar, and the Eastern
# Easter, move every year: they are entered per year, with approximate dates the administrator confirms.
ENTRIES = [
    ("رأس السنة الميلادية", date(2027, 1, 1), date(2027, 1, 1), True, ""),
    ("عيد الجلاء", date(2027, 4, 17), date(2027, 4, 17), True, ""),
    ("عيد العمال", date(2027, 5, 1), date(2027, 5, 1), True, ""),
    ("عيد الميلاد المجيد", date(2026, 12, 25), date(2026, 12, 25), True, ""),
    ("عيد الفطر", date(2027, 3, 9), date(2027, 3, 12), False, APPROXIMATE),
    ("عيد الفصح (الغربي)", date(2027, 3, 28), date(2027, 3, 28), False, APPROXIMATE),
    ("عيد الفصح (الشرقي)", date(2027, 5, 2), date(2027, 5, 2), False, APPROXIMATE),
    ("عيد الأضحى", date(2027, 5, 15), date(2027, 5, 19), False, APPROXIMATE),
    ("رأس السنة الهجرية", date(2027, 6, 6), date(2027, 6, 6), False, APPROXIMATE),
    ("المولد النبوي الشريف", date(2027, 8, 15), date(2027, 8, 15), False, APPROXIMATE),
]


class Command(BaseCommand):
    """Demo data: a starting calendar of official holidays. Idempotent (by name and first day)."""

    help = "Add the official holidays of the demo calendar (approximate feast dates, to confirm)."

    def handle(self, *args, **options):
        for name, start, end, yearly, notes in ENTRIES:
            _, created = CalendarEntry.objects.get_or_create(
                name=name,
                start_date=start,
                defaults={
                    "end_date": end,
                    "repeats_yearly": yearly,
                    "notes": notes,
                    "name_en": (TranslationService.translate([name]) or [""])[0],
                },
            )
            self.stdout.write(("created  " if created else "exists   ") + f"{start} {name}")

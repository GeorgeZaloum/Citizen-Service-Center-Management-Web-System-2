from django.core.management.base import BaseCommand

from apps.regions.services import GovernorateSeedService

from ._governorates_data import GOVERNORATES, REGIONS


class Command(BaseCommand):
    """The five regions and the fourteen governorates of the landing page's eagle, with an original Arabic
    article, real landmarks and a freely licensed photo from Wikimedia Commons for each governorate.
    The wing and feather of every governorate are documented in _governorates_data.py."""

    help = "Seed the regions and governorates (idempotent). --reset takes the text and the photos again."

    def add_arguments(self, parser):
        parser.add_argument("--reset", action="store_true", help="Overwrite the text, feathers and photos.")
        parser.add_argument("--no-images", action="store_true", help="Do not download photos.")

    def handle(self, *args, **options):
        report = GovernorateSeedService.seed(
            regions=REGIONS,
            governorates=GOVERNORATES,
            reset=options["reset"],
            with_images=not options["no_images"],
            log=self.stdout.write,
        )
        self.stdout.write(
            f"photos stored: {len(report['images'])}, kept: {len(report['images_kept'])}, "
            f"missing: {len(report['images_missing'])}"
        )
        for missing in report["images_missing"]:
            self.stdout.write(self.style.WARNING(f"no photo for {missing['slug']}: {missing['reason']}"))

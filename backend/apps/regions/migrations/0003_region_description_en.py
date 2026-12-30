from django.db import migrations, models

ENGLISH = {
    "north": (
        "Aleppo and Idlib: plains of olives and pistachios, and old trade routes between the "
        "Mediterranean and Mesopotamia."
    ),
    "south": (
        "Damascus and its countryside, Daraa, As-Suwayda and Quneitra: the capital, the "
        "Hauran plain, Jabal al-Arab and the Golan Heights."
    ),
    "east": (
        "Raqqa, Deir ez-Zor and Al-Hasakah: the Euphrates valley and the Syrian Jazira, with "
        "fields of wheat, cotton and oil."
    ),
    "west": (
        "Latakia and Tartus: the Syrian coast on the Mediterranean and the forested coastal "
        "mountains."
    ),
    "central": (
        "Homs and Hama: the Orontes valley and the Ghab plain, at the heart of the roads "
        "linking the north of the country to its south."
    ),
}


def fill(apps, schema_editor):
    """Until now the descriptions could not be edited, so they are the seed's: their English is known."""
    for region in apps.get_model("regions", "Region").objects.all():
        region.description_en = ENGLISH.get(region.slug, "")
        region.save(update_fields=["description_en"])


class Migration(migrations.Migration):
    dependencies = [("regions", "0002_governorate_article_en_governorate_image_alt_en_and_more")]

    operations = [
        migrations.AddField(
            model_name="region",
            name="description_en",
            field=models.TextField(blank=True, default=""),
        ),
        migrations.RunPython(fill, migrations.RunPython.noop),
    ]

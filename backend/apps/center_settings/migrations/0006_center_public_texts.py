from django.db import migrations, models

OLD_DEFAULT_NAME = "مركز خدمة المواطن"
NAME, NAME_EN = "مركز خدمات المواطنين", "Citizen Service Center"
ABOUT = "معاملات الدولة إلكترونياً: تقديم الطلبات ودفع رسومها ومتابعتها حتى الإنجاز."
ABOUT_EN = "Government transactions online: submit requests, pay their fees and follow them to completion."
ADDRESS = "يحدده مدير النظام من إعدادات المركز"
ADDRESS_EN = "To be set by the System Administrator"


def fill(apps, schema_editor):
    """The public pages showed these texts from the interface itself: from now on they come from this row,
    so visitors keep seeing the same words until the System Administrator changes them."""
    for row in apps.get_model("center_settings", "CenterSettings").objects.all():
        row.name = NAME if row.name == OLD_DEFAULT_NAME else row.name
        row.name_en = NAME_EN if row.name == NAME else ""
        row.address_en = ADDRESS_EN if row.address == ADDRESS else ""
        row.about, row.about_en = ABOUT, ABOUT_EN
        row.save()


class Migration(migrations.Migration):
    dependencies = [("center_settings", "0005_calendarentry_name_en")]

    operations = [
        migrations.AddField(
            model_name="centersettings",
            name="name_en",
            field=models.CharField(blank=True, default="", max_length=200),
        ),
        migrations.AddField(
            model_name="centersettings",
            name="address_en",
            field=models.CharField(blank=True, default="", max_length=350),
        ),
        migrations.AddField(
            model_name="centersettings",
            name="about",
            field=models.CharField(blank=True, default="", help_text="Shown in the public footer.", max_length=400),
        ),
        migrations.AddField(
            model_name="centersettings",
            name="about_en",
            field=models.CharField(blank=True, default="", max_length=500),
        ),
        migrations.RunPython(fill, migrations.RunPython.noop),
    ]

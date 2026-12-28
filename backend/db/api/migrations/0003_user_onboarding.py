from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


def preserve_existing_accounts(apps, schema_editor):
    user_model = apps.get_model(*settings.AUTH_USER_MODEL.split("."))
    profile_model = apps.get_model("api", "UserProfile")
    database = schema_editor.connection.alias
    profiles = (profile_model(user_id=user_id, base_currency="", onboarding_completed=True)
                for user_id in user_model.objects.using(database).values_list("pk", flat=True).iterator())
    batch = []
    for profile in profiles:
        batch.append(profile)
        if len(batch) == 500:
            profile_model.objects.using(database).bulk_create(batch)
            batch = []
    if batch:
        profile_model.objects.using(database).bulk_create(batch)


class Migration(migrations.Migration):
    dependencies = [("api", "0002_entry_search_index"), migrations.swappable_dependency(settings.AUTH_USER_MODEL)]
    operations = [
        migrations.CreateModel(
            name="UserProfile",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("base_currency", models.CharField(blank=True, choices=[(c, c) for c in ("USD", "AUD", "CAD", "CHF", "CNY", "EUR", "GBP", "JPY", "KRW", "MXN", "NZD", "SEK")], default="USD", max_length=3)),
                ("goal", models.CharField(choices=[("daily_spending", "Daily spending"), ("bills_and_income", "Bills and income"), ("save_money", "Save money"), ("prefer_not_to_say", "Prefer not to say")], default="prefer_not_to_say", max_length=32)),
                ("discovery", models.CharField(choices=[("friend_family", "Friends or family"), ("social_media", "Social media"), ("search_engine", "Search engine"), ("github_dev", "GitHub or developer community"), ("other", "Other"), ("prefer_not_to_say", "Prefer not to say")], default="prefer_not_to_say", max_length=32)),
                ("onboarding_completed", models.BooleanField(default=False)),
                ("user", models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, related_name="seider_profile", to=settings.AUTH_USER_MODEL)),
            ],
        ),
        migrations.RunPython(preserve_existing_accounts, migrations.RunPython.noop),
    ]

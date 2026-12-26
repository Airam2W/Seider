from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("api", "0001_financial_entries")]
    operations = [migrations.AddIndex(model_name="entry", index=models.Index(fields=["user", "-entry_date", "-id"], name="entry_user_date_idx"))]

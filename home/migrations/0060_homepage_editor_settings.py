from django.db import migrations, models
import home.models


class Migration(migrations.Migration):
    dependencies = [("home", "0059_scorebug_goals")]

    operations = [
        migrations.AddField(
            model_name="homepage",
            name="redesign_hero_styles",
            field=models.JSONField(blank=True, default=dict, help_text="Homepage-only Meursault and alignment settings for top stories and Game Analyses."),
        ),
        migrations.AddField(
            model_name="homepage",
            name="homepage_divider_order",
            field=models.JSONField(blank=True, default=home.models.default_homepage_divider_order, help_text="Order of the four homepage promotions below Game Analyses."),
        ),
    ]

import json

from django.test import SimpleTestCase

from home.models import HomePage
from stove.editors.homepage.editor import apply_homepage_form, editor_state


class HomepageEditorTests(SimpleTestCase):
    def test_game_analysis_slot_placeholders_survive_streamfield_round_trip(self):
        page = HomePage(game_analysis=[{
            "type": "panel",
            "value": {
                "active_sports": ["soccer-w"],
                "articles": [
                    {"type": "item", "value": {"article": None, "sport": ""}},
                    {"type": "item", "value": {"article": None, "sport": ""}},
                ],
            },
        }])

        panel = page.game_analysis[0]
        self.assertIsNone(panel.value["articles"][0]["article"])
        self.assertEqual(editor_state(page)["games"]["articles"], [None] * 4)

    def test_rejects_invalid_editor_state_before_changing_page(self):
        page = HomePage()
        data = {
            "homepage_hero": json.dumps([None] * 5),
            "homepage_styles": json.dumps({"top_left": {"weight": 999}}),
            "homepage_games": json.dumps({"enabled": False, "sports": [], "articles": [None] * 4}),
            "homepage_dividers": json.dumps(["newsletter", "print", "podcast", "margins"]),
        }

        errors = apply_homepage_form(page, data)
        self.assertIn("homepage_styles", errors)
        self.assertEqual(page.redesign_hero_styles, {})

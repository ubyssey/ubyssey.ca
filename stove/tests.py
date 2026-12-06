import json
from types import SimpleNamespace

from django.test import SimpleTestCase

from home.models import HomePage
from stove.editors.homepage.editor import apply_homepage_form, editor_state, legacy_panel_sports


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

    def test_editor_starts_with_the_visible_fallback_hero(self):
        page = HomePage(game_analysis=[{
            "type": "panel",
            "value": {"active_sports": [], "articles": []},
        }])
        displayed = [SimpleNamespace(pk=number) for number in range(1, 6)]

        self.assertEqual(editor_state(page, displayed)["hero"], list(range(1, 6)))
        self.assertEqual(editor_state(page, displayed)["games"]["articles"], [None] * 4)

    def test_existing_game_panel_sports_and_order_are_preserved(self):
        article = SimpleNamespace(pk=42)
        panel = SimpleNamespace(block_type="panel", value={
            "active_sports": ["soccer-w"],
            "articles": [
                {"article": None, "sport": ""},
                {"article": article, "sport": "soccer-w"},
            ],
        })
        page = SimpleNamespace(
            game_analysis=[panel], game_analysis_enabled=True,
            redesign_hero_styles={}, homepage_divider_order=list(HomePage.DIVIDER_KEYS),
            **{f"redesign_hero_{slot}_id": None for slot in HomePage.HERO_SLOTS},
        )

        self.assertEqual(legacy_panel_sports(page), {42: "soccer-w"})
        self.assertEqual(editor_state(page)["games"]["articles"], [42, None, None, None])

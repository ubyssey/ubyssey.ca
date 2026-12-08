import json
from types import SimpleNamespace
from unittest.mock import patch

from django.test import SimpleTestCase

from home.models import HomePage
from stove.editors.homepage.editor import apply_homepage_form, editor_state, legacy_panel_sports


class HomepageEditorTests(SimpleTestCase):
    def test_published_analyses_survive_an_older_empty_draft_panel(self):
        page = HomePage(pk=1, game_analysis_enabled=True, game_analysis=[{
            "type": "panel", "value": {"active_sports": [], "articles": []},
        }])
        published = HomePage(pk=1)
        article = SimpleNamespace(pk=43, live=True, article_status=6,
                                  story_form="game-analysis", covered_sport="legacy-sport")
        article.specific = article
        data = {
            "homepage_hero": json.dumps([None] * 5),
            "homepage_styles": json.dumps({}),
            "homepage_games": json.dumps({"enabled": True, "sports": ["soccer-w"],
                                          "articles": [43, None, None, None]}),
            "homepage_dividers": json.dumps(list(HomePage.DIVIDER_KEYS)),
        }
        with patch("stove.editors.homepage.editor.HomePage.objects.filter") as pages, \
                patch("stove.editors.homepage.editor.ArticlePage.objects.filter") as articles, \
                patch("stove.editors.homepage.editor.editor_state") as state, \
                patch("stove.editors.homepage.editor.legacy_panel_sports", return_value={43: "legacy-sport"}), \
                patch.object(page, "get_articles_above_fold", return_value=[]):
            pages.return_value.first.return_value = published
            articles.return_value.specific.return_value = [article]
            state.side_effect = lambda source: {"games": {"articles": [43, None, None, None]}} if source is published else {"games": {"articles": [None] * 4}}
            self.assertEqual(apply_homepage_form(page, data), {})

        saved_item = page.game_analysis.raw_data[0]["value"]["articles"][0]
        self.assertEqual(saved_item["value"]["article"], 43)
        self.assertTrue(saved_item["id"])
        self.assertEqual(saved_item["type"], "item")

    def test_legacy_sports_do_not_block_story_and_divider_edits(self):
        page = HomePage(game_analysis=[{
            "type": "panel",
            "value": {"active_sports": [[]], "articles": []},
        }], game_analysis_enabled=True)
        from home.game_analysis_queries import ACTIVE_SPORTS

        self.assertEqual(editor_state(page)["games"]["sports"], list(ACTIVE_SPORTS))

        hero = SimpleNamespace(pk=42, live=True, article_status="ready", story_form="", covered_sport="")
        game = SimpleNamespace(pk=43, live=True, article_status="ready", story_form="game-analysis", covered_sport="soccer-w")
        legacy_hero = SimpleNamespace(pk=44, live=True, article_status="ready", story_form="game-analysis", covered_sport="soccer-w")
        hero.specific = hero
        game.specific = game
        legacy_hero.specific = legacy_hero
        data = {
            "homepage_hero": json.dumps([42, 44, None, None, None]),
            "homepage_styles": json.dumps({}),
            "homepage_games": json.dumps({
                "enabled": True,
                "sports": [[]],
                "articles": [43, None, None, None],
            }),
            "homepage_dividers": json.dumps(["print", "newsletter", "podcast", "margins"]),
        }
        with patch("stove.editors.homepage.editor.ArticlePage.objects.filter") as selected, \
                patch.object(page, "get_articles_above_fold", return_value=[legacy_hero]):
            selected.return_value.specific.return_value = [hero, game, legacy_hero]
            self.assertEqual(apply_homepage_form(page, data), {})

        self.assertEqual(page.redesign_hero_top_left_id, 42)
        self.assertEqual(page.redesign_hero_bottom_left_id, 44)
        self.assertEqual(page.homepage_divider_order[:2], ["print", "newsletter"])
        self.assertEqual(page.game_analysis.raw_data[0]["value"]["active_sports"], list(ACTIVE_SPORTS))

        new_game = SimpleNamespace(pk=45, live=True, article_status="ready", story_form="game-analysis")
        new_game.specific = new_game
        data["homepage_hero"] = json.dumps([45, 44, None, None, None])
        with patch("stove.editors.homepage.editor.ArticlePage.objects.filter") as selected:
            selected.return_value.specific.return_value = [new_game, legacy_hero, game]
            self.assertIn("homepage_hero", apply_homepage_form(page, data))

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

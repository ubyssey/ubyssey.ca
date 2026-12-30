"""The small, structured state edited by Stove's homepage desk."""

import html
import json
from datetime import datetime, time, timedelta
from uuid import uuid4

from django.db.models import Q
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from django.utils.html import strip_tags

from article.models import ArticlePage
from home.game_analysis_queries import ACTIVE_SPORTS
from home.models import HomePage


SLOTS = HomePage.HERO_SLOTS
DIVIDERS = HomePage.DIVIDER_KEYS
EDITABLE_STATUS = (ArticlePage.ArticleStatus.READY,)
LOOKOUT_STATUS = (
    ArticlePage.ArticleStatus.FILED,
    ArticlePage.ArticleStatus.EDITING,
    ArticlePage.ArticleStatus.COPY,
    ArticlePage.ArticleStatus.READY,
)


def is_game_analysis(article):
    return getattr(article.specific, "story_form", "") == "game-analysis"


def can_place(article, game=False):
    return (article.live or article.article_status in EDITABLE_STATUS) and is_game_analysis(article) == game


def legacy_panel_sports(page):
    sports = {}
    for block in page.game_analysis:
        if block.block_type != "panel":
            continue
        for entry in block.value.get("articles", []):
            article = entry.get("article")
            sport = entry.get("sport")
            if article and sport in ACTIVE_SPORTS:
                sports[article.pk] = sport
    return sports


def normalized_active_sports(sports, enabled=True):
    """Match the public panel's supported sports while preserving editor order."""
    valid = list(dict.fromkeys(sport for sport in sports if sport in ACTIVE_SPORTS))
    return valid or (list(ACTIVE_SPORTS) if enabled else [])


def existing_hero_ids(page):
    """Keep legacy curated stories movable until an editor replaces them."""
    ids = {getattr(page, f"redesign_hero_{slot}_id") for slot in SLOTS}
    curated = []
    for article in page.get_articles_above_fold():
        if not article:
            continue
        article_id = article.pk if hasattr(article, "pk") else int(article)
        if article_id not in curated:
            curated.append(article_id)
        if len(curated) == len(SLOTS):
            break
    return ids | set(curated)


def editor_state(page, displayed_articles=None):
    panel = next((block for block in page.game_analysis if block.block_type == "panel"), None)
    value = panel.value if panel else {}
    selected = []
    if panel:
        for entry in value.get("articles", []):
            article = entry.get("article")
            selected.append(article.pk if hasattr(article, "pk") else int(article) if article else None)
    else:
        from home.game_analysis_queries import chronological_articles

        selected = [article.pk for article in chronological_articles(ACTIVE_SPORTS)]

    hero = [getattr(page, f"redesign_hero_{slot}_id") for slot in SLOTS]
    if displayed_articles is not None:
        # The existing CMS can leave hero slots unset while the public page
        # fills them from the curated stream. Start Stove from what is visible.
        hero = [article.pk if article and isinstance(article.pk, int) else None
                for article in displayed_articles[:len(SLOTS)]]
        hero = (hero + [None] * len(SLOTS))[:len(SLOTS)]

    # Public Game Analysis cards close gaps between selected articles. Keep
    # the draft lineup in the same order and shape as the published panel.
    selected = [article_id for article_id in selected if article_id]

    return {
        "hero": hero,
        "styles": page.redesign_hero_styles or {},
        "games": {
            "enabled": page.game_analysis_enabled,
            "sports": normalized_active_sports(value.get("active_sports") or [], page.game_analysis_enabled),
            "articles": (selected[:4] + [None] * 4)[:4],
        },
        "dividers": page.homepage_divider_order or list(DIVIDERS),
    }


def _read_json(data, name):
    raw = data.get(name)
    if raw is None:
        return None, None
    try:
        return json.loads(raw), None
    except (TypeError, ValueError):
        return None, ["Invalid editor data. Reload the homepage editor."]


def apply_homepage_form(page, data):
    """Apply only homepage desk fields; preserve special CMS panels and promos."""
    names = ("homepage_hero", "homepage_styles", "homepage_games", "homepage_dividers")
    parsed = {}
    errors = {}
    for name in names:
        parsed[name], error = _read_json(data, name)
        if error:
            errors[name] = error
        elif parsed[name] is None:
            errors[name] = ["The homepage editor state is missing. Reload and try again."]
    if errors:
        return errors

    hero = parsed["homepage_hero"]
    styles = parsed["homepage_styles"]
    games = parsed["homepage_games"]
    dividers = parsed["homepage_dividers"]
    if not isinstance(hero, list) or len(hero) != len(SLOTS):
        errors["homepage_hero"] = ["Choose five top story positions."]
    if not isinstance(styles, dict):
        errors["homepage_styles"] = ["Invalid headline settings."]
    if not isinstance(dividers, list) or any(not isinstance(item, str) for item in dividers) or sorted(dividers) != sorted(DIVIDERS):
        errors["homepage_dividers"] = ["Include each divider exactly once."]
    if not isinstance(games, dict):
        errors["homepage_games"] = ["Invalid Game Analyses settings."]
    if errors:
        return errors
    if not isinstance(games.get("articles"), list) or len(games["articles"]) != 4:
        return {"homepage_games": ["Choose four Game Analysis positions."]}

    try:
        hero_ids = [int(value) if value else None for value in hero]
        game_ids = [int(value) if value else None for value in games.get("articles", [])]
    except (TypeError, ValueError):
        return {"homepage_hero": ["Story choices must be valid articles."]}
    game_ids = ([value for value in game_ids if value is not None] + [None] * 4)[:4]
    sports = games.get("sports", [])
    if (len([value for value in hero_ids if value]) != len(set(value for value in hero_ids if value))
            or len([value for value in game_ids if value]) != len(set(value for value in game_ids if value))
            or any(value is not None and value <= 0 for value in game_ids)
            or any(value is not None and value <= 0 for value in hero_ids)):
        return {"homepage_hero": ["A story may occupy only one position in its panel."]}
    if not isinstance(sports, list):
        return {"homepage_games": ["Choose valid sports for the navigation."]}
    if not isinstance(games.get("enabled"), bool):
        return {"homepage_games": ["Invalid Game Analyses visibility."]}
    sports = normalized_active_sports(sports, games["enabled"])

    if not isinstance(styles, dict) or any(
        slot not in SLOTS + HomePage.GAME_SLOTS or not isinstance(style, dict)
        or set(style) - {"weight", "width", "horizontal", "vertical"}
        or style.get("weight", 600) not in (400, 500, 600, 700, 800)
        or style.get("width", 80) not in (70, 80, 90, 100)
        or style.get("horizontal", "center") not in ("left", "center", "right")
        or style.get("vertical", "middle") not in ("top", "middle", "bottom")
        for slot, style in styles.items()
    ):
        return {"homepage_styles": ["Choose valid headline settings."]}

    selected = ArticlePage.objects.filter(pk__in=set(hero_ids + game_ids) - {None}).specific()
    by_id = {article.pk: article for article in selected}
    # A pre-Stove Wagtail revision can have an empty panel while the published
    # homepage still shows manually selected analyses. Preserve those choices
    # in previews until an editor replaces them, including old sport labels.
    published_page = (HomePage.objects.filter(pk=page.pk).first() if page.pk else None) or page
    legacy_sports = {**legacy_panel_sports(published_page), **legacy_panel_sports(page)}
    retained_game_ids = set(editor_state(published_page)["games"]["articles"]) | set(editor_state(page)["games"]["articles"])
    retained_hero_ids = existing_hero_ids(page)
    if any(value and (value not in by_id or not (
        can_place(by_id[value]) or
        (value in retained_hero_ids and (by_id[value].live or by_id[value].article_status in EDITABLE_STATUS))
    )) for value in hero_ids):
        errors["homepage_hero"] = ["Top stories must be Ready or live, and cannot be Game Analyses."]
    if any(value and (value not in by_id or not (
        (can_place(by_id[value], game=True)
         and (getattr(by_id[value], "covered_sport", "") or legacy_sports.get(value)) in ACTIVE_SPORTS)
        or (value in retained_game_ids and by_id[value].live)
    ))
           for value in game_ids):
        errors["homepage_games"] = ["Game Analyses must be Ready or live stories with a Sport set."]
    if errors:
        return errors

    for slot, value in zip(SLOTS, hero_ids):
        setattr(page, f"redesign_hero_{slot}_id", value)
    page.redesign_hero_styles = styles
    page.homepage_divider_order = dividers
    page.game_analysis_enabled = games["enabled"]
    existing = next((block for block in (page.game_analysis.raw_data or []) if block.get("type") == "panel"), None)
    item_ids = {}
    for source in (published_page, page):
        source_panel = next((block for block in (source.game_analysis.raw_data or []) if block.get("type") == "panel"), None)
        if not source_panel:
            continue
        for item in source_panel.get("value", {}).get("articles", []):
            value = item.get("value", item)
            article_id = value.get("article") if isinstance(value, dict) else None
            if article_id and item.get("id"):
                item_ids[int(article_id)] = item["id"]
    panel = {
        "type": "panel",
        "value": {
            "active_sports": sports,
            "articles": [
                {"id": item_ids.get(value) or str(uuid4()), "type": "item", "value": {
                    "article": value,
                    "sport": (getattr(by_id[value], "covered_sport", "") or legacy_sports.get(value, "")) if value else "",
                }}
                for value in game_ids
            ],
        },
    }
    if existing and existing.get("id"):
        panel["id"] = existing["id"]
    page.game_analysis = [panel]
    return {}


def story_card(article, fallback_sport=""):
    specific = article.specific
    category = getattr(specific, "category_page", None)
    featured = specific.featured_media.first()
    image_url = ""
    if featured and featured.image:
        try:
            image_url = featured.image.get_rendition("fill-320x220").url
        except Exception:
            image_url = ""
    sport = getattr(specific, "covered_sport", "") or fallback_sport
    game = is_game_analysis(specific)
    return {
        "id": specific.pk,
        "title": html.unescape(strip_tags(specific.title)),
        "dek": html.unescape(strip_tags(getattr(specific, "lede", "") or "")),
        "author": strip_tags(specific.get_authors_split_out_visual_bylines(links=False)),
        "section": getattr(specific, "current_section", "") or "",
        "beat": category.title if category else "",
        "image": image_url,
        "status": "Live" if specific.live else specific.get_article_status_display(),
        "draggable": can_place(specific, game=game) and (not game or sport in ACTIVE_SPORTS),
        "game_analysis": game,
        "sport": sport,
        "url": specific.url if specific.live else "",
    }


def planned_web_stories(homepage, days):
    start = timezone.make_aware(datetime.combine(days[0], time.min))
    end = timezone.make_aware(datetime.combine(days[-1] + timedelta(days=1), time.min))

    # Wagtail stores edits to a draft in its latest revision. An explicitly
    # cleared draft date takes precedence over the date on the published page.
    has_draft_date = Q(
        has_unpublished_changes=True,
        latest_revision__content__has_key="planned_web_publish_date",
    )
    articles = ArticlePage.objects.descendant_of(homepage).filter(
        Q(article_status__in=LOOKOUT_STATUS) | Q(live=True),
        Q(planned_web_publish_date__gte=start, planned_web_publish_date__lt=end)
        | (has_draft_date & ~Q(latest_revision__content__planned_web_publish_date=None)),
    ).annotate(has_draft_date=has_draft_date).values_list(
        "pk", "planned_web_publish_date", "has_draft_date", "latest_revision__content__planned_web_publish_date",
    )

    planned = []
    for article_id, publish_date, use_draft, draft_date in articles:
        if use_draft:
            publish_date = parse_datetime(draft_date) if draft_date else None
        if publish_date and start <= publish_date < end:
            planned.append((publish_date, article_id))

    return {article_id: timezone.localdate(date).isoformat() for date, article_id in sorted(planned)}


def editor_stories(homepage, state=None):
    today = timezone.localdate()
    days = [today + timedelta(days=offset) for offset in range(5)]
    recently_live = timezone.now() - timedelta(days=30)
    base = ArticlePage.objects.descendant_of(homepage).filter(
        Q(article_status__in=(ArticlePage.ArticleStatus.COPY, ArticlePage.ArticleStatus.READY))
        | Q(live=True, first_published_at__gte=recently_live)
    ).order_by("-last_modified_at", "-pk")
    candidates = list(base.specific())
    state = state or editor_state(homepage)
    selected_ids = set(state["hero"] + state["games"]["articles"]) - {None}
    planned = planned_web_stories(homepage, days)

    legacy_sports = legacy_panel_sports(homepage)
    by_id = {article.pk: story_card(article, legacy_sports.get(article.pk, "")) for article in candidates}
    missing_ids = (set(planned) | selected_ids) - set(by_id)
    for article in ArticlePage.objects.filter(pk__in=missing_ids).specific():
        by_id[article.pk] = story_card(article, legacy_sports.get(article.pk, ""))
    for article_id, day in planned.items():
        if article_id in by_id:
            by_id[article_id]["web_pub_day"] = day
    return list(by_id.values()), [
        {"date": day, "stories": [article_id for article_id, planned_day in planned.items() if planned_day == day]}
        for day in (date.isoformat() for date in days)
    ]

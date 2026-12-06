"""
Blocks used on the home page of the site
"""
from wagtail.models import Site
from wagtail import blocks
from wagtail.documents.blocks import DocumentChooserBlock
from wagtail.images.blocks import ImageChooserBlock

from django import forms
from django.db.models import Q
from django.utils import timezone
from django.utils.functional import cached_property
from django.utils.safestring import mark_safe
from django.template.loader import render_to_string

from article.models import ArticlePage
from ubyssey.sports import (
    GAME_ANALYSIS_ACTIVE_SPORT_CHOICES,
    SPORT_CHOICES as COVERED_SPORT_CHOICES,
)
from article.blocks_storystream import StoryStreamBlockTypes
from topics.views import cluster_articles_by_topic
import images.blocks as image_blocks


# Game Analyses represents the active Thunderbird programme.  Historical
# Women's Rugby stories and fixtures retain their original taxonomy elsewhere,
# but are intentionally absent from all current panel controls and queries.
SPORT_CHOICES = [("all", "All sports"), *GAME_ANALYSIS_ACTIVE_SPORT_CHOICES]


class ScorebugStat(blocks.StructBlock):
    """One editor-selected comparison shown for both teams in an article score bug."""

    label = blocks.CharBlock(max_length=30, required=False, help_text="Optional label, such as Shots, Rebounds, or Aces.")
    away_value = blocks.CharBlock(max_length=20, required=False)
    home_value = blocks.CharBlock(max_length=20, required=False)

    class Meta:
        label = "Team comparison"


class ScorebugGoal(blocks.StructBlock):
    """A scorer and match minute for one side of a soccer score bug."""

    team = blocks.ChoiceBlock(choices=[("away", "Away team"), ("home", "Home team")])
    scorer = blocks.CharBlock(max_length=100)
    minute = blocks.CharBlock(max_length=12, help_text="Enter 23 or 45+2; the minute mark is added on the article.")

    class Meta:
        label = "Goal"


SCOREBUG_GOAL_HELP = (
    "Soccer only. Add each scorer and minute in match order (for example, 23 or 45+2). "
    "Goals appear below the corresponding team's score on its Game Analysis article."
)


SCOREBUG_STAT_HELP = (
    "Optional comparisons. Leave this list empty to show only teams, score and match details. "
    "Suggestions: soccer—shots, shots on target, corners; "
    "basketball—rebounds, assists, field goal %; hockey—shots, power plays, saves; "
    "volleyball—kills, blocks, aces; football—total yards, first downs, turnovers; "
    "rugby—tries, conversions, penalties. Use the same measure for both teams."
)


class GameAnalysisArticle(blocks.StructBlock):
    article = blocks.PageChooserBlock(page_type="article.ArticlePage", required=False)
    sport = blocks.ChoiceBlock(
        choices=SPORT_CHOICES[1:],
        required=False,
        help_text="Legacy fallback. The article's Sport metadata is used when available.",
    )


class GameAnalysisTeam(blocks.StructBlock):
    name = blocks.CharBlock(max_length=80)
    icon = ImageChooserBlock(required=False)
    score = blocks.IntegerBlock(required=False)


class GameAnalysisFixture(blocks.StructBlock):
    sport = blocks.ChoiceBlock(choices=SPORT_CHOICES[1:])
    starts_at = blocks.DateTimeBlock(required=False)
    venue = blocks.CharBlock(max_length=120, required=False)
    away_team = GameAnalysisTeam()
    home_team = GameAnalysisTeam()


class GameAnalysisPanel(blocks.StructBlock):
    active_sports = blocks.MultipleChoiceBlock(
        choices=SPORT_CHOICES[1:],
        required=False,
        help_text="Sports shown in the homepage filter bar.",
        widget=forms.CheckboxSelectMultiple,
    )
    articles = blocks.ListBlock(GameAnalysisArticle(), required=False)

    def get_articles(self, values):
        entries = []
        try: 
            entries = [item.get("value").get("article") for item in values["articles"] if item.get("value").get("article")]
        except:
            entries = []
        return entries

    def get_context(self, value, parent_context=None):
        context = super().get_context(value, parent_context=parent_context)

        # ListBlock is deliberately ordered in the CMS: first is the lead and
        # the following three are the stacked cards in the unfiltered state.
        # Sport selections use a separate chronological live-story queue.
        # A historic StreamField revision can retain a chooser reference to a
        # page that has since been deleted. Wagtail resolves that reference to
        # ``None`` in draft preview, and ``pageurl`` cannot render it. Skip
        # only invalid entries so previews stay usable without changing the
        # editorial order of valid game analyses.
        # A StreamField chooser can retain a draft or deleted page reference.
        # Resolve choices through the public queryset so the public panel never
        # advertises unpublished Game Analysis stories.
        allowed_sports = {choice[0] for choice in SPORT_CHOICES[1:]}
        entries = [item for item in value["articles"] if item.get("article")]
        from home.game_analysis_queries import STORY_LIMIT, fixture_queues, panel_active_sports

        editor_mode = bool(parent_context and parent_context.get("homepage_editor_mode"))
        selected_articles = (ArticlePage.objects if editor_mode else ArticlePage.objects.live().public()).filter(
            standardarticlepage__story_form="game-analysis"
        ).in_bulk([item["article"].pk for item in entries])
        homepage = parent_context.get("self") if parent_context else None
        styles = getattr(homepage, "redesign_hero_styles", {}) or {}
        context["analysis_articles"] = []
        for item in entries:
            article = selected_articles.get(item["article"].pk)
            if not article:
                continue
            sport = getattr(article, "covered_sport", "") or item.get("sport", "")
            if article and sport in allowed_sports:
                style = styles.get(f"game_{len(context['analysis_articles'])}", {})
                context["analysis_articles"].append({**item, "article": article, "sport": sport, "style": style})
                if len(context["analysis_articles"]) == STORY_LIMIT:
                    break
        if editor_mode:
            context["homepage_editor_mode"] = True
            by_position = {}
            for index, item in enumerate(value["articles"]):
                article = item.get("article")
                if article:
                    by_position[index] = next(
                        (entry for entry in context["analysis_articles"] if entry["article"].pk == article.pk),
                        None,
                    )
            context["editor_analysis_slots"] = [
                {"index": index, "position": index + 1, "style": styles.get(f"game_{index}", {}),
                 "item": by_position.get(index)}
                for index in range(STORY_LIMIT)
            ]
        # Fixtures live outside the homepage StreamField so the imported term
        # schedule can progress automatically while editors add only scores.
        # The panel's scope is editorially defined, rather than being limited
        # by whichever story filters happen to be selected in the CMS.
        active_sports = panel_active_sports(value)
        context["panel_sports"] = active_sports
        now = timezone.now()
        context["upcoming_games"], context["recent_results"] = fixture_queues(
            active_sports, now
        )
        return context

    class Meta:
        template = "home/stream_blocks/game_analysis.html"


### Shared attachment options

# Left
class ProfileCell(blocks.StructBlock):
    image = blocks.ListBlock(image_blocks.ReducedImageBlock(), default=[], help_text="Optional!")
    text = blocks.RichTextBlock(required=False)
 
    def get_articles(self, value):
        return [value["article"]]

    class Meta:
        template = "home/objects/cells/profile.html"

class ProfileCellArticle(ProfileCell):
    article = blocks.PageChooserBlock(page_type="article.ArticlePage", required=False)
    
    def get_context(self, value, parent_context=None):
        context = super().get_context(value, parent_context)
        context['article'] = value['article']
        return context

    def get_articles(self, value):
        if value["article"]:
            return [value["article"]]
        return []

class QuoteCell(blocks.StructBlock):

    audio = DocumentChooserBlock(required=False, help_text="Optional, file format: .m4a, .mp4, .mp, .wav, or .ogg")
    quote = blocks.TextBlock(required=False)

    style = blocks.ChoiceBlock(choices=[
        ("enlarged-quotation", "Enlarged quotation"),
        ("none", "None")
    ])

    article = blocks.PageChooserBlock(page_type="article.ArticlePage", required=False)
    label = blocks.CharBlock(required=False)

    def get_context(self, value, parent_context=None):
        context = super().get_context(value, parent_context)
        if value['audio']:
            if value['audio'].url[-4:] == '.wav':
                context['self'].format = 'wav'
            elif value['audio'].url[-4:] == '.mp3':
                context['self'].format = 'mpeg'
            elif value['audio'].url[-4:] == '.ogg':
                context['self'].format = 'ogg'
            else:
                context['self'].format = 'mp4'
        return context

    class Meta:
        template = "home/objects/cells/profile_quote.html"   


class SportsGameScore(blocks.StructBlock):
    teams = blocks.ListBlock(
        blocks.StructBlock([
            ('svg', DocumentChooserBlock()),
            ('name', blocks.TextBlock()),
            ('points', blocks.IntegerBlock(required=False)),
            ('style', blocks.ChoiceBlock(required=False, choices=[
                ('winner', 'Winner'),
                ('loser', 'Loser'),
                ])),
        ])
    )

    style = blocks.ChoiceBlock(required=True, choices=[
        ('vertical', 'Teams vertical'),
        ('horizontal', 'Teams horizontal'),
    ])

    article = blocks.PageChooserBlock(page_type="article.ArticlePage", required=False)

    title = blocks.TextBlock(required=False)
    link = blocks.URLBlock(required=False)

    def get_articles(self, value):
        return [value["article"]]

    class Meta:
        template = "home/objects/cells/sports_game_score.html"

class SharedAttachmentBasicArticleListing(blocks.StructBlock):
    article = blocks.PageChooserBlock(page_type="article.ArticlePage", required=True)

    template = blocks.ChoiceBlock(
        choices=[
            ('article_listing--minimal', "Minimal"),
            ('article_listing--minimal-lede', "Minimal with lede"),
        ],
        required=True,
    )

    def get_articles(self, value):
        return [value["article"]]

    def get_context(self, value, parent_context=None):
        context = super().get_context(value, parent_context)
        if '-lede' in value['template']:
            context['lede'] = True
        return context

    class Meta:
        template = "home/objects/cells/article_listing--minimal.html"

# Right
class AuthorCommentary(blocks.StructBlock):
    commentary = blocks.RichTextBlock(required=True)
    authors = blocks.ListBlock(blocks.PageChooserBlock(page_type="authors.AuthorPage"))

    def get_context(self, value, parent_context=None):
        context = super().get_context(value, parent_context)
        
        context["authors_with_urls"] = ",".join(map(lambda author: f"<a href='{author.full_url}'>{author.full_name}</a>", value["authors"]))

        return context

    class Meta:
        template = "home/objects/author_commentary.html"
    
class SharedAttachmentProfileGrid(blocks.StructBlock):
    profiles = blocks.StreamBlock([
        ("profile", ProfileCellArticle())
    ])
    style = blocks.ChoiceBlock(choices=[
        ("circle", "Circle"),
        ("square", "Square"),
        ("author", "Author")
    ])

    def get_articles(self, values):
        articles = []
        for i in self.to_python(values)['profiles']:
            if hasattr( i.block, 'get_articles' ) and callable( i.block.get_articles ):
                articles = articles + i.block.get_articles(i.get_prep_value()['value'])
        return articles

    class Meta:
        template = "home/objects/profile_grid.html"


class Carousel(blocks.StructBlock):
    items = blocks.ListBlock(blocks.StreamBlock([
        ("image", image_blocks.CaptionedImageBlock()),
        ("raw_html", blocks.RawHTMLBlock()),
        ("author_commentary", AuthorCommentary()),
        ("richtext", blocks.RichTextBlock()),
        ("profile_grid", SharedAttachmentProfileGrid()),
    ]))

    def get_articles(self, values):
        articles = []
        for item in self.to_python(values)['items']:
            for i in item:
                if hasattr( i.block, 'get_articles' ) and callable( i.block.get_articles ):
                    articles = articles + i.block.get_articles(i.get_prep_value()['value'])
        return articles

    class Meta:
        template = "home/objects/carousel.html"

### Mid Stream

class LinksStreamBlock(blocks.StructBlock):

    links = blocks.ListBlock(
        blocks.StructBlock(
            [
                ('title', blocks.CharBlock(
                    required=True,
                    max_length=255,
                )),
                ('url',blocks.URLBlock(required=False)),
                ('description', blocks.TextBlock(required=False)),
            ],
        )
    )

    def get_context(self, value, parent_context=None):
        from events.models import Event
        from django.utils import timezone
        from datetime import timedelta
        context = super().get_context(value, parent_context)
        events = Event.objects.filter(hidden=False, end_time__gte=timezone.now()).exclude(category='seminar').order_by("start_time")[:15]
        context["ongoing"] = []
        context["upcoming"] = []
        today = timezone.now().astimezone(timezone.get_current_timezone())
        for i in range(len(events)):
            
            if events[i].start_time < today:
                pubdate = events[i].end_time.astimezone(timezone.get_current_timezone())
                display = "Ends "
            else:
                if len(context["ongoing"]) + len(context["upcoming"]) > 5:
                    break
                pubdate = events[i].start_time.astimezone(timezone.get_current_timezone())
                display = ""
                
            delta = abs(today - pubdate)

            if pubdate.date() == today.date():
                day = ""
            elif (pubdate - timedelta(days=1)).date() == today.date():
                day = "Tomorrow"
            elif delta.total_seconds() < timedelta(days=6).total_seconds():
                if events[i].start_time < today:
                    day = pubdate.strftime("%A")
                else:
                    day = pubdate.strftime("%a")
            else:
                day = pubdate.strftime("%B %-d") + ","

            time = ""
            if pubdate.hour != 0 and pubdate.hour != 23:
                time = " " + pubdate.strftime("%-I")
                if pubdate.strftime("%M") != "00":
                    time = time + pubdate.strftime(":%M")
                time = time + pubdate.strftime("%P")

            display = display + day + time
            events[i].display_time = display
            events[i].title = events[i].title.replace("<br>", ", ")

            if events[i].start_time < today:
                context["ongoing"].append(events[i])
            else:
                context["upcoming"].append(events[i])
        
        context["ongoing"].sort(key=lambda e: e.end_time)
        return context

    class Meta:
        template = "home/stream_blocks/links.html"

# Curated stream

class StorystreamItem(blocks.StructBlock):
    article = blocks.PageChooserBlock(page_type="article.ArticlePage")
    storystream_overwrite = blocks.StreamBlock(
        StoryStreamBlockTypes,
        blank = True,
        use_json_field=True,
        max_num = 1,
        required = False,
    )

    def get_articles(self, value):
        return [value["article"]]

    def render(self, value, context=None):
        article = value["article"]
        
        if not article.live:
            article = article.get_latest_revision_as_object()
        context["article"] = article

        if value["storystream_overwrite"]:
            return value["storystream_overwrite"][0].render_as_block(context=context)

        return article.storystream_view[0].render_as_block(context=context)

class CuratedStreamArticleList(blocks.StructBlock):
    articles = blocks.ListBlock(blocks.PageChooserBlock(page_type="article.ArticlePage"))
    template = blocks.ChoiceBlock(
        choices=[
            ('article_list--cards', "Cards"),
            ('article_list--cards-with-lede', "Cards with lede"),
            ('article_list--small-row', "Small row"),
            ('article_list--cards-vogue', "Vogue"), # Remove after spoof is off the homepage!
        ],
        required=True,
    )

    def get_articles(self, value):
        return [article["value"] for article in value["articles"]]

    class Meta:
        template = "home/objects/curated_stream/article_list.html"

class CuratedGroupHeadline(blocks.StructBlock):
    headline = blocks.CharBlock()
    style = blocks.ChoiceBlock(
        choices=[
            ('small', 'Small'),
            ('medium', 'Medium'),
            ('large', 'Large'),

            ('vogue', 'Vogue'), # Remove after spoof is off the homepage
        ],
        default='small',
        )
    link = blocks.URLBlock(required=False)

    class Meta:
        template = 'home/objects/group_headline.html'

class CuratedGroupHeadlineRichtext(blocks.StructBlock):
    text = blocks.RichTextBlock()

    class Meta:
        template = 'home/objects/group_headline_richtext.html'

class CuratedStreamSharedAttachment(blocks.StructBlock):
    headline = blocks.StreamBlock([
        ('normal_headline', CuratedGroupHeadline()),
        ('richtext', CuratedGroupHeadlineRichtext()),
    ],
    required=False
    )

    left = blocks.StreamBlock([
        ("sports_game_score", SportsGameScore()),
        ("profile", ProfileCell()),
        ("quote", QuoteCell()),
        ("raw_html", blocks.RawHTMLBlock()),
        ("article_listing", SharedAttachmentBasicArticleListing()),
        ("richtext", blocks.RichTextBlock()),
        ("profile_grid", SharedAttachmentProfileGrid()),
    ])
    right = Carousel()

    def get_articles(self, values):
        articles = []

        for i in self.to_python(values)['left']:
            if hasattr( i.block, 'get_articles' ) and callable( i.block.get_articles ):
                articles = articles + i.block.get_articles(i.get_prep_value()['value'])

        articles = articles + self.to_python(values)['right'].block.get_articles(values['right'])

        return articles


    def render(self, value, context=None):
        #block_template = value.get('template')
        block_template = "shared_attachment"
        if block_template != '':
            template = f"home/objects/curated_stream/{block_template}.html"
        else:
            return self.render_basic(value, context=context)

        if context is None:
            new_context = self.get_context(value)
        else:
            new_context = self.get_context(value, parent_context=dict(context))

        return mark_safe(render_to_string(template, new_context))

class CuratedStreamGrid(blocks.StructBlock):
    headline = blocks.StreamBlock([
        ('normal_headline', CuratedGroupHeadline()),
        ('richtext', blocks.RichTextBlock()),
    ],
    required=False
    )
    cells = blocks.ListBlock(blocks.StructBlock([
        ('article', blocks.PageChooserBlock(page_type="article.ArticlePage", required=False)),
        ('items', blocks.StreamBlock([
            ('profile', ProfileCell()),
            ("quote", QuoteCell()),
            ('raw_html', blocks.RawHTMLBlock()),
        ]))
    ]))
    rows = blocks.ChoiceBlock(choices=[
        ("one", "One"),
        ("two", "Two"),
        ("three", "Three"),
        ("four", "Four"),
        ("five", "Five"),
    ])
    layout = blocks.ChoiceBlock(choices=[
        ("headline_top", "Headline top"),
        ("headline_left", "Headline left"),
    ], default="headline_top")

    def get_articles(self, values):
        articles = []
        for i in values['cells']:
            articles = articles + [i["value"]["article"]]

        return articles

    class Meta:
        template = "home/objects/curated_stream/grid.html"


class CuratedGroup(blocks.StructBlock):
    headline = blocks.StreamBlock([
        ('normal_headline', CuratedGroupHeadline()),
        ('richtext', CuratedGroupHeadlineRichtext()),
    ],
    required=False
    )
    items = blocks.StreamBlock([
            ('storystream_item', StorystreamItem()),
            ('article_list', CuratedStreamArticleList()),
            ('shared_attachment', CuratedStreamSharedAttachment()),
            ('grid', CuratedStreamGrid())
        ])
    
    def get_articles(self, values):
        articles = []

        for i in self.to_python(values)['items']:
            articles = articles + i.block.get_articles(i.get_prep_value()['value'])

        return articles

    class Meta:
        template = "home/objects/curated_group.html"


# Sidebar 

class RecentStoriesByDay(blocks.StructBlock):

    def get_recent_stories_by_day(self, request):
        cutoff = timezone.now() - timezone.timedelta(days=14)
        cutoff = cutoff.replace(hour=0, minute=0)

        if request:
            site = Site.find_for_request(request)

            articleQuery = ArticlePage.objects.live().public().descendant_of(site.root_page).exclude(current_section__in = ["pages","about", "contact", 'humour', 'research', 'features']) 
        else:
            articleQuery = ArticlePage.objects.live().public().exclude(current_section__in = ["pages","about", "contact", 'humour', 'research', 'features'])

        articles = articleQuery.filter(explicit_published_at__gte=cutoff).order_by("-explicit_published_at")

        if len(articles) < 10:
            articles = articleQuery.order_by("-explicit_published_at")[:10]


        articlesByDate = []

        def format_date(datetime):
            today = timezone.now()
            if today.date() == datetime.date():
                return "Today"
            elif today.date() - timezone.timedelta(days=1) == datetime.date():
                return "Yesterday"
            else:
                return datetime.strftime("%B %d")

        for article in articles:
            if len(articlesByDate) > 0:
                if articlesByDate[-1]["day"] == format_date(article.first_published_at):
                    articlesByDate[-1]["articles"].append(article)
                    continue    
        
            articlesByDate.append({
                "day": format_date(article.first_published_at),
                "articles": [article]
            })

        return articlesByDate
    
    def get_context(self, value, parent_context=None):
        context = super().get_context(value, parent_context)
        request = None
        if "request" in parent_context:
            request = parent_context["request"]
        context["recent_articles_by_day"] = self.get_recent_stories_by_day(request)
        return context

    class Meta:
        template = "home/stream_blocks/recent_stories.html"
            

class RecentStoriesByTopic(blocks.StructBlock):

    def get_recent_stories_by_topic(self, exclude, request):       
        articleQuery = ArticlePage.objects.live().public().filter(timeliness__lte=ArticlePage.TimelinessChoices.A_FEW_DAYS.value).exclude(Q(page_ptr_id__in=exclude) | Q(current_section__in=["pages","about", "contact", 'humour', 'research', 'features'])).order_by("-explicit_published_at") 
        if request:
            site = Site.find_for_request(request)
            articleQuery = articleQuery.descendant_of(site.root_page)

        articles = articleQuery[:30]

        return cluster_articles_by_topic(considered_articles=articles, items=8, clusters=None)
    
    def get_context(self, value, parent_context=None):
        context = super().get_context(value, parent_context)
        exclude = []
        if "curated_articles" in parent_context:
            exclude = parent_context["curated_articles"]
        request = None
        if "request" in parent_context:
            request = parent_context["request"]
        context["get_recent_stories_by_topic"] = self.get_recent_stories_by_topic(exclude, request)
        return context

    class Meta:
        template = "home/stream_blocks/recent_stories--clustered.html"
            
class SidebarNewsletterSignup(blocks.StructBlock):
    text = blocks.RichTextBlock()
    form_placeholder = blocks.CharBlock()

    class Meta:
        template = "home/stream_blocks/newsletter_signup.html"

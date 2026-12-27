import json
import warnings
from django.db.models import Q


from django.contrib.auth.decorators import login_required
from django.views.decorators.cache import cache_control
from django.core.paginator import Paginator
from django.db import transaction
from django.http import HttpResponse, JsonResponse, HttpResponseBadRequest
from django.shortcuts import get_object_or_404, redirect, render
from django.template.loader import render_to_string
from django.utils.text import slugify
from django.urls import reverse
from wagtail.models import Page, Site
from article.models import ArticlePage, StandardArticlePage, ArticleDeadline
from article.models import ArticleAuthorsOrderable
from home.models import HomePage
from section.models import CategoryPage, SectionPage
from authors.models import AuthorPage
from django.utils.dateformat import format as date_format
from django.utils.timezone import localtime
from django.views.decorators.http import require_GET, require_POST
from wagtail.admin.templatetags.wagtailadmin_tags import avatar_url
from wagtail.documents import get_document_model
from wagtail.images import get_image_model
from pycrdt import Array, Doc, Map
from django.db.models import Min
from django.db.models.functions import Coalesce, Least

from notifications.stove_notifcations import StoryCreated, StatusChange, send_stove_notification, send_stove_notification_grouped

from django.core.exceptions import ValidationError
from django.core.exceptions import PermissionDenied

from stove.editors.collaboration.persistence import (
    ASSIGNMENT_AUTHOR_ROLES,
    initialize_page_collaboration,
    update_page_collaboration,
)
from stove.models import PageCollaboration
from stove.editors.manuscript.media import (
    add_article_media,
    get_article_media_tag_options,
    get_article_media_upload_form,
    save_article_media,
)
from stove.editors.manuscript.forms.authors import create_form as create_article_authors_form
from stove.editors.manuscript.forms.featured_media import create_form as create_featured_media_form
from stove.editors.manuscript.forms.metadata import PAGE_FORM_FIELDS, create_form as create_page_form
from stove.editors.manuscript.schema import get_streamfield_editors
from stove.editors.manuscript.preview import prepare_manuscript_preview
from stove.editors.homepage.preview import prepare_homepage_preview
from stove.editors.homepage.editor import apply_homepage_form, editor_state, editor_stories
from stove.editors.collaboration.serialization import yjs_document_to_wagtail_form_data
from ubyssey.sports import GAME_ANALYSIS_ACTIVE_SPORT_CHOICES
from stove.editors.manuscript.submission import process_editor_forms
from stove.editors.collaboration.revisions import (
    restore_page_revision,
    autosave_page_revision,
    save_manual_page_revision,
    get_collaboration_form_data,
)
from stove.editors.collaboration.wagtail import (
    active_wagtail_editing_sessions,
    hand_page_to_wagtail,
    page_is_being_edited_in_wagtail,
)
from stove.editors.collaboration.presence import claim_page_presence, release_page_presence


def require_homepage_edit_permission(page_id, user):
    """Keep the new homepage desk's write routes limited to homepage editors."""
    homepage = HomePage.objects.filter(pk=page_id).first()
    if homepage and not homepage.permissions_for_user(user).can_edit():
        raise PermissionDenied


# include editors, copy editors
@login_required
def content_tracker_react(request, section="all"):
    beats = CategoryPage.objects.all().filter(beat=True)
    authors = AuthorPage.objects.all().order_by("-last_activity", "-full_name", "-pk")
    sections = SectionPage.objects.exact_type(SectionPage)

    beatExport = {}
    for beat in beats:
        beatSection = beat.get_parent().title
        if not beatSection in beatExport: 
            beatExport[beatSection] = []
        beatExport[beatSection] = beatExport[beatSection] + [{"value": beat.pk, "label": beat.title}]

    sectionExport = []
    for s in sections:
        sectionExport = sectionExport + [{"value": s.pk, "label": s.title, "slug": s.slug}]

    user_groups = list(request.user.groups.values_list('name',flat = True))
    return render(request, "story_tracker.html", {"beats": json.dumps(beatExport), "authors": authors, "sections": sectionExport, "section": section, "user_groups": user_groups})

@login_required
def copy(request, section="all"):
    beats = CategoryPage.objects.all().filter(beat=True)
    authors = AuthorPage.objects.all().order_by("-last_activity", "-full_name", "-pk")
    sections = SectionPage.objects.exact_type(SectionPage)

    beatExport = {}
    for beat in beats:
        beatSection = beat.get_parent().title
        if not beatSection in beatExport: 
            beatExport[beatSection] = []
        beatExport[beatSection] = beatExport[beatSection] + [{"value": beat.pk, "label": beat.title}]

    sectionExport = []
    for s in sections:
        sectionExport = sectionExport + [{"value": s.pk, "label": s.title, "slug": s.slug}]

    return render(request, "view_copy_department.html", {"beats": json.dumps(beatExport), "authors": authors, "sections": sectionExport, "section": section})

@login_required
def newsletter(request, section="all"):
    beats = CategoryPage.objects.all().filter(beat=True)
    authors = AuthorPage.objects.all().order_by("-last_activity", "-full_name", "-pk")
    sections = SectionPage.objects.exact_type(SectionPage)

    beatExport = {}
    for beat in beats:
        beatSection = beat.get_parent().title
        if not beatSection in beatExport: 
            beatExport[beatSection] = []
        beatExport[beatSection] = beatExport[beatSection] + [{"value": beat.pk, "label": beat.title}]

    sectionExport = []
    for s in sections:
        sectionExport = sectionExport + [{"value": s.pk, "label": s.title, "slug": s.slug}]
    

    return render(request, "view_newsletter.html", {"beats": json.dumps(beatExport), "authors": authors, "sections": sectionExport, "section": section})

@login_required
def homepage_scheduled_stories(request):
    site = Site.find_for_request(request)
    homepage = get_object_or_404(HomePage, pk=site.root_page_id).specific.get_latest_revision()
    curatedStories = homepage.as_object().get_context(request)['curated_articles']

    return JsonResponse({"curated": curatedStories, "homepageSchedule": homepage.approved_go_live_at}, safe=False)


@login_required
@require_POST
def create_page(request, section_id):
    data = request.body.decode('utf-8')
    data = json.loads(request.body.decode('utf-8'))

    if not data['title']:
        response = HttpResponseBadRequest("Title needed to create page")
        return response
    section = get_object_or_404(SectionPage, pk=section_id)

    newPage = StandardArticlePage(
        title=data["title"],
        depth=4,
        slug=slugify(data["title"]),
        live=False
    )
    newPage.content = [
        {"type": "richtext", "value": "<p>Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.</p>"},
    ]

    if "assignment_folder" in data:
        newPage.assignment_folder = data["assignment_folder"]
    if "deadline_list" in data:
        for deadline in data["deadline_list"]: 
            newPage.deadline_list = list(newPage.deadline_list.all()) + [
                    ArticleDeadline(
                        description=deadline.get("description"),
                        date=deadline.get("date"),
                        completed=deadline.get("completed")
                    )
                ]
    if ("category_page" in data):
        if (newPage.get_primary_topic()): newPage.topics.remove(newPage.get_primary_topic().name)
        try: 
            newPage.category_page = get_object_or_404(CategoryPage, pk=data["category_page"])
        except: 
            return HttpResponseBadRequest('Unable to find category page') 
        newPage.topics.add(newPage.category_page.title)
        newPage.primary_tag_slug = slugify(newPage.category_page.title)
    if ("article_status" in data):
        newPage.article_status = data["article_status"]
    if ("story_form" in data):
        newPage.story_form = data["story_form"]
    if ("planned_web_publish_date" in data):
        newPage.planned_web_publish_date = data["planned_web_publish_date"]
    if ("planned_print_publish_date" in data):
        newPage.planned_print_publish_date = data["planned_print_publish_date"]
    if ("article_authors" in data):
        new_authors = data["article_authors"]  
        items = [
            ArticleAuthorsOrderable(
                author=get_object_or_404(AuthorPage, id=item["author"]),
                author_role=item["author_role"],
                sort_order=index,
            )
            for index, item in enumerate(new_authors or [])
        ]
        newPage.article_authors.set(items)
    if ("assignment_memo" in data):
        newPage.assignment_memo = remove_prosemirror_break(data["assignment_memo"])
    if ("ethics_notes" in data):
        newPage.ethics_notes = remove_prosemirror_break(data["ethics_notes"])

    try:
        section.add_child(instance=newPage)
    except ValidationError as err:
        return HttpResponseBadRequest(err.messages)

    try: 
        newPage.save_revision()
    except ValidationError as err:
        newPage.delete()
        return HttpResponseBadRequest(err.messages) 
    
    latest_revision_data = newPage.get_latest_revision_as_object()
    
    for index, item in enumerate(data["article_authors"] or []):
        try:
            send_stove_notification(item["author"], StoryCreated(item["author_role"], data["title"], latest_revision_data.pk))
        except Exception as e:
            print(f"{e}. Failed to send stove notification, failing silently")
    
    return JsonResponse(latest_revision_data.to_json(), safe=False)

@login_required
@cache_control(public=False, max_age=30)
def load_page(request, page_id):
    pageObject = get_object_or_404(ArticlePage, pk=page_id).specific.get_latest_revision_as_object()
    if (pageObject.live and pageObject.article_status != 6):
        print("Updating status for published article \"" + pageObject.title + "\"")
        pageObject = update_article_status(pageObject, 6, request.user)
        pageObject.save_revision(user=request.user)
    if ((not pageObject.live) and pageObject.article_status == 6):
        print("Updating status for unpublished article \"" + pageObject.title + "\"")
        pageObject = update_article_status(pageObject, 5, request.user)
        pageObject.save_revision(user=request.user)


    pageJson = pageObject.to_json()

    # Uses current collaborative page version (as not always saved to revision) if it exists (meaning someone is editing)
    collaboration = PageCollaboration.objects.filter(page_id=page_id).only("document").first()
    if collaboration and collaboration.document:
        document = Doc()
        document.apply_update(bytes(collaboration.document))
        authors = document.get("metadata", type=Map).get("articleAuthors")
        if isinstance(authors, Array):
            pageJson = json.loads(pageJson)
            pageJson["article_authors"] = [
                {"article_page": page_id, "author": item["authorId"], "author_role": item["role"]}
                for item in authors.to_py()
            ]
            pageJson = json.dumps(pageJson)
    return JsonResponse(pageJson, safe=False)

@login_required 
def load_newsletter_stories(request, page=1):
    qs = ArticlePage.objects
    qs = qs.filter(Q(article_status=5) | Q(live=True))
    qs = qs.order_by("live", "-latest_revision_created_at", "-last_published_at")
    paginator = Paginator(qs, 20)
    pages = paginator.get_page(request.GET.get("article-page", page))

    return JsonResponse(build_partial_stories_json(pages), safe=False)

@login_required
def featured_image_url(request, page_id):
    articlePage = get_object_or_404(ArticlePage, pk=page_id)
    return JsonResponse({"media-url": articlePage.get_featured_media_image_url()})


@login_required
def load_partial_stories(request, section="all", page=1):
    username = request.GET.get('username', '')
    article_author = request.GET.get('article_author', -1)
    beat = request.GET.get('beat', -1)
    order = request.GET.get('order', '')
    include_published = request.GET.get('include_published', '')
    article_status = request.GET.get('article_status', -1)
    headline = request.GET.get('headline', '')
    
    qs = ArticlePage.objects.only("pk", "title", "slug", "article_authors", "category_page", "live", "deadline_list", "article_status", "latest_revision_created_at", "limited_access", "planned_web_publish_date", "planned_print_publish_date")
    
    if (article_status != -1):
        qs = qs.filter(article_status=article_status)
    qs = qs.all()
    if (section != "all"):
        qs = qs.child_of(get_object_or_404(SectionPage, slug=section.lower()))
    if (username):
        author_page = get_object_or_404(AuthorPage, full_name=username)
        qs = qs.filter(article_authors__author=author_page)
    if (article_author != -1):
        author_page = get_object_or_404(AuthorPage, pk=article_author)
        qs = qs.filter(article_authors__author=author_page)
    if (beat != -1):
        category_page = get_object_or_404(CategoryPage, pk=beat)
        qs = qs.filter(category_page=category_page)
    if (include_published.lower() == "false"):
        qs = qs.filter(live=False)
    if (headline):
        query = headline.strip()[:100]
        qs = qs.filter(title__icontains=query)
    
    if order == "next-deadline":
        qs = qs.annotate(
            nearest_deadline=Min('deadline_list__date', filter=Q(deadline_list__completed=False))
        ).filter(nearest_deadline__isnull=False).order_by("nearest_deadline")
    elif order == "next-publishing":
        qs = qs.annotate(
            nearest_publishing=Least(Coalesce("planned_web_publish_date", "planned_print_publish_date"), "planned_print_publish_date")
        ).filter(nearest_publishing__isnull=False).order_by("nearest_publishing")
    elif order == "web-publishing":
        qs = qs.filter(planned_web_publish_date__isnull=False).order_by("planned_web_publish_date")
    elif order == "print-publishing":
        qs = qs.filter(planned_print_publish_date__isnull=False).order_by("planned_print_publish_date")
    else: 
        qs = qs.order_by("-latest_revision_created_at", "-pk")

    paginator = Paginator(qs, 20)

    pages = paginator.get_page(request.GET.get("article-page", page))
    
    return JsonResponse(build_partial_stories_json(pages), safe=False)

def build_partial_stories_json(pages):
    result="[]"
    if (len(pages) > 0):
        result = "["
        for currentPage in pages: 
            try: 
                currentPage = currentPage.latest_revision.content
            except:
                warnings.warn("Cannot get content for page " + str(currentPage.pk))
                print("Cannot get content for page " + str(currentPage.pk))
                continue 
            result += "{"
            result += "\"title\": \"" + currentPage.get("title").replace('"', '\\"') + "\", "
            result += "\"live\": " + str(currentPage.get("live")).lower() + ", "
            result += "\"pk\": " + str(currentPage.get("pk")) + ", "
            result += "\"assignment_folder\": \"" + (currentPage.get("assignment_folder") if currentPage.get("assignment_folder") else "") + "\", "
            result += "\"article_authors\": \"\", "
            result += "\"article_status\": " + str(currentPage.get("article_status") if currentPage.get("article_status") else 1) + ", "
            result += "\"category_page\": \"" + (str(currentPage.get("category_page")) if currentPage.get("category_page") else "")+ "\", "
            result += "\"limited_access\": " + str(currentPage.get("limited_access", "false")).lower() + ", "
            result += "\"deadline_list\": " + (str(currentPage.get("deadline_list")).replace("'", '"').replace("True", "true").replace("False", "false").replace("None", "null") if currentPage.get("deadline_list") else "[]")+ ","
            result += "\"planned_web_publish_date\": " + ('"' + str(currentPage.get("planned_web_publish_date")) + '"').replace('"None"', "null") + "," 
            result += "\"planned_print_publish_date\": " + ('"' + str(currentPage.get("planned_print_publish_date")) + '"').replace('"None"', "null") + "},"
        result = result[:-1] + "]"
    return result


#doesn't really belong here, to be moved in the future
def send_status_update_notification(page: Page, status):
    article_page = page.specific
    
    notification = None
  
    try:
        notification = StatusChange(page.article_status, status, page.title)
    except Exception as e:
        print(f"{e}. Stove will not send a notification for this pattern.")
        return

    target_group = [author.author.full_name for author in article_page.primary_author_orderables]

    if status == 2:
        target_group = [editor.author.full_name for editor in article_page.editors]

    try:
        send_stove_notification_grouped(target_group, notification)
    except Exception as e:
        print(f"{e}. Issue while sending notification, failing silently.")

def update_article_status(page, status, user):
    if page.article_status == status: return page

    try: 
        if status == 5:
            workflow = page.get_workflow()
            workflow.start(page, user)
        if page.article_status == 5:
            workflow_state = page.current_workflow_state
            workflow_state.cancel(user)
            print()
    except Exception as error:
        warnings.warn(f"Failed to update workflow status for {page.pk}: {error}")
    
    send_status_update_notification(page, status)
        
    page.article_status = status
    return page

@login_required
@require_POST
def update_content_tracker(request, page_id):
    page = get_object_or_404(Page, id=page_id).specific.get_latest_revision_as_object()
    data = json.loads(request.body.decode('utf-8'))

    save_as_draft = False

    if ("title" in data):
        page.title = data["title"]
        if not page.live:
            page.slug = slugify(data["title"])
    if ("assignment_folder" in data):
        page.assignment_folder = data["assignment_folder"]
    if ("category" in data):
        if (page.get_primary_topic()): page.topics.remove(page.get_primary_topic().name)
        page.topics.add(data["category"])
        page.primary_tag_slug = slugify(data["category"])
        page.category_page = get_object_or_404(CategoryPage, title=data["category"])
    if ("current_section" in data):
        section = SectionPage.objects.get(id=data["current_section"])
        if (page.can_move_to(section)):
            page.move(section, pos='last-child')
            page.current_section = section.slug
        else:
            raise Exception("Page can't move to section")
    if ("article_status" in data):
        page = update_article_status(page, data["article_status"], request.user)
        save_as_draft = True
    if ("story_form" in data):
        page.story_form = data["story_form"]
    if ("authors" in data):
        # Author role types not in assignment manager are saved first so they aren't overwritten
        page.article_authors.set(
            [
                ArticleAuthorsOrderable(
                    author=get_object_or_404(AuthorPage, id=item["author"]),
                    author_role=item["author_role"],
                    sort_order=index,
                )
                for index, item in enumerate(data["authors"] or [])
                if item["author_role"] in ASSIGNMENT_AUTHOR_ROLES
            ]
            +
            [
                item for item in page.article_authors.all()
                if item.author_role not in ASSIGNMENT_AUTHOR_ROLES
            ]
        )
        page.article_authors.commit()
    if ("assignment_memo" in data):
        page.assignment_memo = remove_prosemirror_break(data["assignment_memo"])
    if ("ethics_notes" in data):
        page.ethics_notes = remove_prosemirror_break(data["ethics_notes"])
    if ("planned_web_publish_date" in data):
        page.planned_web_publish_date = data["planned_web_publish_date"]
        save_as_draft = True
    if ("planned_print_publish_date" in data):
        page.planned_print_publish_date = data["planned_print_publish_date"]
        save_as_draft = True
    if ("deadline_list" in data):
        page.deadline_list = [
            ArticleDeadline(
                    description=deadline.get("description"),
                    date=deadline.get("date"),
                    completed=deadline.get("completed")
            )
            for index, deadline in enumerate(data["deadline_list"] or [])
        ]
        page.deadline_list.commit()
    page.save_revision(user=request.user, log_action=True, changed=False)
    if save_as_draft:
        page.save(user=request.user)
    update_page_collaboration(page, data, request.user)

    latest_revision = page.get_latest_revision_as_object()
    return JsonResponse(latest_revision.to_json(), safe=False)


@login_required
@require_POST
def page_collaboration(request, page_id):
    require_homepage_edit_permission(page_id, request.user)
    # Initalization before websockets kick in
    if not request.body or len(request.body) > 10 * 1024 * 1024:
        return HttpResponse(status=400)

    presence_id = request.GET.get("presence")
    if presence_id is None:
        return HttpResponseBadRequest("Missing collaboration presence id")

    try:
        collaboration_id, document = initialize_page_collaboration(page_id, request.body, presence_id, request.user)
    except Page.DoesNotExist:
        return HttpResponse(status=404)

    response = HttpResponse(document, content_type="application/octet-stream")
    response["X-Stove-Collaboration-Id"] = str(collaboration_id)
    return response


@login_required
@require_POST
def page_collaboration_presence(request, page_id):
    require_homepage_edit_permission(page_id, request.user)
    presence_id = request.POST.get("presence")
    if presence_id is None:
        return HttpResponseBadRequest("Missing collaboration presence id")

    if request.POST.get("action") == "release":
        release_page_presence(presence_id)
        return HttpResponse(status=204)

    if request.POST.get("action") != "claim":
        return HttpResponseBadRequest("Unknown collaboration presence action")

    if claim_page_presence(page_id, presence_id):
        return HttpResponse(status=204)
    return HttpResponse(status=404)


def wagtail_editing_warning(request, page_id):
    users = []
    seen_user_ids = set()

    for editing_session in active_wagtail_editing_sessions(page_id).select_related("user"):
        if editing_session.user_id in seen_user_ids:
            continue
        seen_user_ids.add(editing_session.user_id)
        user = editing_session.user
        users.append(get_user_display_name(user) or user.get_username())

    return render(
        request,
        "editors/wagtail_editing.html",
        {
            "page_id": page_id,
            "wagtail_users": users,
        },
    )


@login_required
def manuscript_editor(request, page_id):
    if request.method == "GET" and request.GET.get("continue") == "1":
        if page_is_being_edited_in_wagtail(page_id):
            return wagtail_editing_warning(request, page_id)
        return redirect("stove:manuscript_editor", page_id=page_id)

    page = get_latest_page(page_id)
    editor_errors = {}
    page_form = create_page_form(page)
    article_authors_form = create_article_authors_form(page)
    featured_media_form = create_featured_media_form(page)

    if request.method == "POST":
        action = request.POST.get("action") or "draft"
        saved_revision, editor_errors = save_manual_page_revision(page_id, request.POST, request.user, action=action)

        page = get_latest_page(page_id)
        page_form = create_page_form(page)
        article_authors_form = create_article_authors_form(page)
        featured_media_form = create_featured_media_form(page)

        if request.headers.get("x-requested-with") == "XMLHttpRequest" or "application/json" in request.headers.get("accept", ""):
            if editor_errors:
                return JsonResponse({"errors": editor_errors}, status=400)
            revision = saved_revision and {
                "id": str(saved_revision.id),
                "label": f"{get_user_display_name(saved_revision.user)} {date_format(localtime(saved_revision.created_at), 'M j, Y H:i')}",
            }
            return JsonResponse({"ok": True, "action": action, "revision": revision})

    if editor_errors:
        print(f"Validation Error: {editor_errors}")

    stream_editors = get_streamfield_editors(page)
    article_media = get_object_or_404(Page, id=page_id).specific.article_media.all()
    last_saved_page = PageCollaboration.objects.filter(page_id=page_id).only("updated_at").first()

    # self: contains information like page title, slug, etc, for form fields = for preview rendering
    # page_form: contains the form for the page fields
    # stream_editors: contains streamField names, block definitions, and preprocessed values
    # editor_errors: contains any errors from form submission
    # featured_media_form: contains the form for the featured media
    # article_media_upload_form: contains the form for uploading article media
    # article_media: contains the list of existing article images/documents in this page
    # last_saved_page: sends last updated manuscript for saved info

    return render(
        request, "editors/manuscript_editor.html",
        {
            "self": page,
            "page_form": page_form,
            "public_page_form_fields": PAGE_FORM_FIELDS,
            "article_authors_form": article_authors_form,
            "stream_editors": stream_editors,
            "editor_errors": editor_errors,
            "current_editor": {
                "id": request.user.pk,
                "name": get_user_display_name(request.user),
                "avatar_url": avatar_url(request.user, size=64),
            },
            "featured_media_form": featured_media_form,
            "article_media_upload_form": get_article_media_upload_form(),
            "article_media": article_media,
            "last_saved_page": last_saved_page,
        },
    )


@login_required
@require_GET
def manuscript_authors(request, page_id):
    get_object_or_404(Page, id=page_id)
    authors = AuthorPage.objects.live().only("id", "title").order_by("title")

    return JsonResponse({"authors": [
        {"id": str(author.pk), "label": str(author)}
        for author in authors
    ]})


@login_required
@require_GET
def manuscript_media_tags(request, page_id):
    get_object_or_404(Page, id=page_id)
    return JsonResponse({"tags": get_article_media_tag_options()})


@login_required
@require_GET
def manuscript_media_options(request, page_id):
    get_object_or_404(Page, id=page_id)
    kind = request.GET.get("kind")
    query = request.GET.get("q", "").strip()[:100]
    model = get_image_model() if kind == "image" else get_document_model()
    media = model.objects.only("id", "title", "file")
    if query:
        media = media.filter(title__icontains=query).order_by("title", "id")
    else:
        media = media.order_by("-id")

    return JsonResponse(
        {"options": [
            {"value": str(item.id), "label": f"{item.title} — {item.filename}"}
            for item in media[:50]
        ]}
    )


@login_required
@require_GET
def manuscript_page_options(request, page_id):
    get_object_or_404(Page, id=page_id)
    query = request.GET.get("q", "").strip()[:100]
    selected_id = request.GET.get("selected")
    pages = Page.objects.type(ArticlePage)
    if query:
        pages = pages.filter(title__icontains=query)

    pages = pages.only("id", "title")
    pages = pages.order_by("title", "id") if query else pages.order_by("-id")
    options = [
        {"value": str(item.id), "label": item.title}
        for item in pages[:25]
    ]

    # Adds currently selected page
    if selected_id and not any(option["value"] == selected_id for option in options):
        selected = pages.filter(id=selected_id).first()
        if selected:
            options.insert(0, {"value": str(selected.id), "label": selected.title})

    return JsonResponse({"options": options})


@login_required
def homepage_editor(request):
    site = Site.find_for_request(request)
    live_page = get_object_or_404(HomePage, pk=site.root_page_id).specific
    if not live_page.permissions_for_user(request.user).can_edit():
        raise PermissionDenied
    page = live_page.get_latest_revision_as_object()
    last_saved_page = PageCollaboration.objects.filter(page_id=site.root_page_id).only("updated_at", "document").first()
    collaborative_preview = False
    if last_saved_page and last_saved_page.document:
        editor_data = yjs_document_to_wagtail_form_data(page, last_saved_page.document)
        collaborative_preview = not apply_homepage_form(page, editor_data)
    context = page.get_context(request)
    state = editor_state(page, context.get("redesign_articles"))
    # A draft created before Stove may contain an empty Game Analyses panel
    # even while the published homepage has an editorial lineup. Start that
    # draft from the published cards so the preview and controls agree.
    if not collaborative_preview and not any(state["games"]["articles"]):
        published_games = editor_state(live_page)["games"]["articles"]
        if any(published_games):
            state["games"]["articles"] = published_games
    stories, lookout = editor_stories(page, state)
    context.update({
        "self": page,
        "homepage_editor_state": state,
        "homepage_editor_stories": stories,
        "homepage_editor_lookout": lookout,
        "homepage_editor_sports": GAME_ANALYSIS_ACTIVE_SPORT_CHOICES,
        "current_editor": {
            "id": request.user.pk,
            "name": get_user_display_name(request.user),
            "avatar_url": avatar_url(request.user, size=64),
        },
        "stream_editors": {},
        "last_saved_page": last_saved_page,
        "homepage_can_publish": live_page.permissions_for_user(request.user).can_publish(),
    })
    # The homepage preview contains search and newsletter forms. Embedding its
    # HTML inside the editor form lets the browser close the editor form early,
    # leaving controls such as the drop dialog outside it.
    context["homepage_initial_preview_html"] = render_to_string(
        "editors/preview/homepage_preview.html", context, request=request
    )
    return render(request, "editors/homepage_editor.html", context)


@login_required
@require_POST
def homepage_publish(request):
    site = Site.find_for_request(request)
    page = get_object_or_404(HomePage, pk=site.root_page_id).specific
    if not page.permissions_for_user(request.user).can_publish():
        raise PermissionDenied
    revision, errors = save_manual_page_revision(page.pk, request.POST, request.user, action="publish")
    if errors or revision is None:
        return JsonResponse({"errors": errors or {"__all__": ["Could not publish the homepage."]}}, status=422)
    return JsonResponse({"ok": True, "revision": str(revision.pk)})


@login_required
def author_editor(request, page_id):
    page = get_object_or_404(Page, id=page_id).specific
    return render(request, "editors/author_editor.html", {"self": page})


@login_required
def liveblog_editor(request, page_id):
    page = get_object_or_404(Page, id=page_id).specific
    return render(request, "editors/liveblog_editor.html", {"self": page})


@login_required
def section_editor(request, page_id):
    page = get_object_or_404(Page, id=page_id).specific
    return render(request, "editors/section_editor.html", {"self": page})


# We need latest draft here not latest live
def get_latest_page(page_id):
    page = get_object_or_404(Page, id=page_id).specific
    return page.get_latest_revision_as_object()


@login_required
@require_POST
def article_media_upload(request, page_id):
    page = get_object_or_404(Page, id=page_id).specific
    form = get_article_media_upload_form(request.POST, request.FILES)

    if not form.is_valid():
        return JsonResponse({"errors": form.errors.get_json_data()}, status=400)

    item = save_article_media(page, form, request.user)
    if not item:
        return JsonResponse({"errors": {"file": [{"message": "Choose a file to upload."}]}}, status=400)

    return article_media_response(request, page, item)


@login_required
@require_POST
def article_media_add_existing(request, page_id):
    page = get_object_or_404(Page, id=page_id).specific
    kind = request.POST.get("kind")
    media_id = request.POST.get("media_id")
    if kind not in ("image", "document") or not media_id or not media_id.isdigit():
        return JsonResponse({"errors": {"media": ["Choose valid media."]}}, status=400)

    is_image = kind == "image"
    model = get_image_model() if is_image else get_document_model()
    media = model.objects.filter(id=media_id).first()
    if not media:
        return JsonResponse({"errors": {"media": ["Media not found."]}}, status=404)

    item = add_article_media(page, media, is_image)
    return article_media_response(request, page, item)


@login_required
@require_GET
def editor_page_revisions(request, page_id):
    require_homepage_edit_permission(page_id, request.user)
    page = get_object_or_404(Page, id=page_id)
    revisions = page.revisions.select_related("user").only(
        "id",
        "created_at",
        "user_id",
        "user__first_name",
        "user__last_name",
        "user__email",
    ).order_by("-created_at")

    return JsonResponse({"revisions": [
        {
            "id": str(revision.id),
            "label": f"{get_user_display_name(revision.user)} {date_format(localtime(revision.created_at), 'M j, Y H:i')}",
        }
        for revision in revisions
    ]})


@login_required
@require_POST
def editor_page_save_revision(request, page_id):
    require_homepage_edit_permission(page_id, request.user)
    saved_revision, errors = save_manual_page_revision(page_id, request.POST, request.user)
    if errors or saved_revision is None:
        return JsonResponse({"errors": errors or {"__all__": ["Failed to save revision."]}}, status=422)

    if request.POST.get("handoff_to_wagtail") == "1":
        if not hand_page_to_wagtail(page_id):
            return JsonResponse({"errors": {"__all__": ["Could not be saved? Try again and let systems know."]}}, status=422)

    return JsonResponse({
        "ok": True,
        "revision": {
            "id": str(saved_revision.id),
            "label": f"{get_user_display_name(saved_revision.user)} {date_format(localtime(saved_revision.created_at), 'M j, Y H:i')}",
        },
    })


@login_required
@require_POST
def editor_page_restore(request, page_id):
    require_homepage_edit_permission(page_id, request.user)
    page = get_latest_page(page_id)
    revision_id = request.POST.get("revision")
    if not revision_id:
        return JsonResponse({"errors": {"revision": ["Choose a version to restore."]}}, status=400)

    revision = get_object_or_404(page.revisions, id=revision_id)
    try:
        saved_revision = restore_page_revision(page, revision, request.POST, request.user)
    except Exception:
        return JsonResponse({"errors": {"__all__": ["Failed to restore version."]}}, status=400)

    return JsonResponse({
        "ok": True,
        "revision": {
            "id": str(saved_revision.id),
            "label": f"{get_user_display_name(saved_revision.user)} {date_format(localtime(saved_revision.created_at), 'M j, Y H:i')}",
        }
    })


@login_required
@require_POST
def editor_page_preview(request, page_id):
    require_homepage_edit_permission(page_id, request.user)
    page = get_latest_page(page_id)
    revision = None
    revision_id = request.POST.get("revision")
    if revision_id:
        revision = get_object_or_404(page.revisions, id=revision_id)

    try:
        editor_data = get_collaboration_form_data(page, request.POST, request.user) if revision is None else request.POST
    except ValidationError as error:
        return JsonResponse({"errors": {"__all__": error.messages}}, status=422)
    if revision is None and isinstance(page, HomePage):
        # The form contains the just-dropped lineup. Use those values for the
        # immediate preview even if its Yjs update has not reached the server
        # when the preview request arrives.
        editor_data = editor_data.copy()
        for name in ("homepage_hero", "homepage_styles", "homepage_games", "homepage_dividers"):
            if name in request.POST:
                editor_data[name] = request.POST[name]
    page, editor_errors, page_form, article_authors_form, featured_media_form = prepare_editor_preview(page, editor_data, revision)

    if editor_errors:
        return JsonResponse({"errors": editor_errors}, status=422)

    preview_context = {"self": page}

    if isinstance(page, HomePage):
        preview_context.update(page.get_context(request))
        preview_context["self"] = page

    if page_form is not None:
        preview_context.update({
            "page_form": page_form,
            "article_authors_form": article_authors_form,
            "featured_media_form": featured_media_form,
        })

    # Attempt to render the latest changes, if it throws an error, don't save
    try:
        html = render_to_string(
            get_editor_preview_template(page), preview_context, request=request
        )
    except Exception as error:
        warnings.warn(f"Failed to render editor preview for page {page_id}: {error}")
        return JsonResponse(
            {"errors": {"__all__": ["Failed to save. Undo your last change, contact webmaster if this isn't resolved."]}},
            status=422,
        )

    return JsonResponse({"errors": editor_errors, "html": html})


@login_required
@require_POST
def editor_page_full_preview(request, page_id):
    require_homepage_edit_permission(page_id, request.user)
    page = get_latest_page(page_id)

    try:
        editor_data = get_collaboration_form_data(page, request.POST, request.user)
    except ValidationError as error:
        return JsonResponse({"errors": {"__all__": error.messages}}, status=422)

    editor_errors, _, _, _ = process_editor_forms(page, editor_data)
    if editor_errors:
        return JsonResponse({"errors": editor_errors}, status=400)

    # Attempt to render the latest changes, if it throws an error, cancel
    preview_response = page.make_preview_request(request, page.default_preview_mode)
    if preview_response.status_code >= 500:
        warnings.warn(f"Failed to render editor preview for page {page_id}")
        return HttpResponse("Failed to save. Undo your last change, contact webmaster if this isn't resolved.", status=422)

    saved_revision = autosave_page_revision(page.id, request.user)
    if saved_revision is None:
        return HttpResponse("Failed to save. Please try again.", status=422)

    return preview_response


def prepare_editor_preview(page, submitted_data, revision=None):
    if isinstance(page, ArticlePage):
        return prepare_manuscript_preview(page, submitted_data, revision)
    if isinstance(page, HomePage):
        return prepare_homepage_preview(page, submitted_data, revision)

    return revision.as_object() if revision else page, {}, None, None, None


def get_editor_preview_template(page):
    if isinstance(page, ArticlePage):
        return "editors/preview/manuscript_preview.html"
    elif isinstance(page, HomePage):
        return "editors/preview/homepage_preview.html"
    return f"editors/preview/{page._meta.model_name}_preview.html"


@login_required
@require_POST
def force_wagtail_handoff(request, page_id):
    require_homepage_edit_permission(page_id, request.user)
    page = get_object_or_404(Page, pk=page_id)

    if hand_page_to_wagtail(page_id):
        return redirect("wagtailadmin_pages:edit", page_id)

    return render(request, "editors/wagtail_handoff_required.html", {
        "page_id": page_id,
        "stove_editor_url": (
            reverse("stove:homepage_editor") if isinstance(page.specific, HomePage)
            else reverse("stove:manuscript_editor", args=[page_id])
        ),
    }, status=422)


def get_user_display_name(user):
    if not user:
        return ""
    return user.get_full_name() or user.email

def remove_prosemirror_break(prosemirror_text):
    print(prosemirror_text.replace('<br class="ProseMirror-trailingBreak">', " "))
    return prosemirror_text.replace('<br class="ProseMirror-trailingBreak">', " ")


def article_media_response(request, page, item):
    article_media = page.article_media.all()
    media = item.image or item.document
    return JsonResponse({
        "item": {"kind": "image" if item.image else "document", "id": media.id, "title": media.title},
        "gallery": render_to_string("editors/components/article_media_gallery.html", {"article_media": article_media}, request=request)
    })

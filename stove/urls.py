from django.urls import path, include
from django.urls import re_path

from . import views
from .api import api_router

app_name = "stove"

urlpatterns = [
    path("", views.content_tracker_react, name="content_tracker_base"),
    re_path(r"^stories/((?P<section>\w+)/)?$", views.content_tracker_react, name="story_tracker"),
    re_path(r"^stories/(?P<section>\w+)/(?P<page>\d+)$", views.load_partial_stories, name="content_tracker_load_pages"),
    path("stories/<int:page_id>", views.load_page, name="content_tracker_load_page"),
    path("stories/<int:section_id>/create", views.create_page, name="content_tracker_create_page"),
    path("stories/<int:page_id>/update", views.update_content_tracker, name="update_content_tracker"),
    path("views/copy", views.copy, name="view_copy_department"),
    path("views/newsletter", views.newsletter, name="view_newsletter"),
    re_path(r"^views/newsletter/(?P<page>\d+)$", views.load_newsletter_stories, name="content_tracker_load_newsletter"),
    path("views/newsletter/featured-media/<int:page_id>", views.featured_image_url, name="content_tracker_featured_media"),
    path("homepage/scheduled", views.homepage_scheduled_stories, name="homepage_scheduled_stories"),


    path("page/<int:page_id>", views.manuscript_editor, name="manuscript_editor"),
    path("page/<int:page_id>/authors", views.manuscript_authors, name="manuscript_authors"),
    path("page/<int:page_id>/editor-revisions", views.editor_page_revisions, name="editor_page_revisions"),
    path("page/<int:page_id>/editor-preview", views.editor_page_preview, name="editor_page_preview"),
    path("page/<int:page_id>/editor-full-preview", views.editor_page_full_preview, name="editor_page_full_preview"),
    path("page/<int:page_id>/editor-save-revision", views.editor_page_save_revision, name="editor_page_save_revision"),
    path("page/<int:page_id>/editor-restore", views.editor_page_restore, name="editor_page_restore"),
    path("page/<int:page_id>/media-upload", views.article_media_upload, name="article_media_upload"),
    path("page/<int:page_id>/media-tags", views.manuscript_media_tags, name="manuscript_media_tags"),
    path("page/<int:page_id>/media-options", views.manuscript_media_options, name="manuscript_media_options"),
    path("page/<int:page_id>/media-existing", views.article_media_add_existing, name="article_media_add_existing"),
    path("page/<int:page_id>/page-options", views.manuscript_page_options, name="manuscript_page_options"),
    path("page/<int:page_id>/collaboration", views.page_collaboration, name="page_collaboration"),
    path("page/<int:page_id>/collaboration/presence", views.page_collaboration_presence, name="page_collaboration_presence"),
    path("page/<int:page_id>/wagtail-handoff", views.force_wagtail_handoff, name="force_wagtail_handoff"),

    path("author/<int:page_id>", views.author_editor, name="author_editor"),
    path("homepage", views.homepage_editor, name="homepage_editor"),
    path("homepage/publish", views.homepage_publish, name="homepage_publish"),
    path("section/<int:page_id>", views.section_editor, name="section_editor"),
    path("liveblog/<int:page_id>", views.liveblog_editor, name="liveblog_editor"),
    path("api/v2/", api_router.urls),
    
    path("notifications/", include("notifications.urls")),
]

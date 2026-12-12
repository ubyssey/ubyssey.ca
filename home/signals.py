from django.utils import timezone

from wagtail.signals import page_published
from wagtail.models import Workflow, WorkflowState, TaskState

from .models import HomePage
from article.models import ArticlePage


def publish_curated_article_drafts(sender, instance, **kwargs):
    hero_ids = {
        getattr(instance, f"redesign_hero_{slot}_id")
        for slot in instance.HERO_SLOTS
    } - {None}
    curated_ids = {
        article.pk if isinstance(article, ArticlePage) else article
        for article in instance.get_curated_articles()
        if article
    }
    articles = ArticlePage.objects.filter(id__in=curated_ids | hero_ids)
    workflow = Workflow.objects.filter(name="Cabinet").first()
    
    for article in articles:
        if not article.live:
            article.latest_revision.publish()

        if workflow:
            state = workflow.workflow_states.filter(status="in_progress", object_id=article.id).first()
            if state:
                state.status = WorkflowState.STATUS_APPROVED
                state.save()
                task = state.current_task_state
                if task:
                    task.status = TaskState.STATUS_APPROVED
                    task.finished_at = timezone.now()
                    task.save()

page_published.connect(publish_curated_article_drafts, sender=HomePage)

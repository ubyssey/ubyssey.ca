// Comment UI
// todo: figure out why transitions only work on some computers (performance?)

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { selectPageBlockElement } from "../../preview/selection.js";
import { marksAtCursor } from "../marks.js";
import { getZoomedBoundingClientRect } from "../../chrome/layout_settings.js";

import {
  acceptSuggestion,
  appendThreadComment,
  collectAnnotationThreads,
  commentSuggestion,
  removeAnnotationThread,
  rejectSuggestion,
  setCommentThreadResolved,
  suggestionLabel,
} from "./comment_model.js";

const COMMENT_MARK_SELECTOR = "[data-comment-thread-id], [data-suggestion-thread-id]";

export function setupCommentSidebar(root, { getViews, getThreads }) {
  const username = document.querySelector("[data-current-editor-username]").dataset.currentEditorUsername;
  const pageShadow = document.querySelector("[data-page-shadow]");
  const reactRoot = createRoot(root);
  let activeThreadId = null;
  let historyThreads = null;
  let focusActiveReply = false;
  let positionFrame = null;
  let scrollActiveThread = null;
  let scrollEndCleanup = null;
  let moveTimer = null;
  let commentOffset = 0;
  let clickedThreadIds = [];
  let clickedThreadIndex = 0;
  let clickedAnnotationThreadId = null;
  const commentDrafts = new Map();

  // Pending threads are sharedm but only creator can edit/delete
  const localPendingThreadIds = new Set();

  const currentThreads = () => historyThreads || [
    ...collectAnnotationThreads(getViews()),
    ...getThreads(),
  ].filter((thread) => !thread.resolved && (!thread.pending || localPendingThreadIds.has(thread.threadId)));

  const activeDraftHasText = () => Boolean(
    root.querySelector(".pm-comment-thread--active textarea")?.value.trim(),
  );

  const centerThreadAfterScroll = (threadId) => {
    scrollEndCleanup?.();
    let timer = null;

    const cleanup = () => {
      clearTimeout(timer);
      document.removeEventListener("scrollend", finish);
      window.removeEventListener("scroll", onScroll, true);
      if (scrollEndCleanup === cleanup) scrollEndCleanup = null;
    };
    const finish = () => {
      cleanup();
      if (activeThreadId !== threadId) return;
      scrollActiveThread = "center";
      scheduleCommentPositions();
    };
    const onScroll = () => {
      clearTimeout(timer);
      timer = setTimeout(finish, 200);
    };

    scrollEndCleanup = cleanup;
    if ("onscrollend" in document) {
      document.addEventListener("scrollend", finish, { once: true });
    } else {
      window.addEventListener("scroll", onScroll, true);
      onScroll();
    }
  };

  const setActiveThread = (threadId, scroll = "center", focusReply = false) => {
    if (threadId && !currentThreads().some((thread) => thread.threadId === threadId)) return;
    if (threadId && threadId !== activeThreadId && activeDraftHasText()) return;
    if (threadId === activeThreadId && !focusReply) return;
    let anchorScrolled = false;
    if (scroll === "nearest") {
      const thread = currentThreads().find((item) => item.threadId === threadId);
      const anchor = commentAnchorElement(thread);
      const anchorRect = anchor?.getZoomedBoundingClientRect();
      const topbarBottom = getZoomedBoundingClientRect(document.querySelector(".page-editor-topbar")).bottom || 0;
      const toolbarRect =  getZoomedBoundingClientRect(pageShadow?.shadowRoot?.querySelector(".pm-page-toolbar"));
      const visibleTop = toolbarRect?.top <= topbarBottom ? Math.max(topbarBottom, toolbarRect.bottom) : topbarBottom;
      if (anchorRect && (anchorRect.bottom <= visibleTop || anchorRect.top >= window.innerHeight)) {
        anchor.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
        anchorScrolled = true;
      }
    }
    activeThreadId = threadId;
    focusActiveReply = focusReply;
    scrollActiveThread = scroll;
    update();
    if (anchorScrolled) centerThreadAfterScroll(threadId);
  };

  const clearActiveThread = () => {
    clickedAnnotationThreadId = null;
    if (!activeThreadId) return;
    activeThreadId = null;
    focusActiveReply = false;
    scrollActiveThread = null;
    update();
  };

  const cancelActiveThread = () => {
    const thread = currentThreads().find((item) => item.threadId === activeThreadId);
    if (!thread) {
      clearActiveThread();
      return;
    }

    commentDrafts.delete(thread.threadId);
    if (thread.pending) {
      if (thread.remove) thread.remove();
      else removeAnnotationThread(thread);
    }
    setActiveThread(null, null);
  };

  const update = () => {
    const threads = currentThreads();
    if (activeThreadId && !threads.some((thread) => thread.threadId === activeThreadId)) activeThreadId = null;
    flushSync(() => {
      reactRoot.render(
        <CommentSidebar
          threads={threads}
          username={username}
          refresh={update}
          activeThreadId={activeThreadId}
          focusActiveReply={focusActiveReply}
          setActiveThread={setActiveThread}
          cancelActiveThread={cancelActiveThread}
          commentDrafts={commentDrafts}
          readOnly={historyThreads !== null}
        />,
      );
    });
    scheduleCommentPositions();
    updateActiveCommentMarks(activeThreadId, threads, historyThreads === null ? getViews() : [], historyThreads !== null);
  };

  const eventPath = (event) => event.composedPath?.() || [];
  const eventCommentCard = (event) => eventPath(event).find((element) => element?.matches?.(".pm-comment-thread"));
  
  const threadIdsFromMarks = (marks, includeResolved = false) => [...new Set(marks
    .filter((mark) => includeResolved || (mark.dataset.commentResolved !== "true" && mark.dataset.suggestionResolved !== "true"))
    .map((mark) => mark.dataset.commentThreadId || mark.dataset.suggestionThreadId)
    .filter(Boolean)
  )];

  const editorViewForEvent = (event) => {
    const editor = eventPath(event).find((element) => element?.classList?.contains("ProseMirror"));
    return editor && getViews().find((view) => view.dom === editor || view.dom.contains(editor));
  };

  const threadIdsAtSelection = (view, includeResolved) => {
    if (!view?.state.selection.empty) return [];

    const selectedThreadIds = new Set();
    for (const kind of ["comment", "suggestion"]) {
      const markType = view.state.schema.marks[kind];
      if (!markType) continue;

      for (const mark of marksAtCursor(view.state, markType)) {
        if (!includeResolved && mark.attrs.resolved) continue;
        if (mark.attrs.threadId) selectedThreadIds.add(mark.attrs.threadId);
      }
    }

    return [...selectedThreadIds];
  };

  const nearbyCommentMarks = (event) => {
    if (!eventPath(event).includes(pageShadow) || !Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return [];

    return Array.from(pageShadow?.shadowRoot?.querySelectorAll(COMMENT_MARK_SELECTOR) || []).filter((mark) => (
      Array.from(mark.getClientRects()).some((rect) => (
        Math.max(rect.left - event.clientX, 0, event.clientX - rect.right, rect.top - event.clientY, 0, event.clientY - rect.bottom) <= 2
      ))
    ));
  };
  
  const eventCommentThreadIds = (event, includeResolved = false) => {
    const pathIds = threadIdsFromMarks(eventPath(event).filter((element) => element?.matches?.(COMMENT_MARK_SELECTOR)), includeResolved);
    if (pathIds.length) return pathIds;

    const view = editorViewForEvent(event);
    const cursorIds = event.type === "click" && view ? threadIdsAtSelection(view, includeResolved): [];
    return cursorIds.length ? cursorIds : threadIdsFromMarks(nearbyCommentMarks(event), includeResolved);
  };

  const discardPendingThreads = () => {
    let changed = false;
    currentThreads().forEach((thread) => {
      if (!thread.pending) return;
      changed = (thread.remove ? thread.remove() : removeAnnotationThread(thread)) || changed;
    });
    return changed;
  };

  const removePendingThreads = (event) => {
    if (event.type === "focusin" && eventPath(event).includes(pageShadow)) return;

    if (eventCommentCard(event) || eventCommentThreadIds(event, true).length || activeDraftHasText()) return;

    clearActiveThread();
    
    if (discardPendingThreads()) update();
  };

  const selectCommentBlock = (event) => {
    if (document.querySelector(".page-editor--history")) return;
    if (!eventCommentThreadIds(event).length) return;

    const block = eventPath(event).find((element) => element?.matches?.("[data-article-block]"))
      || editorViewForEvent(event)?.dom.closest("[data-article-block]");
    if (block) selectPageBlockElement(block);
  };

  // switches selected overlapping suggestion/comment on second click
  const onCommentMarkClick = (event) => {
    const visibleThreadIds = new Set(currentThreads().map((thread) => thread.threadId));
    const threadIds = eventCommentThreadIds(event, historyThreads !== null).filter((threadId) => visibleThreadIds.has(threadId));
    if (!threadIds.length) return;

    if (threadIds.join(":") === clickedThreadIds.join(":")) {
      clickedThreadIndex = (clickedThreadIndex + 1) % threadIds.length;
    } else {
      clickedThreadIds = threadIds;
      clickedThreadIndex = 0;
    }
    const threadId = threadIds[clickedThreadIndex];
    clickedAnnotationThreadId = threadId;
    window.requestAnimationFrame(() => setActiveThread(threadId));
  };

  const scheduleCommentPositions = () => {
    if (positionFrame) return;
    positionFrame = window.requestAnimationFrame(() => {
      positionFrame = null;

      const isMoving = Boolean(scrollActiveThread && activeThreadId);
      if (isMoving) {
        clearTimeout(moveTimer);
        moveTimer = null;
        root.classList.remove("pm-comment-sidebar--moving");
        void root.offsetHeight;
      }

      const threads = currentThreads();
      root.querySelectorAll(".pm-comment-thread").forEach((comment) => {
        layoutObserver.observe(comment);
      });

      if (isMoving) {
        const baseLayout = commentThreadLayout(root, threads, 0);
        const activePlacement = baseLayout?.placements.find(
          ({ thread }) => thread.threadId === activeThreadId,
        );
        const activeTop = activePlacement?.card && activePlacement.top;
        const activeHeight = activePlacement?.card?.offsetHeight;
        const targetTop = scrollActiveThread === "center" ? (window.innerHeight - activeHeight) / 2 : getZoomedBoundingClientRect(activePlacement?.card).bottom > window.innerHeight ? window.innerHeight - activeHeight - 12 : null;

        if (baseLayout && Number.isFinite(activeTop) && Number.isFinite(activeHeight) && targetTop !== null) {
          commentOffset = baseLayout.listRect.top + activeTop - targetTop;
          root.classList.add("pm-comment-sidebar--moving");
          void root.offsetHeight;
        }
      }

      positionCommentThreads(root, threads, commentOffset);

      if (isMoving) {
        moveTimer = setTimeout(() => {
          moveTimer = null;
          root.classList.remove("pm-comment-sidebar--moving");
        }, 200);
        scrollActiveThread = null;
      }
    });
  };

  const layoutObserver = new ResizeObserver(scheduleCommentPositions);
  layoutObserver.observe(root);
  if (pageShadow) layoutObserver.observe(pageShadow);

  document.addEventListener("click", removePendingThreads, true);
  document.addEventListener("focusin", removePendingThreads, true);
  pageShadow?.shadowRoot?.addEventListener("mousedown", selectCommentBlock, true);
  pageShadow?.shadowRoot?.addEventListener("click", onCommentMarkClick);
  pageShadow?.shadowRoot?.addEventListener("keydown", () => { clickedAnnotationThreadId = null; });
  
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !activeThreadId) return;
    event.preventDefault();
    event.stopPropagation();
    cancelActiveThread();
  }, true);
  
  window.addEventListener("resize", scheduleCommentPositions);
  update();

  return {
    update,
    setHistoryThreads(threads) {
      historyThreads = threads;
      activeThreadId = null;
      clickedThreadIds = [];
      clickedAnnotationThreadId = null;
      commentOffset = 0;
      update();
    },
    discardPendingThreads,
    registerPendingThread(threadId) { localPendingThreadIds.add(threadId); },
    activateThread(threadId, { focusReply = false } = {}) {
      if (historyThreads !== null) return;
      if (clickedAnnotationThreadId && threadId !== clickedAnnotationThreadId) return;
      if (!threadId && clickedAnnotationThreadId) return;
      setActiveThread(threadId, "center", focusReply);
    },
  };
}

export function cssEscape(value) {
  return window.CSS?.escape ? window.CSS.escape(String(value)) : String(value).replace(/["\\]/g, "\\$&");
}

function commentAnchorElement(thread) {
  const shadowRoot = document.querySelector("[data-page-shadow]")?.shadowRoot;
  if (!shadowRoot || !thread?.threadId) return null;

  const inlineMark = shadowRoot.querySelector(`[data-${thread.kind}-thread-id="${cssEscape(thread.threadId)}"]`);
  if (inlineMark) return inlineMark;

  if (!thread.fieldName) return null;
  const blockSelector = `[data-article-block][data-stream-field="${cssEscape(thread.fieldName)}"]`;
  const blocks = Array.from(shadowRoot.querySelectorAll(blockSelector)).filter((block) => {
    const parentBlock = block.parentElement?.closest(blockSelector);
    return !parentBlock || !shadowRoot.contains(parentBlock);
  });
  if (thread.blockId) {
    return blocks.find((block) => block.dataset.streamBlockId === String(thread.blockId)) || null;
  }
  return blocks[thread.blockIndex] || null;
}

function commentThreadLayout(root, threads, offset) {
  const list = root.querySelector(".pm-comment-sidebar__list");
  if (!list) return null;

  const editor_zoom = localStorage.getItem("editor-zoom-level-key");
  const article_zoom = localStorage.getItem("article-zoom-level-key");

  const listRect = getZoomedBoundingClientRect(list);
  const placements = threads.map((thread) => {
    const card = list.querySelector(`[data-comment-thread-id="${cssEscape(thread.threadId)}"]`);
    const anchor = commentAnchorElement(thread);
    return { thread, card, anchor };
  }).filter(({ card }) => card);

  const orderedPlacements = placements.map((placement, index) => {
    const anchorRect = getZoomedBoundingClientRect(placement.anchor);
    return {
      ...placement,
      index,
      targetTop: anchorRect ? anchorRect.top - listRect.top - offset : null,
    };
  }).sort((left, right) => (left.targetTop ?? Number.MAX_SAFE_INTEGER) - (right.targetTop ?? Number.MAX_SAFE_INTEGER) || left.index - right.index);

  let nextTop = -offset;
  const gap = 12;
  for (const placement of orderedPlacements) {
    const targetTop = placement.targetTop ?? nextTop;
    const top = Math.max(targetTop, nextTop);
    placement.top = top;
    const height = placement.card.offsetHeight;
    nextTop = top + height + gap;
  }

  return {
    list,
    listRect,
    placements: orderedPlacements,
    minHeight: placements.length ? `${nextTop - gap}px` : "",
  };
}

function positionCommentThreads(root, threads, offset) {
  const layout = commentThreadLayout(root, threads, offset);
  if (!layout) return;

  layout.placements.forEach(({ card, top }) => {
    card.style.top = `${top}px`;
    card.style.left = "0px";
    card.style.right = "0px";
  });
  layout.list.style.minHeight = layout.minHeight;
}

function updateActiveCommentMarks(activeThreadId, threads = [], views = [], readOnly = false) {
  const shadowRoot = document.querySelector("[data-page-shadow]")?.shadowRoot;
  if (!shadowRoot) return;

  shadowRoot.querySelectorAll(".pm-page-block--comment-active").forEach((element) => {
    element.classList.remove("pm-page-block--comment-active");
  });

  views.forEach((view) => {
    if (view.activeCommentThreadId === activeThreadId) return;
    view.activeCommentThreadId = activeThreadId;
    view.dispatch(view.state.tr.setMeta("activeCommentThread", activeThreadId));
  });

  if (readOnly) {
    shadowRoot.querySelectorAll(COMMENT_MARK_SELECTOR).forEach((mark) => {
      if (activeThreadId && (mark.dataset.commentThreadId === activeThreadId || mark.dataset.suggestionThreadId === activeThreadId)) {
        mark.dataset.commentActive = "true";
      } else {
        delete mark.dataset.commentActive;
      }
    });
  }

  if (!activeThreadId) return;

  const activeThread = threads.find((thread) => thread.threadId === activeThreadId);
  const block = activeThread && activeThread.fieldName ? commentAnchorElement(activeThread) : null;
  block?.classList?.add("pm-page-block--comment-active");
}

function CommentSidebar({ threads, username, refresh, activeThreadId, focusActiveReply, setActiveThread, cancelActiveThread, commentDrafts, readOnly }) {
  if (!threads.length) return null;

  return (
    <div className="pm-comment-sidebar__list">
      {threads.map((thread) => (
        <CommentThread
          key={`${thread.kind}:${thread.threadId}`}
          thread={thread}
          username={username}
          refresh={refresh}
          active={thread.threadId === activeThreadId}
          focusReply={thread.threadId === activeThreadId && focusActiveReply}
          setActiveThread={setActiveThread}
          cancelActiveThread={cancelActiveThread}
          commentDrafts={commentDrafts}
          readOnly={readOnly}
        />
      ))}
    </div>
  );
}

function CommentThread({ thread, username, refresh, active, focusReply, setActiveThread, cancelActiveThread, commentDrafts, readOnly }) {
  const suggestion = thread.kind === "suggestion";
  const suggestionType = commentSuggestion(thread.comments);
  const refocusEditor = () => window.requestAnimationFrame(() => thread.view?.focus());
  const className = active ? "pm-comment-thread pm-comment-thread--active" : "pm-comment-thread";

  const resolveLabel = suggestion ? "Accept suggestion" : "Resolve comment";
  const resolveButton = !readOnly && !thread.pending && (
    <button
      type="button"
      className="pm-comment-thread__collapse"
      title={resolveLabel}
      aria-label={resolveLabel}
      onPointerDown={(event) => { event.stopPropagation(); }}
      onClick={(event) => {
        event.stopPropagation();
        let changed;
        if (suggestion) {
          changed = acceptSuggestion(thread, suggestionType);
        } else {
          changed = thread.setResolved
            ? thread.setResolved(true)
            : setCommentThreadResolved(thread, true);
        }
        if (changed) {
          refresh();
          if (suggestion) refocusEditor();
        }
      }}
    >
      <ion-icon name="checkmark-sharp"></ion-icon>
    </button>
  );
  const rejectButton = !readOnly && suggestion && (
    <button
      type="button"
      className="pm-comment-thread__collapse"
      title="Reject suggestion"
      aria-label="Reject suggestion"
      onPointerDown={(event) => { event.stopPropagation(); }}
      onClick={(event) => {
        event.stopPropagation();
        if (rejectSuggestion(thread, suggestionType)) {
          refresh();
          refocusEditor();
        }
      }}
    >
      <ion-icon name="close-sharp"></ion-icon>
    </button>
  );

  return (
    <section
      className={className}
      data-comment-thread-id={thread.threadId}
      onClick={() => {
        if (!active) setActiveThread(thread.threadId);
      }}
    >
      {thread.comments.length > 0 && (
        <div className="pm-comment-thread__comments">
          {thread.comments.map((comment, index) => (
            <Comment
              key={`${comment.createdAt}-${comment.username}-${comment.text}`}
              comment={comment}
              resolveButton={index === 0 ? (
                <>
                  {resolveButton}
                  {rejectButton}
                </>
              ) : null}
            />
          ))}
        </div>
      )}
      {active && !readOnly && (
        <CommentReplyForm
          thread={thread}
          username={username}
          draft={commentDrafts.get(thread.threadId) || ""}
          focusOnMount={focusReply && !suggestion}
          setStoredDraft={(value) => { commentDrafts.set(thread.threadId, value); }}
          close={() => { setActiveThread(null, null); }}
          cancel={cancelActiveThread}
        />
      )}
    </section>
  );
}

function Comment({ comment, resolveButton }) {
  return (
    <article className="pm-comment">
      <div className="pm-comment__meta">
        <div className="pm-comment__author">
          <strong>{comment.username}</strong>
          <time dateTime={comment.createdAt}>{formatCommentDate(comment.createdAt)}</time>
        </div>
        {resolveButton && (
          <div className="pm-comment__actions">{resolveButton}</div>
        )}
      </div>
      <p><CommentText comment={comment} /></p>
    </article>
  );
}

function CommentText({ comment }) {
  if (!comment.suggestion) return comment.text;

  const text = comment.text || "";
  const isReplacement = comment.suggestion === "replace" && typeof comment.replacementText === "string";
  return (
    <>
      <strong>{suggestionLabel(comment.suggestion)}:</strong>
      {(text || isReplacement) && (
        <>
          {" "}<em>"{text}"</em>
          {isReplacement && <> with <em>"{comment.replacementText}"</em></>}
        </>
      )}
    </>
  );
}

function CommentReplyForm({ thread, username, draft: initialDraft, setStoredDraft, focusOnMount, close, cancel }) {
  // Comment Draft State
  const [draft, setDraft] = useState(initialDraft);

  const textareaRef = useRef(null);
  useEffect(() => {
    if (focusOnMount) textareaRef.current?.focus({ preventScroll: true });
  }, [focusOnMount]);
  
  const updateDraft = (value) => {
    setStoredDraft(value);
    setDraft(value);
  };

  return (
    <form
      className="pm-comment-reply"
      onInput={(event) => { event.stopPropagation(); }}
      onChange={(event) => { event.stopPropagation(); }}
      onSubmit={(event) => {
        event.preventDefault();
        const textarea = event.currentTarget.elements.comment;
        const text = textarea.value.trim();
        if (!username || !text) return;

        const comment = {
          username,
          text,
          createdAt: new Date().toISOString(),
        };
        if (thread.commit) thread.commit(comment);
        else appendThreadComment(thread, comment);
        updateDraft("");
        close();
      }}
    >
      <div className="pm-comment-reply__author">{username}</div>
      <textarea
        ref={textareaRef}
        name="comment"
        value={draft}
        onChange={(event) => { updateDraft(event.currentTarget.value); }}
        placeholder={thread.pending ? "Comment" : "Reply"}
        rows="2"
      />
      <div className="pm-comment-reply__actions">
        <button type="submit">{thread.pending ? "Comment" : "Reply"}</button>
        <button type="button" className="pm-comment-reply__cancel" onClick={cancel}>Cancel</button>
      </div>
    </form>
  );
}

function formatCommentDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Just now";

  const now = new Date();
  const isSameDay = (first, second) => (
    first.getFullYear() === second.getFullYear()
    && first.getMonth() === second.getMonth()
    && first.getDate() === second.getDate()
  );
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const time = new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);

  if (isSameDay(date, now)) return `${time}, Today`;
  if (isSameDay(date, yesterday)) return `${time}, Yesterday`;

  const options = {
    month: "short",
    day: "numeric",
  };
  if (date.getFullYear() !== now.getFullYear()) options.year = "numeric";
  return new Intl.DateTimeFormat(undefined, options).format(date);
}

import { setupPageShadow } from "../core/preview/index.jsx";
import { setupPageCollaboration } from "../core/collaboration/page.js";
import { setupPresence } from "../core/collaboration/presence.js";
import { setupManualRevisionSave, setupRevisionHistory, setupWagtailHandoff } from "../core/revisions/revision_history.js";
import { fetchPreviewHtml } from "../core/preview/requests.js";
import { replacePagePreviewHtml } from "../core/preview/dom.js";
import { setupPageSaveStatus } from "../core/collaboration/save_status.js";
import { createEmptyBlock, createBlockEditor, createStreamBlockDraft, blockTypeLabel } from "../manuscript_editor/stream/index.jsx";
import { createPagePreview } from "../core/preview/index.jsx";
import { seedMetadata, setupMetadataCollaboration } from "../manuscript_editor/metadata/collaboration.js";
import { pageEditorState } from "../core/state.js";
import { createPageHistory } from "../core/collaboration/history.js";

const SLOTS = ["top_left", "bottom_left", "centre", "top_right", "bottom_right"];
const SLOT_LABELS = ["Top left", "Bottom left", "Centre", "Top right", "Bottom right"];
const DIVIDER_LABELS = { newsletter: "Newsletter", print: "Print", podcast: "Podcast", margins: "Margins" };

const readJson = (id) => JSON.parse(document.getElementById(id).textContent);
const matchesText = (story, value) => `${story.title} ${story.author} ${story.beat}`.toLowerCase().includes(value.toLowerCase());

function storyCard(story, expanded, inLookout = false) {
  const card = document.createElement("article");
  card.className = `homepage-story-card${expanded ? " is-expanded" : ""}${story.draggable ? " is-draggable" : ""}`;
  card.dataset.storyId = story.id;
  const top = document.createElement("div");
  top.className = "homepage-story-card__top";
  const title = document.createElement("strong");
  title.textContent = story.title;
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.dataset.expandId = story.id;
  toggle.setAttribute("aria-label", `${expanded ? "Collapse" : "Expand"} ${story.title}`);
  toggle.setAttribute("aria-expanded", String(expanded));
  toggle.textContent = expanded ? "−" : "+";
  top.append(title, toggle);
  card.append(top);
  const meta = document.createElement("div");
  meta.className = "homepage-story-card__meta";
  meta.textContent = [story.author || "No byline", story.beat, story.section].filter(Boolean).join(" · ");
  card.append(meta);
  const status = document.createElement("span");
  status.className = "homepage-story-card__status";
  status.textContent = story.status + (story.draggable ? " · Drag to place" : " · Planning only");
  card.append(status);
  if (expanded) {
    if (story.image) {
      const image = document.createElement("img");
      image.src = story.image;
      image.alt = "";
      image.loading = "lazy";
      image.draggable = false;
      card.append(image);
    }
    if (story.dek) {
      const dek = document.createElement("p");
      dek.textContent = story.dek;
      card.append(dek);
    }
  }
  if (inLookout) card.classList.add("homepage-story-card--lookout");
  return card;
}

function formatDay(iso) {
  return new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

document.addEventListener("DOMContentLoaded", async () => {
  const form = document.querySelector("[data-page-form]");
  const initialPreview = document.createElement("template");
  initialPreview.innerHTML = readJson("homepage-initial-preview");
  document.querySelector("[data-page-shadow]").append(initialPreview.content);
  const pageRoot = setupPageShadow();
  const storyCatalog = readJson("homepage-editor-stories");
  const lookout = readJson("homepage-editor-lookout");
  const sports = readJson("homepage-editor-sports");
  const stories = new Map(storyCatalog.map((story) => [Number(story.id), story]));
  const initial = readJson("homepage-editor-state");
  const fieldNames = { hero: "homepage_hero", styles: "homepage_styles", games: "homepage_games", dividers: "homepage_dividers" };
  for (const [key, name] of Object.entries(fieldNames)) form.elements[name].value = JSON.stringify(initial[key]);

  const currentEditor = readJson("current-editor");
  const streamEditors = readJson("stream-editors");
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const pageId = form.dataset.pageId;
  const collaboration = await setupPageCollaboration({
    createEmptyBlock,
    currentEditor,
    initializationUrl: `/stove/page/${pageId}/collaboration`,
    streamEditors,
    presenceUrl: `/stove/page/${pageId}/collaboration/presence`,
    websocketUrl: `${protocol}//${window.location.host}/ws/stove/manuscript/${pageId}`,
    initializeSharedData: (ydoc) => ({ metadata: seedMetadata(ydoc, form) }),
  });
  if (!collaboration) return;

  pageEditorState.awareness = collaboration.awareness;
  pageEditorState.history = createPageHistory(collaboration.ydoc, []);
  const preview = createPagePreview({ form, pageRoot, blockTypeLabel, createBlockEditor, createStreamBlockDraft, collaboration });
  setupMetadataCollaboration(form, collaboration.metadata);
  setupPageSaveStatus(collaboration);
  pageEditorState.users = setupPresence(document.querySelector("[data-connected-users]"), currentEditor, collaboration.awareness, { findBlock: preview.findBlock, homeUrl: "/stove/" });

  let state = null;
  let tab = "hero";
  let selectedSlot = null;
  let selectedMode = "hero";
  let expanded = new Set();
  let drag = null;
  let hoveredSlot = null;
  let pointerDrag = null;
  let dragGhost = null;
  let suppressPreviewClick = false;
  let pendingDrop = null;
  const dialog = form.querySelector("[data-drop-dialog]");
  const stageStatus = form.querySelector("[data-stage-status]");
  const stageCanvas = form.querySelector(".homepage-stage__canvas");
  const desk = form.querySelector(".homepage-desk");

  // Viewport units inside a shadow root still refer to the browser window,
  // not this narrower pane. Render at the real viewport width, then fit that
  // complete desktop page into the available preview width.
  const fitPreview = () => {
    const viewportWidth = window.innerWidth;
    if (!stageCanvas.clientWidth || !viewportWidth) return;
    const scale = Math.min(1, stageCanvas.clientWidth / viewportWidth);
    pageRoot.host.style.width = `${viewportWidth}px`;
    pageRoot.host.style.zoom = String(scale);
    updatePreviewNavigation();
  };
  new ResizeObserver(fitPreview).observe(stageCanvas);
  window.addEventListener("resize", fitPreview);

  // The public navigation listens to window scroll. The editor scrolls its
  // own canvas, so mirror that compact state inside the preview instead.
  const updatePreviewNavigation = () => {
    const scale = Number(pageRoot.host.style.zoom) || 1;
    pageRoot.querySelector("[data-home-nav]")?.classList.toggle("is-compact", stageCanvas.scrollTop > 170 * scale);
  };
  stageCanvas.addEventListener("scroll", updatePreviewNavigation, { passive: true });
  fitPreview();

  const readState = () => {
    try {
      return Object.fromEntries(Object.entries(fieldNames).map(([key, name]) => [key, JSON.parse(form.elements[name].value)]));
    } catch (_error) {
      stageStatus.textContent = "Could not read editor state. Reload the page.";
      return null;
    }
  };
  const commit = (key, value) => {
    const field = form.elements[fieldNames[key]];
    field.value = JSON.stringify(value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
    state = readState();
    renderAll();
    stageStatus.textContent = "Updating preview…";
  };

  const filterStories = (game) => {
    const prefix = game ? "game" : "story";
    const search = form.querySelector(`[data-${prefix}-search]`).value.trim();
    const status = form.querySelector(`[data-${prefix}-status]`).value;
    const taxonomy = form.querySelector(game ? "[data-game-sport]" : "[data-story-section]").value;
    return storyCatalog.filter((story) =>
      story.game_analysis === game && ["Ready", "Live", "Copy"].includes(story.status)
      && (status === "all" || story.status === status)
      && (taxonomy === "all" || (game ? story.sport : story.section) === taxonomy)
      && (!search || matchesText(story, search))
    );
  };

  const renderCandidates = (game) => {
    const container = form.querySelector(game ? "[data-game-list]" : "[data-story-list]");
    container.replaceChildren();
    const items = filterStories(game);
    if (!items.length) {
      const empty = document.createElement("p");
      empty.className = "homepage-desk__empty";
      empty.textContent = "No stories match these filters.";
      container.append(empty);
    }
    items.forEach((story) => container.append(storyCard(story, expanded.has(story.id))));
  };

  const renderLookout = () => {
    const container = form.querySelector("[data-lookout-list]");
    container.replaceChildren();
    lookout.forEach((day) => {
      const section = document.createElement("section");
      section.className = "homepage-lookout-day";
      const heading = document.createElement("h3");
      heading.textContent = formatDay(day.date);
      section.append(heading);
      const items = day.stories.map((id) => stories.get(Number(id))).filter(Boolean).filter((story) => !story.game_analysis);
      if (!items.length) {
        const empty = document.createElement("p");
        empty.textContent = "No planned web stories";
        section.append(empty);
      } else items.forEach((story) => section.append(storyCard(story, expanded.has(story.id), true)));
      container.append(section);
    });
  };

  const renderSports = () => {
    const container = form.querySelector("[data-active-sports]");
    container.querySelectorAll("label").forEach((label) => label.remove());
    sports.forEach(([value, label]) => {
      const row = document.createElement("label");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = value;
      checkbox.dataset.activeSport = value;
      checkbox.checked = state.games.sports.includes(value);
      row.append(checkbox, document.createTextNode(` ${label}`));
      container.append(row);
    });
    form.querySelector("[data-games-enabled]").checked = state.games.enabled;
  };

  const renderDividers = () => {
    const container = form.querySelector("[data-divider-list]");
    container.replaceChildren();
    state.dividers.forEach((key, index) => {
      const row = document.createElement("li");
      const name = document.createElement("strong");
      name.textContent = DIVIDER_LABELS[key] || key;
      const controls = document.createElement("div");
      [-1, 1].forEach((direction) => {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.dividerMove = `${index}:${direction}`;
        button.disabled = direction === -1 ? index === 0 : index === state.dividers.length - 1;
        button.setAttribute("aria-label", `Move ${name.textContent} ${direction === -1 ? "up" : "down"}`);
        button.textContent = direction === -1 ? "↑" : "↓";
        controls.append(button);
      });
      row.append(name, controls);
      container.append(row);
    });
  };

  const renderStyleEditor = () => {
    const container = form.querySelector("[data-style-editor]");
    container.hidden = selectedSlot === null || tab !== selectedMode;
    if (container.hidden) return;
    const key = selectedMode === "hero" ? SLOTS[selectedSlot] : `game_${selectedSlot}`;
    const style = {
      weight: selectedMode === "hero" && selectedSlot === 2 ? 700 : 600,
      width: 80,
      horizontal: selectedMode === "hero" && selectedSlot === 2 ? "center" : "left",
      vertical: selectedMode === "hero" ? "middle" : "top",
      ...(state.styles[key] || {}),
    };
    container.querySelector("[data-style-heading]").textContent = `${selectedMode === "hero" ? SLOT_LABELS[selectedSlot] : `Game Analysis ${selectedSlot + 1}`} headline`;
    for (const field of ["weight", "width", "horizontal", "vertical"]) container.querySelector(`[data-style-${field}]`).value = String(style[field]);
  };

  const decoratePreview = () => {
    pageRoot.querySelectorAll("[data-homepage-slot]").forEach((slot) => {
      const index = SLOTS.indexOf(slot.dataset.homepageSlot);
      if (index < 0) return;
      slot.dataset.slotLabel = SLOT_LABELS[index];
      slot.classList.toggle("is-selected", selectedMode === "hero" && selectedSlot === index && tab === "hero");
    });
    pageRoot.querySelectorAll("[data-homepage-game-slot]").forEach((slot) => {
      const index = Number(slot.dataset.homepageGameSlot);
      slot.dataset.slotLabel = `Game Analysis ${index + 1}`;
      slot.classList.toggle("is-selected", selectedMode === "games" && selectedSlot === index && tab === "games");
    });
  };

  const renderAll = () => {
    if (!state) return;
    renderCandidates(false);
    renderCandidates(true);
    renderLookout();
    renderSports();
    renderDividers();
    renderStyleEditor();
    decoratePreview();
  };

  const setTab = (next) => {
    tab = next;
    form.querySelectorAll("[data-desk-tab]").forEach((button) => {
      if (button.dataset.deskTab === next) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
    form.querySelectorAll("[data-desk-pane]").forEach((pane) => { pane.hidden = pane.dataset.deskPane !== next; });
    renderStyleEditor();
    if (next === "games") pageRoot.querySelector(".hp-games")?.scrollIntoView({ block: "center", behavior: "smooth" });
    if (next === "dividers") pageRoot.querySelector(".hp-promo")?.scrollIntoView({ block: "center", behavior: "smooth" });
    if (next === "hero") stageCanvas.scrollTo({ top: 0, behavior: "smooth" });
  };

  const place = (mode, index, storyId, action) => {
    const key = mode === "game" ? "games" : "hero";
    const list = mode === "game" ? [...state.games.articles] : [...state.hero];
    const existingIndex = list.indexOf(storyId);
    if (existingIndex === index) return;
    if (action === "replace") {
      if (existingIndex >= 0) list[existingIndex] = list[index] || null;
      list[index] = storyId;
    } else {
      if (existingIndex >= 0) list.splice(existingIndex, 1);
      list.splice(Math.min(index, list.length), 0, storyId);
      list.length = Math.min(list.length, mode === "game" ? 4 : 5);
    }
    if (mode === "game") {
      // The public panel closes gaps between stories, so keep draft positions
      // compact too. Empty drop targets are still shown while dragging.
      const compact = list.filter(Boolean);
      commit(key, {
        ...state.games, articles: [...compact, null, null, null, null].slice(0, 4),
      });
    } else commit(key, list);
  };

  const requestDrop = (mode, index, storyId) => {
    const story = stories.get(storyId);
    if (!story?.draggable || story.game_analysis !== (mode === "game")) return;
    const list = mode === "game" ? state.games.articles : state.hero;
    if (list[index] === storyId) return;
    if (!list[index]) {
      place(mode, index, storyId, "push");
      return;
    }
    pendingDrop = { mode, index, storyId };
    const current = stories.get(Number(list[index]));
    dialog.querySelector("[data-drop-description]").textContent = `Place “${story.title}” in ${mode === "game" ? `Game Analysis ${index + 1}` : SLOT_LABELS[index]}? “${current?.title || "the current story"}” is there now.`;
    dialog.querySelector('[data-drop-action="push"]').textContent = mode === "game" ? "Push later analyses down" : "Push later stories down";
    dialog.showModal();
  };

  form.addEventListener("click", (event) => {
    const target = event.target;
    if (target.closest?.("[data-desk-top]")) { desk.scrollTo({ top: 0, behavior: "smooth" }); return; }
    const tabButton = target.closest?.("[data-desk-tab]");
    if (tabButton) return setTab(tabButton.dataset.deskTab);
    const toggle = target.closest?.("[data-expand-id]");
    if (toggle) {
      const id = Number(toggle.dataset.expandId);
      if (expanded.has(id)) expanded.delete(id); else expanded.add(id);
      renderCandidates(false); renderCandidates(true); renderLookout();
      return;
    }
    const move = target.closest?.("[data-divider-move]");
    if (move) {
      const [index, direction] = move.dataset.dividerMove.split(":").map(Number);
      const order = [...state.dividers];
      [order[index], order[index + direction]] = [order[index + direction], order[index]];
      commit("dividers", order);
      return;
    }
    if (target.closest?.("[data-style-close]")) { selectedSlot = null; renderStyleEditor(); decoratePreview(); return; }
    const dropAction = target.closest?.("[data-drop-action]");
    if (dropAction) {
      if (pendingDrop && dropAction.dataset.dropAction !== "cancel") place(pendingDrop.mode, pendingDrop.index, pendingDrop.storyId, dropAction.dataset.dropAction);
      pendingDrop = null;
      dialog.close();
    }
  });

  form.querySelector("[data-collapse-all]").addEventListener("click", (event) => {
    const allCollapsed = expanded.size === 0;
    expanded = allCollapsed ? new Set(storyCatalog.map((story) => story.id)) : new Set();
    event.currentTarget.textContent = allCollapsed ? "Collapse all" : "Expand all";
    renderCandidates(false); renderCandidates(true); renderLookout();
  });
  for (const selector of ["[data-story-search]", "[data-story-status]", "[data-story-section]", "[data-game-search]", "[data-game-status]", "[data-game-sport]"]) {
    form.querySelector(selector).addEventListener("input", () => renderCandidates(selector.includes("game")));
  }
  form.querySelector("[data-games-enabled]").addEventListener("change", (event) => commit("games", {
    ...state.games,
    enabled: event.target.checked,
    sports: event.target.checked && !state.games.sports.length ? sports.map(([value]) => value) : state.games.sports,
  }));
  form.querySelector("[data-active-sports]").addEventListener("change", (event) => {
    if (!event.target.matches("[data-active-sport]")) return;
    const chosen = [...form.querySelectorAll("[data-active-sport]:checked")].map((input) => input.value);
    if (!chosen.length && state.games.enabled) {
      event.target.checked = true;
      return;
    }
    commit("games", { ...state.games, sports: chosen });
  });
  for (const field of ["weight", "width", "horizontal", "vertical"]) {
    form.querySelector(`[data-style-${field}]`).addEventListener("change", () => {
      if (selectedSlot === null) return;
      const style = {};
      for (const name of ["weight", "width", "horizontal", "vertical"]) {
        const value = form.querySelector(`[data-style-${name}]`).value;
        style[name] = name === "weight" || name === "width" ? Number(value) : value;
      }
      const key = selectedMode === "hero" ? SLOTS[selectedSlot] : `game_${selectedSlot}`;
      commit("styles", { ...state.styles, [key]: style });
    });
  }

  const sectionSelect = form.querySelector("[data-story-section]");
  [...new Set(storyCatalog.filter((story) => !story.game_analysis).map((story) => story.section).filter(Boolean))].sort().forEach((section) => sectionSelect.add(new Option(section[0].toUpperCase() + section.slice(1), section)));
  const sportSelect = form.querySelector("[data-game-sport]");
  sports.forEach(([value, label]) => sportSelect.add(new Option(label, value)));

  const endDrag = () => {
    hoveredSlot?.classList.remove("is-drop-hover");
    hoveredSlot = null;
    drag = null;
    pointerDrag = null;
    dragGhost?.remove();
    dragGhost = null;
    form.classList.remove("is-story-dragging");
    pageRoot.host.classList.remove("is-dragging", "is-dragging-hero", "is-dragging-games");
  };
  const slotAtPoint = (event, mode) => {
    const selector = mode === "hero" ? "[data-homepage-slot]" : "[data-homepage-game-slot]";
    return [...pageRoot.querySelectorAll(selector)].find((slot) => {
      const rect = slot.getBoundingClientRect();
      return event.clientX >= rect.left && event.clientX <= rect.right
        && event.clientY >= rect.top && event.clientY <= rect.bottom;
    });
  };
  const startPointerDrag = (event, storyId, mode) => {
    if (event.button !== 0 || !event.isPrimary || !["mouse", "pen"].includes(event.pointerType) || !stories.get(storyId)?.draggable) return;
    // Suppress the browser's image/link drag, which does not cross the shadow preview reliably.
    event.preventDefault();
    pointerDrag = { pointerId: event.pointerId, storyId, mode, x: event.clientX, y: event.clientY, active: false, fromPreview: pageRoot.contains(event.target) };
  };
  form.addEventListener("pointerdown", (event) => {
    if (event.target.closest?.("button, input, select, a")) return;
    const card = event.target.closest?.("[data-story-id]");
    if (!card) return;
    const story = stories.get(Number(card.dataset.storyId));
    if (story) startPointerDrag(event, story.id, story.game_analysis ? "game" : "hero");
  });
  pageRoot.addEventListener("pointerdown", (event) => {
    const slot = event.target.closest?.("[data-homepage-slot], [data-homepage-game-slot]");
    if (!slot) return;
    const mode = slot.hasAttribute("data-homepage-slot") ? "hero" : "game";
    const index = mode === "hero" ? SLOTS.indexOf(slot.dataset.homepageSlot) : Number(slot.dataset.homepageGameSlot);
    const storyId = Number(mode === "hero" ? state.hero[index] : state.games.articles[index]);
    if (storyId) startPointerDrag(event, storyId, mode);
  });
  window.addEventListener("pointermove", (event) => {
    if (!pointerDrag || event.pointerId !== pointerDrag.pointerId) return;
    if (!pointerDrag.active && Math.hypot(event.clientX - pointerDrag.x, event.clientY - pointerDrag.y) < 7) return;
    if (!pointerDrag.active) {
      pointerDrag.active = true;
      drag = { storyId: pointerDrag.storyId, mode: pointerDrag.mode };
      form.classList.add("is-story-dragging");
      pageRoot.host.classList.add("is-dragging", drag.mode === "hero" ? "is-dragging-hero" : "is-dragging-games");
      dragGhost = document.createElement("div");
      dragGhost.className = "homepage-drag-ghost";
      dragGhost.textContent = stories.get(drag.storyId)?.title || "Story";
      document.body.append(dragGhost);
    }
    event.preventDefault();
    dragGhost.style.left = `${event.clientX + 14}px`;
    dragGhost.style.top = `${event.clientY + 14}px`;
    const target = slotAtPoint(event, drag.mode);
    if (hoveredSlot !== target) hoveredSlot?.classList.remove("is-drop-hover");
    hoveredSlot = target;
    target?.classList.add("is-drop-hover");
  }, { capture: true, passive: false });
  window.addEventListener("pointerup", (event) => {
    if (!pointerDrag || event.pointerId !== pointerDrag.pointerId) return;
    const wasActive = pointerDrag.active;
    const fromPreview = pointerDrag.fromPreview;
    const dropped = drag && slotAtPoint(event, drag.mode);
    const storyId = drag?.storyId;
    const mode = drag?.mode;
    endDrag();
    if (!wasActive) return;
    if (fromPreview) {
      suppressPreviewClick = true;
      setTimeout(() => { suppressPreviewClick = false; }, 0);
    }
    if (!dropped) return;
    const index = mode === "hero" ? SLOTS.indexOf(dropped.dataset.homepageSlot) : Number(dropped.dataset.homepageGameSlot);
    requestDrop(mode, index, storyId);
  }, { capture: true });
  window.addEventListener("pointercancel", endDrag, { capture: true });
  pageRoot.addEventListener("click", (event) => {
    if (suppressPreviewClick) return;
    const slot = event.target.closest?.("[data-homepage-slot]");
    if (!slot) return;
    event.preventDefault();
    selectedSlot = SLOTS.indexOf(slot.dataset.homepageSlot);
    selectedMode = "hero";
    setTab("hero");
    renderStyleEditor();
    decoratePreview();
    desk.scrollTo({ top: desk.scrollHeight, behavior: "smooth" });
  });
  pageRoot.addEventListener("click", (event) => {
    if (suppressPreviewClick) return;
    const slot = event.target.closest?.("[data-homepage-game-slot]");
    if (!slot) return;
    event.preventDefault();
    selectedSlot = Number(slot.dataset.homepageGameSlot);
    selectedMode = "games";
    setTab("games");
    renderStyleEditor();
    decoratePreview();
    desk.scrollTo({ top: desk.scrollHeight, behavior: "smooth" });
  });
  pageRoot.addEventListener("click", (event) => {
    if (event.target.closest?.("a, button")) event.preventDefault();
  });
  new MutationObserver(() => {
    decoratePreview();
    updatePreviewNavigation();
    stageStatus.textContent = "Preview updated";
  }).observe(pageRoot.querySelector("[data-page-preview-content]"), { childList: true });

  form.addEventListener("page:metadata-field-applied", (event) => {
    if (!Object.values(fieldNames).includes(event.detail.name)) return;
    state = readState();
    renderAll();
  });
  state = readState();
  // Existing collaborative drafts may have legacy sport values or an empty
  // panel inherited from Wagtail. Restore the published lineup when there
  // are no draft selections, then persist one coherent editor state.
  const activeSportIds = sports.map(([value]) => value);
  const supportedSports = [...new Set((Array.isArray(state.games.sports) ? state.games.sports : [])
    .filter((sport) => activeSportIds.includes(sport)))];
  if (state.games.enabled && !supportedSports.length) supportedSports.push(...activeSportIds);
  const normalizedGames = {
    ...state.games,
    sports: supportedSports,
    articles: Array.isArray(state.games.articles) && state.games.articles.some(Boolean)
      ? state.games.articles : initial.games.articles,
  };
  if (JSON.stringify(state.games) !== JSON.stringify(normalizedGames)) {
    const field = form.elements.homepage_games;
    field.value = JSON.stringify(normalizedGames);
    field.dispatchEvent(new Event("input", { bubbles: true }));
    state = readState();
  }
  renderAll();
  updatePreviewNavigation();
  stageStatus.textContent = "Ready to edit";
  preview.mount();
  preview.refreshInitialDoc();
  setupRevisionHistory(form, {
    formDataBeforeRestore: () => new FormData(form),
    onHistoryModeChange: (active) => form.classList.toggle("page-editor--history", active),
    async onPreviewRevision(revisionId, isCurrent) {
      const data = new FormData(form);
      if (!isCurrent) data.set("revision", revisionId);
      const { html } = await fetchPreviewHtml(form.dataset.previewUrl, data);
      if (html) replacePagePreviewHtml(pageRoot, html);
    },
  });
  setupManualRevisionSave(form, { formDataForSave: () => new FormData(form) });
  setupWagtailHandoff(form, {
    formDataForSave: () => new FormData(form),
    beforeSave: () => { pageEditorState.users.kickOtherUsers(); return pageEditorState.users.waitForOtherUsersToLeave(); },
  });

  form.querySelector("[data-homepage-publish]")?.addEventListener("click", async (event) => {
    if (!window.confirm("Publish the homepage now? Selected Ready stories will also be published.")) return;
    const button = event.currentTarget;
    button.disabled = true;
    button.textContent = "Publishing…";
    try {
      const response = await fetch(form.dataset.publishUrl, { method: "POST", credentials: "same-origin", body: new FormData(form) });
      const payload = await response.json();
      if (!response.ok || !payload.ok) throw new Error(Object.entries(payload.errors || {}).map(([name, messages]) => `${name}: ${messages.join(", ")}`).join("\n") || "Could not publish homepage.");
      stageStatus.textContent = "Homepage published";
      form.dispatchEvent(new CustomEvent("editor:revision-saved"));
      button.textContent = "Published";
    } catch (error) {
      window.alert(error.message);
      button.textContent = "Publish homepage";
    } finally {
      button.disabled = false;
    }
  });
  document.addEventListener("editor-save-failed", (event) => {
    const message = Object.values(event.detail || {}).flat()
      .map((item) => typeof item === "string" ? item : item?.message)
      .find(Boolean);
    stageStatus.textContent = message || "Preview could not update. Check your changes.";
  });
});

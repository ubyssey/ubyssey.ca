// Footnotes

// Note: Footnotes are currently excluded from wider page history, but work locally

import { useEffect, useRef, useState } from "react";
import * as Y from "yjs";
import { Schema } from "prosemirror-model";
import { EditorState, Plugin, TextSelection } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { baseKeymap } from "prosemirror-commands";
import { history, redo, undo } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import { schema as basicSchema } from "prosemirror-schema-basic";
import { createRoot } from "react-dom/client";
import { v4 as uuidv4 } from "uuid";

import { cssEscape } from "./comments.jsx";
import { markRangeAtCursor } from "../marks.js";
import { newSharedText, updateSharedText } from "../../collaboration/shared_values.js";
import { pageEditorState } from "../../state.js";

export function setupFootnoteSidebar(root, { getViews, footnoteTexts }) {
  const pageShadowRoot = document.querySelector("[data-page-shadow]")?.shadowRoot;
  const reactRoot = createRoot(root);
  let renderedFootnotes = null;
  let historyFootnotes = null;

  const focusFootnote = (footnoteId) => {
    const input = root.querySelector(`[data-footnote-id="${cssEscape(footnoteId)}"]`);
    if (!input) return false;

    // Potentially add depth to bottom of footnotes so we can scroll the lowest footnote to the middle
    const rootRect = root.getBoundingClientRect();
    const inputRect = input.getBoundingClientRect();
    const centeredTop = root.scrollTop + inputRect.top - rootRect.top - (root.clientHeight - inputRect.height) / 2;
    root.scrollTo({ top: Math.max(0, centeredTop), behavior: "smooth" });
    input.focus({ preventScroll: true });
    return true;
  };

  pageShadowRoot.addEventListener("click", (event) => {
    const anchor = event.target.closest?.('[data-footnote-id][data-footnote-anchor="true"]');
    if (!anchor || !pageShadowRoot.contains(anchor)) return;

    event.preventDefault();
    focusFootnote(anchor.dataset.footnoteId);
  });

  const update = () => {
    const footnotes = historyFootnotes ?? getViews().flatMap((view) => collectFootnotes(view));
    if (sameFootnoteStructure(footnotes, renderedFootnotes)) return;
    renderedFootnotes = footnotes;

    reactRoot.render(
      <FootnotePanel
        footnotes={footnotes}
        footnoteTexts={footnoteTexts}
        getViews={getViews}
        readOnly={historyFootnotes !== null}
      />,
    );
  };

  const resetFootnoteColoursButton = document.querySelector('[data-reset-footnote-colour-button]');
  resetFootnoteColoursButton.addEventListener("click", (event) => {
    event.preventDefault();
    window.confirm("Are you sure?");

    let footnotes = historyFootnotes ?? getViews().flatMap((view) => collectFootnotes(view));
    footnotes.forEach((footnote) => {
      updateFootnote(null, footnote.footnoteId, { colour: "red" }, getViews)
    })
  })

  footnoteTexts?.observe(update);
  update();
  return {
    update,
    // Switches between current and historical footnotes for the view
    setHistoryFootnotes(footnotes) {
      const details = root.closest('details[data-sidebar-accordion-key="footnotes"]');
      if (historyFootnotes === null && footnotes !== null && details) details.open = true;
      historyFootnotes = footnotes;
      renderedFootnotes = null;
      update();
    },
  };
}

function sameFootnoteStructure(footnotes, renderedFootnotes) {
  // Only rerender if structure of footnotes changed
  return Boolean(renderedFootnotes)
    && footnotes.length === renderedFootnotes.length
    && footnotes.every((footnote, index) => (
      footnote.footnoteId === renderedFootnotes[index].footnoteId
      && footnote.colour === renderedFootnotes[index].colour
    ));
}

// Footnote UI on left sidebar
function FootnotePanel({ footnotes, footnoteTexts, getViews, readOnly }) {
  if (!footnotes.length) return null;

  return (
    <section className="pm-footnote-panel">
      {footnotes.map((footnote, index) => (
        <Footnote
          key={footnote.footnoteId}
          footnote={footnote}
          number={index + 1}
          footnoteTexts={footnoteTexts}
          getViews={getViews}
          readOnly={readOnly}
        />
      ))}
    </section>
  );
}

function Footnote({ footnote, number, footnoteTexts, getViews, readOnly }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const buttonRef = useRef(null);
  const menuRef = useRef(null);

  useEffect(() => {
    if (readOnly) setMenuOpen(false);
  }, [readOnly]);

  useEffect(() => {
    if (!menuOpen || readOnly) return;

    const closeOnOutsideClick = (event) => {
      if (!menuRef.current.contains(event.target) && !buttonRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    };

    const closeOnEscape = (event) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };

    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);

    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  
  }, [menuOpen, readOnly]);

  return (
    <div className="pm-footnote">
      <div 
        className="pm-footnote-button-wrapper"
        onMouseEnter={(event) => {
          event.preventDefault();
          if (!readOnly) setMenuOpen(true);
        }}
        onMouseLeave={(event) => {
          event.preventDefault();
          setMenuOpen(false);
        }}
      >
        <button
          ref={buttonRef}
          type="button"
          className={`pm-footnote-button pm-footnote-colour--${footnote.colour || "red"}`}
          onClick={() => focusPreviewFootnote(footnote.footnoteId)}
        >
          {number}
        </button>
        {menuOpen && !readOnly && (
          <div className="pm-footnote-colour-menu" ref={menuRef}>
            {["red", "yellow", "green"].map((option) => (
              <button
                key={option}
                type="button"
                className={`pm-footnote-colour--${option}`}
                onClick={() => {
                  updateFootnote(null, footnote.footnoteId, { colour: option }, getViews);
                  setMenuOpen(false);
                }}
              />
            ))}
          </div>
        )}
      </div>
      {readOnly ? (
        <div className="pm-footnote-editor"><div className="ProseMirror" data-footnote-id={footnote.footnoteId} tabIndex={-1}>{footnote.text}</div></div>) : (
        <FootnoteText footnote={footnote} footnoteTexts={footnoteTexts} getViews={getViews} />
      )}
    </div>
  );
}

// Individual footnote editor
function FootnoteText({ footnote, footnoteTexts, getViews }) {
  const ref = useRef(null);
  const currentSharedText = footnoteTexts?.get(footnote.footnoteId);
  const sourceInstance = footnote.view.streamSource?.instance;

  useEffect(() => {
    const sharedText = currentSharedText instanceof Y.Text ? currentSharedText : sharedFootnoteText(footnote, footnoteTexts);
    let cancelled = false;
    let observer = null;
    let view = null;

    if (cancelled || !ref.current) return;

    view = new EditorView(ref.current, {
      state: EditorState.create({
        doc: linkFootnoteDoc(footnoteDoc(sharedText.toString())),
        plugins: [history(), footnoteLinkPlugin(), footnoteKeymap(), keymap(baseKeymap)],
      }),
      dispatchTransaction(transaction) {
        view.updateState(view.state.apply(transaction));
        if (transaction.docChanged && !transaction.getMeta("footnoteLinkRefresh")) {
          updateSharedText(footnoteTexts, sharedText, footnoteText(view));

          const linkedDoc = linkFootnoteDoc(view.state.doc);
          if (!linkedDoc.eq(view.state.doc)) view.dispatch(view.state.tr
            .replaceWith(0, view.state.doc.content.size, linkedDoc.content)
            .setMeta("addToHistory", false)
            .setMeta("footnoteLinkRefresh", true));
        }
      },
      attributes: {
        "data-footnote-id": footnote.footnoteId,
      },
    });

    observer = () => {
      queueMicrotask(() => {
        if(cancelled) return;
        const nextText = sharedText.toString();

        if (nextText !== footnoteText(view)) {
          const selection = Math.min(view.state.selection.from, nextText.length + 1);
          const tr = view.state.tr.replaceWith(0, view.state.doc.content.size, linkFootnoteDoc(footnoteDoc(nextText)).content);

          view.dispatch(tr
            .setSelection(TextSelection.create(tr.doc, selection))
            .setMeta("addToHistory", false));
        }
        updateFootnote(sourceInstance, footnote.footnoteId, { text: nextText }, getViews);
      });
    };
    
    sharedText.observe(observer);
    observer();

    return () => {
      cancelled = true;
      if (observer) sharedText.unobserve(observer);
      if (view) view.destroy();
    };
  }, [footnote.footnoteId, sourceInstance, currentSharedText, footnoteTexts, getViews]);

  return <div className="pm-footnote-editor" ref={ref} />;
}

const footnoteTextSchema = new Schema({
  nodes: basicSchema.spec.nodes,
  marks: basicSchema.spec.marks,
});

function sharedFootnoteText(footnote, footnoteTexts) {
  if (!footnoteTexts) return newSharedText(footnote.text);

  if (!(footnoteTexts.get(footnote.footnoteId) instanceof Y.Text)) {
    footnoteTexts.set(footnote.footnoteId, newSharedText(footnote.text));
  }
  return footnoteTexts.get(footnote.footnoteId);
}

function footnoteDoc(text) {
  return footnoteTextSchema.node("doc", null, [
    footnoteTextSchema.node("paragraph", null, text ? footnoteTextSchema.text(text) : null),
  ]);
}

function footnoteText(view) {
  return view.state.doc.textBetween(0, view.state.doc.content.size, "\n");
}

function footnoteKeymap() {
  return keymap({
    "Mod-z": undo,
    "Mod-Z": undo,
    "Mod-Shift-z": redo,
    "Mod-Shift-Z": redo,
  });
}

function footnoteLinkPlugin() {
  return new Plugin({
    props: {
      handleDOMEvents: {
        mousedown(_view, event) {
          const link = event.target.closest?.("a[href]");
          if (!link) return false;

          event.preventDefault();
          window.open(link.href, "_blank", "noopener,noreferrer");
          return true;
        },
      },
    },
  });
}

function linkFootnoteDoc(doc) {
  const linkMark = footnoteTextSchema.marks.link;
  let tr = null;

  doc.descendants((node, pos) => {
    if (!node.isText) return true;
    for (const match of node.text.matchAll(/\bhttps?:\/\/[^\s<]+/g)) {
      const from = pos + match.index;
      const to = from + match[0].length;
      tr = (tr || EditorState.create({ doc }).tr).addMark(from, to, linkMark.create({ href: match[0] }));
    }
    return true;
  });

  return tr ? tr.doc : doc;
}

function focusPreviewFootnote(footnoteId) {
  const shadowRoot = document.querySelector("[data-page-shadow]")?.shadowRoot;
  const footnote = shadowRoot?.querySelector(`[data-footnote-id="${cssEscape(footnoteId)}"][data-footnote-anchor="true"]`);
  if (!footnote) return;

  footnote.setAttribute("tabindex", "-1");
  footnote.scrollIntoView({ block: "center", inline: "nearest" });
  footnote.focus({ preventScroll: true });
}

export function readFootnoteAttrs(dom) {
  return {
    footnoteId: dom.getAttribute("data-footnote-id"),
    text: dom.getAttribute("data-footnote-text") || "",
    colour: dom.getAttribute("data-footnote-colour") || null,
    anchor: dom.getAttribute("data-footnote-anchor") === "true",
  };
}

export const footnoteMarkSpec = {
  inclusive: false,
  attrs: {
    footnoteId: { default: null },
    text: { default: "" },
    colour: { default: null },
    anchor: { default: false },
  },
  parseDOM: [{
    tag: "span[data-footnote-id]",
    getAttrs: readFootnoteAttrs,
  }],
  toDOM(mark) {
    const attrs = mark.attrs;
    return ["span", {
      "data-footnote-id": attrs.footnoteId || "",
      "data-footnote-text": attrs.text || "",
      "data-footnote-anchor": attrs.anchor ? "true" : "false",
      "data-footnote-colour": attrs.colour || "",
    }, 0];
  },
};

// Zero width space, which is why footnotes don't highlight when you drag over them
// Originally used spaces but things got weird with spacing when footnotes got to double digits
// Still might be worth switching back to, if we can still use the ::before/::after cursor placement 
const FOOTNOTE_ANCHOR_TEXT = "\u200b";

export function startFootnoteCommand(footnoteMark) {
  return (state, dispatch) => {
    if (pageEditorState.footnotesFrozen) return false;

    const { empty, $from } = state.selection;
    if (!empty) return false;

    const activeMark = footnoteMark.isInSet(state.storedMarks || $from.marks());
    if (!dispatch) return true;

    if (activeMark) {
      const range = markRangeAtCursor(state, footnoteMark, activeMark.attrs);
      let tr = state.tr.removeStoredMark(footnoteMark);
      if (range) tr = activeMark.attrs.anchor ? tr.delete(range.from, range.to) : tr.removeMark(range.from, range.to, footnoteMark);
      dispatch(tr.setMeta("addToHistory", false).scrollIntoView());
      return true;
    }

    const marks = state.storedMarks || $from.marks();
    const footnoteId = uuidv4();
    const mark = footnoteMark.create({ footnoteId, text: "", colour: "red", anchor: true });
    dispatch(state.tr
      .replaceSelectionWith(state.schema.text(FOOTNOTE_ANCHOR_TEXT, [...marks.filter((item) => item.type !== footnoteMark), mark]), false)
      .removeStoredMark(footnoteMark)
      .setMeta("addToHistory", false)
      .scrollIntoView());
    return true;
  };
}

function collectFootnotes(view) {
  const footnotes = new Map();
  visitFootnoteMarks(view, ({ mark }) => {
    if (footnotes.has(mark.attrs.footnoteId)) return;
    footnotes.set(mark.attrs.footnoteId, {
      footnoteId: mark.attrs.footnoteId,
      text: mark.attrs.text || "",
      colour: mark.attrs.colour || "red",
      view,
    });
  });
  return Array.from(footnotes.values());
}

function updateFootnote(sourceInstance, footnoteId, changes, getViews) {
  const targetViews = sourceInstance ? getViews().filter((targetView) => targetView.streamSource?.instance === sourceInstance) : getViews();
  let changed = false;
  for (const targetView of targetViews) {
    const ranges = [];
    const footnoteMark = visitFootnoteMarks(targetView, ({ mark, from, to }) => {
      if (mark.attrs.footnoteId === footnoteId && Object.entries(changes).some(([key, value]) => mark.attrs[key] !== value)) {
        ranges.push({ from, to, attrs: mark.attrs });
      }
    });
    if (!footnoteMark || !ranges.length) continue;

    let tr = targetView.state.tr;
    for (const range of ranges) {
      tr = tr
      .removeMark(range.from, range.to, footnoteMark)
      .addMark(range.from, range.to, footnoteMark.create({ ...range.attrs, ...changes }));
    }
    targetView.dispatch(tr);
    changed = true;
  }
  return changed;
}

function removeFootnote(view, footnoteId) {
  const ranges = [];
  const footnoteMark = visitFootnoteMarks(view, ({ mark, node, from, to }) => {
    if (mark.attrs.footnoteId === footnoteId) ranges.push({ from, to, removeText: mark.attrs.anchor || node.text === FOOTNOTE_ANCHOR_TEXT });
  });
  if (!footnoteMark || !ranges.length) return false;

  let tr = view.state.tr;
  for (const range of ranges.reverse()) {
    tr = range.removeText
      ? tr.delete(range.from, range.to)
      : tr.removeMark(range.from, range.to, footnoteMark);
  }
  view.dispatch(tr.removeStoredMark(footnoteMark).scrollIntoView());
  return true;
}

function visitFootnoteMarks(view, callback) {
  const footnoteMark = view.state.schema.marks.footnote;
  if (!footnoteMark) return null;

  view.state.doc.descendants((node, pos) => {
    if (!node.isText) return true;
    const mark = footnoteMark.isInSet(node.marks);
    if (mark?.attrs?.footnoteId) callback({ mark, node, from: pos, to: pos + node.nodeSize });
    return true;
  });
  return footnoteMark;
}

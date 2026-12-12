// Prosemirror Toolbar
// https://prosemirror.net/examples/menu/

import { createRoot } from "react-dom/client";
import { setBlockType, toggleMark } from "prosemirror-commands";
import { undo, redo } from "prosemirror-history";
import { startFootnoteCommand, startCommentCommand } from "./annotations/index.js";
import { promptLinkCommand } from "./link_dialog.jsx";
import { suggestionModeIsActive, toggleSuggestionMode } from "./plugins.js";

const SHOW_LAYOUT_OPTIONS_STORAGE_KEY = "manuscript-show-layout-options";
const LAYOUT_OPTION_STORAGE_KEY = "manuscript-layout-option";
const USE_TOOLBAR_ICONS_STORAGE_KEY = "manuscript-use-toolbar-icons";

const TOOLBAR_ITEMS = [
  ["undo", "↶", "Undo"],
  ["redo", "↷", "Redo"],
  ["bold", "B", "Bold"],
  ["italic", "I", "Italic"],
  ["underline", "U", "Underline"],
  ["heading3", "h3", "Heading 3"],
  ["link", "Link", "Insert link"],
  // Can't figure out why these two don't work with history
  //["bulletList", "•", "Bullet list"],
  //["orderedList", "1.", "Ordered list"],
  ["comment", "Comment", "Comment"],
  ["suggestionMode", "Suggest", "Toggle suggestion mode"],
  ["footnote", "Footnote", "Footnote"],
];

const TOOLBAR_ICONS = {
  undo: "arrow-undo-outline",
  redo: "arrow-redo-outline",
  link: "link-outline",
  comment: "chatbox-ellipses-outline",
  insert: "add-sharp",
  edit: "pencil-outline",
  moveUp: "arrow-up-outline",
  moveDown: "arrow-down-outline",
  delete: "trash-outline",
  left: "chevron-back-sharp",
  right: "chevron-forward-sharp",
};

function layoutOptions(key) {
  // Should make this work for homepage etc
  window.localStorage.setItem(LAYOUT_OPTION_STORAGE_KEY, key);
  document.querySelector(".manuscript-editor").setAttribute("data-manuscript-sidebars-hidden", key);
}

export function createEditorToolbar(root, {
  view = null,
  onViewChange = () => {},
  history = null,
  onHistoryCommand = () => {},
  renderExtraControls = () => null,
  renderRightControls = () => null,
  toolbarItems = TOOLBAR_ITEMS,
} = {}) {
  if (!root) return null;

  let activeView = view;
  const reactRoot = createRoot(root);

  function update() {
    const useToolbarIcons = window.localStorage.getItem(USE_TOOLBAR_ICONS_STORAGE_KEY) === "true";
    reactRoot.render(
      <EditorToolbar
        view={activeView}
        history={history}
        onHistoryCommand={onHistoryCommand}
        extraControls={renderExtraControls(useToolbarIcons)}
        rightControls={renderRightControls()}
        layoutControls={renderLayoutControls(update)}
        toolbarItems={toolbarItems}
        useToolbarIcons={useToolbarIcons}
        refresh={update}
      />,
    );
  }

  function runHistory(key) {
    if (history && ["undo", "redo"].includes(key)) {
      if (!history[key]()) return false;
      activeView?.dom.focus({ preventScroll: true });
      onHistoryCommand();
      update();
      return true;
    }
    const command = activeView && toolbarCommand(activeView, key);
    if (!command || !command(activeView.state, activeView.dispatch, activeView)) return false;

    activeView.dom.focus({ preventScroll: true });
    onHistoryCommand();
    update();
    return true;
  }

  // Layout Options Toggle
  const showLayoutOptionsToggle = document.querySelector("#show-layout-options-toggle");

  const setShowLayoutOptions = () => {
    window.localStorage.setItem(SHOW_LAYOUT_OPTIONS_STORAGE_KEY, String(showLayoutOptionsToggle.checked));
  };

  showLayoutOptionsToggle.checked = window.localStorage.getItem(SHOW_LAYOUT_OPTIONS_STORAGE_KEY) == "true";

  showLayoutOptionsToggle.addEventListener("change", () => {
    setShowLayoutOptions();
    update();
  })

  let currentLayoutOption = window.localStorage.getItem(LAYOUT_OPTION_STORAGE_KEY);
  if(currentLayoutOption == null || currentLayoutOption == undefined) {
    window.localStorage.setItem(LAYOUT_OPTION_STORAGE_KEY, "none");
    currentLayoutOption = "none";
  }
  layoutOptions(currentLayoutOption);

  // Toolbar Icons Toggle
  const useToolbarIconsToggle = document.querySelector("#use-toolbar-icons-toggle");

  const useToolbarIcons = () => {
    window.localStorage.setItem(USE_TOOLBAR_ICONS_STORAGE_KEY, String(useToolbarIconsToggle.checked));
    update();
  };

  useToolbarIconsToggle.checked = window.localStorage.getItem(USE_TOOLBAR_ICONS_STORAGE_KEY) === "true";
  useToolbarIconsToggle.addEventListener("change", useToolbarIcons);

  update();
  return {
    setView(nextView) {
      activeView = nextView;
      onViewChange(nextView);
      update();
    },
    runHistory,
    update,
    destroy() {
      reactRoot.unmount();
    },
  };
}

function EditorToolbar({ view, history, onHistoryCommand, refresh, extraControls, rightControls, layoutControls, toolbarItems, useToolbarIcons }) {

  return (
    <div className="pm-editor-toolbar">
      <div className="pm-editor-toolbar__tools">
        {toolbarItems.map(([key, label, title]) => {
          const historyAction = history && ["undo", "redo"].includes(key);
          const command = view && toolbarCommand(view, key);
          const enabled = historyAction ? history[key === "undo" ? "canUndo" : "canRedo"]() : Boolean(command && command(view.state));
          const active = view ? toolbarItemIsActive(view, key) : false;

          return (
            <button
              key={key}
              type="button"
              className={`pm-editor-toolbar__button pm-editor-toolbar__button--${key}`}
              title={title}
              aria-label={title}
              aria-pressed={String(active)}
              disabled={!enabled}
              onMouseDown={(event) => { event.preventDefault(); }}
              onClick={() => {
                const handled = historyAction ? history[key]() : command?.(view.state, view.dispatch, view);
                if (handled) {
                  view.focus();
                  if (["undo", "redo"].includes(key)) onHistoryCommand();
                  refresh();
                }
              }}
            >
              <ToolbarButtonLabel action={key} label={label} useIcons={useToolbarIcons} />
            </button>
          );
        })}
        {extraControls}
        {window.localStorage.getItem(SHOW_LAYOUT_OPTIONS_STORAGE_KEY) == "true" && layoutControls}
      </div>
      {rightControls && <div className="pm-editor-toolbar__selection">{rightControls}</div>}
    </div>
  );
}

export function ToolbarButtonLabel({ action, label, useIcons }) {
  const icon = useIcons && TOOLBAR_ICONS[action];
  return icon ? <ion-icon name={icon}/> : label;
}

function toolbarItemIsActive(view, key) {
  if (key === "suggestionMode") return suggestionModeIsActive();
  if (key === "footnote") return false;

  const { state } = view;
  const markNames = { bold: "strong", italic: "em", underline: "underline", link: "link" };
  const headingLevel = key === "heading3" ? 3 : null;
  const mark = state.schema.marks[markNames[key]];
  const nodeType = headingLevel ? state.schema.nodes.heading : null;

  if (mark) {
    const { from, $from, to, empty } = state.selection;
    if (empty) {
      return Boolean(mark.isInSet(state.storedMarks || $from.marks()));
    }
    if (key === "link") return false;
    return state.doc.rangeHasMark(from, to, mark);
  }

  if (!nodeType) return false;

  const { from, $from, to } = state.selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    const node = $from.node(depth);
    if (node.type === nodeType) return headingLevel ? node.attrs.level === headingLevel : true;
  }

  let active = false;
  if (to > from) {
    state.doc.nodesBetween(from, to, (node) => {
      if (node.type !== nodeType) return true;
      if (headingLevel && node.attrs.level !== headingLevel) return true;
      active = true;
      return false;
    });
  }
  return active;
}

function toolbarCommand(view, key) {
  if (view.annotationsEnabled === false && ["comment", "suggestionMode", "footnote"].includes(key)) return null;
  const { schema } = view.state;
  // We don't use YJS history cause each RichText block has it's own EditorView, Prosemirror History is used for Page Fields for Direct Django Forms
  const sharedHistory = view.streamSource?.instance.history;
  const commands = {
    suggestionMode: (_state, dispatch) => {
      if (dispatch) toggleSuggestionMode();
      return true;
    },
    undo: sharedHistory ? sharedHistoryCommand(sharedHistory, "undo") : undo,
    redo: sharedHistory ? sharedHistoryCommand(sharedHistory, "redo") : redo,
    bold: schema.marks.strong && toggleMark(schema.marks.strong),
    italic: schema.marks.em && toggleMark(schema.marks.em),
    underline: schema.marks.underline && toggleMark(schema.marks.underline),
    // setBlockType is a Prosemirror function and is unrelated to wagtail blocks
    heading3: schema.nodes.heading && schema.nodes.paragraph && (toolbarItemIsActive(view, "heading3")
      ? setBlockType(schema.nodes.paragraph)
      : setBlockType(schema.nodes.heading, { level: 3 })),
    link: schema.marks.link && promptLinkCommand(schema.marks.link),
    // Disabled for now as I can't get them to work with history properly
    //bulletList: schema.nodes.bullet_list && wrapInList(schema.nodes.bullet_list),
    //orderedList: schema.nodes.ordered_list && wrapInList(schema.nodes.ordered_list),
    comment: schema.marks.comment && startCommentCommand(schema.marks.comment),
    footnote: schema.marks.footnote && startFootnoteCommand(schema.marks.footnote),
  };
  return commands[key] || null;
}

// Adapts stream history to Prosemirror commands
function sharedHistoryCommand(history, action) {
  return (_state, dispatch) => {
    if (!dispatch) return action === "undo" ? history.canUndo() : history.canRedo();
    return history[action]();
  };
}

function renderLayoutControls(update) {
  const currentLayout = window.localStorage.getItem(LAYOUT_OPTION_STORAGE_KEY);
  
  // Given the clicked button key, and current layout, return the next layout
  const nextLayout = {
    left: { none: "left", left: "none", right: "both", both: "right" },
    right: { none: "right", left: "both", right: "none", both: "left" },
  };

  return (
    <>
      <span className="pm-editor-toolbar__separator" aria-hidden="true"></span>
      {[["left", "Left"], ["right", "Right"]].map(([key, title]) => (
        <button
          key={key}
          title={`Hide ${title} sidebar`}
          aria-pressed={currentLayout === key || currentLayout === "both"}
          type="button"
          className={`pm-editor-toolbar__button pm-editor-toolbar__button--${key}`}
          onClick={() => {
            layoutOptions(nextLayout[key][currentLayout]);
            update();
          }}
        >
          <ToolbarButtonLabel action={key} label={title} useIcons />
        </button>
      ))}
    </>
  );
}

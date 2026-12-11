export { setupCommentSidebar } from "./comments.jsx";
export {
  commentMarkSpec,
  suggestionMarkSpec,
  commentSuggestion,
  createSuggestionMark,
  appendThreadComment,
  acceptSuggestion,
  rejectSuggestion,
  removeAnnotationThread,
  startCommentCommand,
  startCommentOnSelection,
  TEXT_SELECTION_COMMENT_BUBBLE_HIDE_META,
} from "./comment_model.js";
export {
  footnoteMarkSpec,
  setupFootnoteSidebar,
  startFootnoteCommand,
} from "./footnotes.jsx";
export {
  highlightMarkSpec,
  toggleHighlightCommand,
} from "./highlights.js";
export { markRangeAtCursor, marksAtCursor } from "../marks.js";

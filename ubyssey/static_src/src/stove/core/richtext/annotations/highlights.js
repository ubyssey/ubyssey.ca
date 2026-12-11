// Highlights

import { v4 as uuidv4 } from "uuid";
//import { TEXT_SELECTION_COMMENT_BUBBLE_HIDE_META } from "./comment_model";

const highlightColours = [
    "rgb(255, 0, 0)",
    "rgb(0, 255, 0)",
    "rgb(0, 0, 255)",
]

export const highlightMarkSpec = {
    inclusive: false,
    attrs: {
        colour: { default: "rgb(0, 0, 0)" },
    },
    parseDOM: [
        {
            tag: "span[data-highlight-mark]"
        },
        {
            style: "background-color",
            getAttrs: (dom) => { return dom.style.backgroundColor || "rgb(0, 0, 0)" },
        }
    ],
    toDOM(mark) {
        const attrs = mark.attrs;
        return ["span", {
            "data-highlight-mark": true,
            "style": `background-color: ${attrs.colour}`,
        }, 0];
    },
};

export function toggleHighlightCommand(highlightMark) {
    return (state, dispatch) => {
        const { from, to, empty } = state.selection;
        if (empty) return false;
        if (!dispatch) return true;

        if (highlightMark.isInSet(state.storedMarks || state.selection.$from.marks())) {
            dispatch(state.tr.removeMark(from, to, highlightMark))
            return true;
        }

        const threadId = uuidv4();
        dispatch(state.tr
        .addMark(from, to, highlightMark.create({ threadId, colour: "#00ff00" }))
        .setMeta("skipPreview", true));
        //.setMeta(TEXT_SELECTION_COMMENT_BUBBLE_HIDE_META, true));
        return true;
    };
}

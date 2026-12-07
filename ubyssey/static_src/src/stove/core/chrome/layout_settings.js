
// Zoom

const ARTICLE_ZOOM_LEVEL_KEY = "article-zoom-level-key";
const EDITOR_ZOOM_LEVEL_KEY = "editor-zoom-level-key";
const TOOLBAR_ZOOM_LEVEL_KEY = "toolbar-zoom-level-key";

export function setZoomLevels(shadowHost) {
    const article_zoom_level = document.getElementById("article-zoom-level");
    const editor_zoom_level = document.getElementById("editor-zoom-level");
    const toolbar_zoom_level = document.getElementById("toolbar-zoom-level");
    article_zoom_level.value = window.localStorage.getItem(ARTICLE_ZOOM_LEVEL_KEY) ?? "1";
    editor_zoom_level.value = window.localStorage.getItem(EDITOR_ZOOM_LEVEL_KEY) ?? "1";
    toolbar_zoom_level.value = window.localStorage.getItem(TOOLBAR_ZOOM_LEVEL_KEY) ?? "1";
    shadowHost.host.style.setProperty("zoom", article_zoom_level.value);
    document.documentElement.style.setProperty("zoom", editor_zoom_level.value);
    document.documentElement.style.setProperty("--zoom", editor_zoom_level.value);
    shadowHost.host.style.setProperty("--article-zoom", article_zoom_level.value);
    shadowHost.host.style.setProperty("--toolbar-zoom", toolbar_zoom_level.value);
    shadowHost.host.style.setProperty("--editor-zoom", editor_zoom_level.value);

    article_zoom_level.addEventListener("change", () => {
        shadowHost.host.style.setProperty("zoom", article_zoom_level.value);
        shadowHost.host.style.setProperty("--article-zoom", article_zoom_level.value);
        window.localStorage.setItem(ARTICLE_ZOOM_LEVEL_KEY, article_zoom_level.value);
    });

    editor_zoom_level.addEventListener("change", () => {
        document.documentElement.style.setProperty("zoom", editor_zoom_level.value);
        document.documentElement.style.setProperty("--zoom", editor_zoom_level.value);
        shadowHost.host.style.setProperty("--editor-zoom", editor_zoom_level.value);
        window.localStorage.setItem(EDITOR_ZOOM_LEVEL_KEY, editor_zoom_level.value);
    });

    toolbar_zoom_level.addEventListener("change", () => {
        shadowHost.host.style.setProperty("--toolbar-zoom", toolbar_zoom_level.value);
        window.localStorage.setItem(TOOLBAR_ZOOM_LEVEL_KEY, toolbar_zoom_level.value);
    })
}

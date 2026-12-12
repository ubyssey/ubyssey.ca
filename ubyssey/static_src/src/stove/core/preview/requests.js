// Preview HTML fetcher helper

export async function fetchPreviewHtml(url, formData, signal = null) {
  const response = await fetch(url, {
    method: "POST",
    body: formData,
    credentials: "same-origin",
    signal,
  });

  let payload;
  try {
    payload = await response.json();
  } catch (_error) {
    payload = {};
  }

  if (!formData.get("revision") && !response.ok) {
    document.dispatchEvent(new CustomEvent("editor-save-failed", { detail: payload.errors || {} }));
  }

  return {
    html: response.ok && payload.html ? payload.html : null,
  };
}

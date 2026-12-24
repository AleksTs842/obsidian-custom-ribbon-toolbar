import type { App, MarkdownView } from 'obsidian';

interface ScrollableMode {
  applyScroll?(value: number): void;
}

export async function setEditMode(
  view: MarkdownView,
  onChanged?: () => void,
  signal?: AbortSignal,
): Promise<void> {
  const state = view.getState();
  state.mode = 'source';
  state.source = false;
  await view.setState(state, { history: false });
  if (signal?.aborted || !view.containerEl.isConnected) return;
  onChanged?.();
  const editor = view.editor;
  if (!editor) return;
  editor.focus();
  try {
    editor.scrollIntoView({ from: { line: 0, ch: 0 }, to: { line: 0, ch: 0 } }, true);
  } catch {
    // The editor may not be ready yet.
  }
}

export function scrollToTop(view: MarkdownView): void {
  try {
    (view.currentMode as unknown as ScrollableMode).applyScroll?.(0);
  } catch {
    // Not all view modes expose this method.
  }
}

export function openPluginSettings(app: App, pluginId: string): void {
  const setting = app.setting;
  if (!setting) return;
  setting.open?.();
  setting.openTabById?.(pluginId);
}

const READING_PROPERTIES_CLASS = 'crt-hide-reading-properties';

/** Mirror the reading-view properties preference onto the document body. */
export function applyReadingPropertiesVisibility(hidden: boolean, doc: Document): void {
  doc.body.classList.toggle(READING_PROPERTIES_CLASS, hidden);
}

export function clearReadingPropertiesVisibility(doc: Document): void {
  doc.body.classList.remove(READING_PROPERTIES_CLASS);
}

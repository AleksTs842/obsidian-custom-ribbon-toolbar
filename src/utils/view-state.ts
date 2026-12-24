import { MarkdownView } from 'obsidian';
import type { App, Editor, WorkspaceLeaf, WorkspaceTabs } from 'obsidian';

export interface EditorModeState {
  source: boolean;
  live: boolean;
  reading: boolean;
}

export interface SearchPanelState {
  open: boolean;
  replace: boolean;
}

type Sidebar = App['workspace']['leftSplit'];

interface TabsWithState extends WorkspaceTabs {
  currentTab?: number;
  children?: WorkspaceLeaf[];
}

export function editorForView(view: MarkdownView): Editor | null {
  try {
    return view.getMode() === 'source' ? view.editor ?? null : null;
  } catch {
    return null;
  }
}

export function editorModeState(view: MarkdownView): EditorModeState {
  let mode: string;
  try {
    mode = view.getMode();
  } catch {
    return { source: false, live: false, reading: false };
  }

  let sourceFlag = false;
  try {
    const state = view.getState() as { source?: unknown } | null;
    sourceFlag = state?.source === true;
  } catch {
    sourceFlag = false;
  }

  return {
    source: mode === 'source' && sourceFlag,
    live: mode === 'source' && !sourceFlag,
    reading: mode === 'preview',
  };
}

/** Restore focus to the editor after a modal closes, but only for the active view. */
export function focusEditorIfActive(view: MarkdownView): void {
  try {
    if (!view.containerEl.isConnected) return;
    const active = view.app.workspace.getActiveViewOfType(MarkdownView);
    if (active && active !== view) return;
    view.editor?.focus();
  } catch {
    // The view may be detached or in reading mode.
  }
}

function elementShown(element: HTMLElement): boolean {
  const custom = (element as unknown as { isShown?: () => boolean }).isShown;
  if (typeof custom === 'function') {
    try {
      return custom.call(element);
    } catch {
      // Fall through to the basic checks.
    }
  }
  if (element.hidden || element.classList.contains('is-hidden')) return false;
  if (element.style.display === 'none' || element.style.visibility === 'hidden') return false;
  try {
    const style = element.ownerDocument?.defaultView?.getComputedStyle(element);
    if (style?.display === 'none' || style?.visibility === 'hidden') return false;
  } catch {
    // Computed styles are not available in every context.
  }
  return true;
}

export function searchPanelState(view: MarkdownView): SearchPanelState {
  const panel = view.containerEl?.querySelector<HTMLElement>('.document-search-container');
  if (!panel || !elementShown(panel)) return { open: false, replace: false };
  const replaceInput = panel.querySelector<HTMLElement>('.document-replace-input');
  return {
    open: true,
    replace: !!replaceInput && elementShown(replaceInput),
  };
}

function tabsForLeaf(leaf: WorkspaceLeaf): TabsWithState | null {
  const parent = leaf.parent as TabsWithState | null;
  return parent ?? null;
}

function isCurrentTab(leaf: WorkspaceLeaf): boolean {
  const tabs = tabsForLeaf(leaf);
  if (tabs && typeof tabs.currentTab === 'number' && Array.isArray(tabs.children)) {
    return tabs.children[tabs.currentTab] === leaf;
  }

  const leafEl = leaf.view?.containerEl?.closest('.workspace-leaf');
  if (!leafEl) return false;
  return leafEl.classList.contains('is-active') || leafEl.classList.contains('mod-active');
}

function sidebarForLeaf(app: App, leaf: WorkspaceLeaf): Sidebar | null {
  const tabs = tabsForLeaf(leaf);
  const parent = tabs ? (tabs as unknown as { parent?: unknown }).parent : null;
  if (parent === app.workspace.leftSplit) return app.workspace.leftSplit;
  if (parent === app.workspace.rightSplit) return app.workspace.rightSplit;
  return null;
}

export function isSidebarViewVisible(app: App, viewType: string): boolean {
  let leaves: WorkspaceLeaf[];
  try {
    leaves = app.workspace?.getLeavesOfType(viewType) ?? [];
  } catch {
    return false;
  }

  for (const leaf of leaves) {
    if (!isCurrentTab(leaf)) continue;
    const side = sidebarForLeaf(app, leaf);
    if (side) return !side.collapsed;
    return true;
  }
  return false;
}

export async function toggleSidebarView(app: App, viewType: string): Promise<void> {
  let leaves: WorkspaceLeaf[];
  try {
    leaves = app.workspace?.getLeavesOfType(viewType) ?? [];
  } catch {
    return;
  }

  const visible = leaves.find(leaf => {
    if (!isCurrentTab(leaf)) return false;
    const side = sidebarForLeaf(app, leaf);
    return !side || !side.collapsed;
  });

  if (visible) {
    const side = sidebarForLeaf(app, visible);
    if (side) side.collapse();
    else visible.detach();
    return;
  }

  const existing = leaves[0];
  try {
    if (existing) {
      await app.workspace.revealLeaf(existing);
    } else {
      await app.workspace.ensureSideLeaf(viewType, 'right', { reveal: true, active: true });
    }
  } catch (error) {
    console.error('Custom Ribbon Toolbar: could not toggle sidebar view', viewType, error);
  }
}

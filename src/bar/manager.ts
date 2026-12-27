import { MarkdownView } from 'obsidian';
import type { Editor, EventRef, MarkdownFileInfo, TFile, Workspace } from 'obsidian';
import type { PluginHost } from '../types';
import { isReadingBarExcluded } from '../utils/reading-exclusions';
import { RibbonView } from './ribbon';
import { CompactBar } from './compact';
import { FloatingBar } from './floating';
import { TableContextTracker } from './table-context';
import { updateButtonAvailability, updateButtonStates } from './button';
import { searchPanelState } from '../utils/view-state';
import { closePopoverForElement } from '../utils/anchored-popover';
import { closeMenuForElement } from '../utils/menu';

export class ViewBar {
  private readonly plugin: PluginHost;
  private readonly view: MarkdownView;
  private readonly doc: Document;
  private readonly win: NonNullable<Document['defaultView']>;
  private readonly container: HTMLElement;
  private readonly ribbon: RibbonView;
  private readonly compact: CompactBar;
  private readonly floating: FloatingBar;
  private readonly tableContext: TableContextTracker;
  private destroyed = false;
  private searchObserver: MutationObserver | null = null;
  private searchFrame: number | null = null;
  private searchOpen = false;
  private searchReplace = false;
  private readonly refs: EventRef[] = [];
  private stateFrame: number | null = null;

  constructor(plugin: PluginHost, view: MarkdownView) {
    this.plugin = plugin;
    this.view = view;
    this.doc = view.containerEl.ownerDocument;
    this.win = this.doc.defaultView ?? window;
    this.container = this.doc.createElement('div');
    this.container.className = 'crt-viewbar';
    view.containerEl.insertBefore(this.container, view.contentEl);
    this.ribbon = new RibbonView(plugin, view);
    this.compact = new CompactBar(plugin, view);
    this.floating = new FloatingBar(plugin, view);
    this.tableContext = new TableContextTracker(
      view,
      inTable => this.ribbon.setTableContext(inTable),
    );
    this.container.append(this.ribbon.root, this.compact.root);
    this.observeSearchPanel();
    this.observeEditorState();
    this.refresh();
  }

  private observeEditorState(): void {
    const workspace = this.plugin.app.workspace;
    const schedule = (editor: Editor, info: MarkdownView | MarkdownFileInfo): void => {
      this.editorUpdated(editor, info, true);
    };
    this.refs.push(workspace.on('editor-change', schedule));
  }

  editorUpdated(editor: Editor, info: MarkdownFileInfo, docChanged: boolean): void {
    if (this.destroyed || !this.ownsEditor(editor, info)) return;
    this.tableContext.editorUpdated(docChanged);
    this.scheduleAvailabilityUpdate();
    this.floating.scheduleUpdate();
  }

  private ownsEditor(editor: Editor, info: MarkdownView | MarkdownFileInfo): boolean {
    if (info === this.view) return true;
    try {
      return this.view.editor === editor;
    } catch {
      return false;
    }
  }

  private scheduleAvailabilityUpdate(): void {
    if (this.destroyed || this.stateFrame !== null) return;
    this.stateFrame = this.win.requestAnimationFrame(() => {
      this.stateFrame = null;
      if (this.destroyed) return;
      updateButtonAvailability(this.ribbon.root, this.view);
      updateButtonAvailability(this.compact.root, this.view);
      this.floating.updateAvailability();
    });
  }

  private observeSearchPanel(): void {
    if (typeof this.win.MutationObserver === 'undefined' || !this.view.contentEl) return;
    const initial = searchPanelState(this.view);
    this.searchOpen = initial.open;
    this.searchReplace = initial.replace;
    this.searchObserver = new this.win.MutationObserver(() => this.scheduleSearchCheck());
    this.searchObserver.observe(this.view.contentEl, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'hidden'],
    });
  }

  private scheduleSearchCheck(): void {
    if (this.searchFrame !== null || this.destroyed) return;
    this.searchFrame = this.win.requestAnimationFrame(() => {
      this.searchFrame = null;
      if (this.destroyed) return;
      const state = searchPanelState(this.view);
      if (state.open === this.searchOpen && state.replace === this.searchReplace) return;
      this.searchOpen = state.open;
      this.searchReplace = state.replace;
      this.plugin.refreshActiveStates();
    });
  }

  refresh(): void {
    if (this.destroyed) return;
    closePopoverForElement(this.container);
    closeMenuForElement(this.container);
    this.ribbon.refresh();
    this.compact.refresh();
    this.floating.refresh();
    this.updateMode();
  }

  updateMode(): void {
    if (this.destroyed) return;
    this.tableContext.schedule();
    this.updateVisibility();
    updateButtonStates(this.ribbon.root, this.view);
    updateButtonStates(this.compact.root, this.view);
    this.floating.updateMode();
  }

  refreshVisibility(): void {
    if (this.destroyed) return;
    this.updateVisibility();
    this.floating.updateMode();
  }

  /** Refresh the ribbon context, then return the tabs it currently renders. */
  getVisibleRibbonTabIds(): readonly string[] {
    if (this.destroyed) return [];
    this.tableContext.refreshNow();
    this.updateVisibility();
    if (this.ribbon.root.classList.contains('is-hidden')) return [];
    return this.ribbon.getVisibleTabIds();
  }

  private updateVisibility(): void {
    let mode: string;
    try {
      mode = this.view.getMode();
    } catch {
      return;
    }

    const reading = this.plugin.settings.reading;
    let file: TFile | null = null;
    try {
      file = this.view.file;
    } catch {
      file = null;
    }
    const excluded = reading.mode === 'compact'
      ? isReadingBarExcluded(this.plugin.app, reading.excludedFolders, file)
      : false;

    const ribbonEmpty = this.ribbon.root.classList.contains('is-empty');
    const compactEmpty = this.compact.root.classList.contains('is-empty');
    const showRibbon = mode === 'source' && !ribbonEmpty;
    const showCompact = mode === 'preview'
      && reading.mode === 'compact'
      && !compactEmpty
      && !excluded;

    this.ribbon.root.classList.toggle('is-hidden', !showRibbon);
    this.compact.root.classList.toggle('is-hidden', !showCompact);
    this.container.classList.toggle('crt-viewbar-empty', !showRibbon && !showCompact);
  }

  isConnected(): boolean {
    return this.container.isConnected && this.container.ownerDocument === this.doc;
  }

  belongsToDocument(doc: Document): boolean {
    return this.doc === doc;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    closePopoverForElement(this.container);
    closeMenuForElement(this.container);
    this.searchObserver?.disconnect();
    this.searchObserver = null;
    if (this.searchFrame !== null) {
      this.win.cancelAnimationFrame(this.searchFrame);
      this.searchFrame = null;
    }
    if (this.stateFrame !== null) {
      this.win.cancelAnimationFrame(this.stateFrame);
      this.stateFrame = null;
    }
    const workspace = this.plugin.app.workspace as Workspace & {
      offref?(ref: EventRef): void;
    };
    for (const ref of this.refs) workspace.offref?.(ref);
    this.refs.length = 0;
    this.tableContext.destroy();
    this.ribbon.destroy();
    this.compact.destroy();
    this.floating.destroy();
    this.container.remove();
  }
}

export class BarManager {
  private readonly plugin: PluginHost;
  private readonly bars = new Map<MarkdownView, ViewBar>();
  private timer: number | null = null;

  constructor(plugin: PluginHost) {
    this.plugin = plugin;
  }

  sync(): void {
    const wanted = new Set<MarkdownView>();
    for (const leaf of this.plugin.app.workspace.getLeavesOfType('markdown')) {
      const view = leaf.view;
      if (!(view instanceof MarkdownView)) continue;
      if (!view.file) continue;
      if (!view.contentEl.isConnected) continue;
      wanted.add(view);
      const existing = this.bars.get(view);
      if (existing && !existing.isConnected()) {
        existing.destroy();
        this.bars.delete(view);
      }
      if (!this.bars.has(view)) {
        this.bars.set(view, new ViewBar(this.plugin, view));
      }
    }

    for (const [view, bar] of this.bars) {
      if (!wanted.has(view) || !view.contentEl.isConnected) {
        bar.destroy();
        this.bars.delete(view);
      }
    }

    for (const bar of this.bars.values()) bar.updateMode();
  }

  scheduleSync(): void {
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      this.timer = null;
      this.sync();
    }, 30);
  }

  refreshAll(): void {
    this.sync();
    for (const bar of this.bars.values()) bar.refresh();
  }

  refreshStates(): void {
    for (const bar of this.bars.values()) bar.updateMode();
  }

  getVisibleRibbonTabIds(view: MarkdownView): readonly string[] {
    let bar = this.bars.get(view);
    if (!bar?.isConnected()) {
      this.sync();
      bar = this.bars.get(view);
    }
    if (!bar || !bar.isConnected()) return [];
    return bar.getVisibleRibbonTabIds();
  }

  editorUpdated(editor: Editor, info: MarkdownFileInfo, docChanged: boolean): void {
    for (const bar of this.bars.values()) bar.editorUpdated(editor, info, docChanged);
  }

  refreshFileVisibility(file: TFile): void {
    for (const [view, bar] of this.bars) {
      let path: string | null = null;
      try {
        path = view.file?.path ?? null;
      } catch {
        path = null;
      }
      if (path === file.path) bar.refreshVisibility();
    }
  }

  removeDocument(doc: Document): void {
    for (const [view, bar] of this.bars) {
      if (!bar.belongsToDocument(doc)) continue;
      bar.destroy();
      this.bars.delete(view);
    }
  }

  destroy(): void {
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = null;
    for (const bar of this.bars.values()) bar.destroy();
    this.bars.clear();
  }
}

import { editorInfoField, MarkdownView, Notice, Plugin, TFolder } from 'obsidian';
import { EditorView } from '@codemirror/view';
import type { Command, Editor, TFile } from 'obsidian';
import type { PluginData, PluginHost } from './types';
import { normalizeData } from './config/store';
import { cloneData, createDefaultConfig } from './config/defaults';
import { onLanguageChange, setLanguage, t, type I18nKey } from './i18n';
import { BarManager } from './bar/manager';
import { CustomRibbonToolbarSettingTab } from './settings/tab';
import { TOOLBAR_SEARCH_COMMAND_ID } from './palette/constants';
import { ToolbarSearchModal } from './palette/modal';
import { runPaletteItem } from './palette/run';
import {
  BUILTINS,
  canRunBuiltin,
} from './actions/builtin';
import { runBuiltin } from './actions/execute';
import { closePropertiesPopover } from './actions/properties';
import { closeColorPicker } from './actions/color-picker';
import { closeFontFamilyPicker } from './actions/font-picker';
import { closeTableGridPicker } from './actions/table-grid';
import { applyReadingTableSort, handleReadingTableSortEvent, resetReadingTableSort } from './bar/table-sort';
import { registerCustomIcons, resolveIconName } from './utils/dom';
import { closePluginModals, closePluginModalsInDocument, startModalLifecycle } from './modals/lifecycle';
import { addLinkContextMenuItems } from './actions/link-context-menu';
import { closeAnchoredPopover } from './utils/anchored-popover';
import { closeActiveMenu } from './utils/menu';
import { invalidateCommandCache } from './utils/commands';
import {
  isPathInExcludedFolder,
  renameExcludedFolder,
  toggleNoteExclusion,
} from './utils/reading-exclusions';
import {
  applyReadingPropertiesVisibility,
  clearReadingPropertiesVisibility,
} from './actions/view';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export default class CustomRibbonToolbarPlugin extends Plugin implements PluginHost {
  declare settings: PluginData;
  private barManager!: BarManager;
  private unloaded = false;
  private settingsWriteBlock: 'read-error' | 'repair' | 'future-schema' | 'external-change' | null = null;
  private unloadController = new AbortController();
  private appliedTableSort = true;
  private saveQueue: Promise<boolean> = Promise.resolve(true);
  private saveGeneration = 0;
  private releaseIcons: (() => void) | null = null;
  private releaseLanguage: (() => void) | null = null;
  private readonly localizedCommands: Array<{ command: Command; key: I18nKey; prefix: string }> = [];
  private readonly readingDocuments = new Map<Document, (forgetSavedSorts?: boolean) => void>();

  get unloadSignal(): AbortSignal {
    return this.unloadController.signal;
  }

  async onload(): Promise<void> {
    this.unloaded = false;
    this.unloadController = new AbortController();
    const signal = this.unloadSignal;
    startModalLifecycle(this.app);
    await this.loadSettings();
    if (signal.aborted) return;
    this.appliedTableSort = this.settings.reading.tableSort;
    setLanguage(this.settings.language);
    this.releaseIcons = registerCustomIcons();
    this.registerMarkdownPostProcessor(element => {
      if (this.unloaded) return;
      this.trackReadingDocument(element.ownerDocument);
      if (!this.settings.reading.tableSort) return;
      applyReadingTableSort(element, table => this.tableKey(table));
    });
    this.trackReadingDocument(this.app.workspace.containerEl.ownerDocument);

    this.barManager = new BarManager(this);
    this.registerEditorExtension(EditorView.updateListener.of(update => {
      if (signal.aborted || (!update.selectionSet && !update.docChanged && !update.focusChanged)) return;
      const info = update.state.field(editorInfoField, false);
      if (info?.editor) this.barManager.editorUpdated(info.editor, info, update.docChanged);
    }));

    this.addSettingTab(new CustomRibbonToolbarSettingTab(this.app, this));
    this.registerCommands();
    this.releaseLanguage = onLanguageChange(() => this.refreshCommandNames());
    this.registerEvents();

    this.app.workspace.onLayoutReady(() => {
      if (this.unloaded) return;
      this.trackMarkdownDocuments();
      this.barManager.sync();
      this.syncReadingTableSort(true);
    });
    this.barManager.sync();
  }

  onunload(): void {
    this.unloaded = true;
    this.releaseLanguage?.();
    this.releaseLanguage = null;
    this.localizedCommands.length = 0;
    this.unloadController.abort();
    closePluginModals(this.app);
    closeActiveMenu();
    closePropertiesPopover();
    closeColorPicker();
    closeFontFamilyPicker();
    closeTableGridPicker();
    this.barManager?.destroy();
    for (const cleanup of this.readingDocuments.values()) cleanup();
    this.readingDocuments.clear();
    this.releaseIcons?.();
    this.releaseIcons = null;
    invalidateCommandCache();
  }

  onExternalSettingsChange(): void {
    if (this.unloaded) return;
    if (this.settingsWriteBlock === null) {
      this.settingsWriteBlock = 'external-change';
      new Notice(t('notice.externalSettingsChanged'));
    }
  }

  private trackReadingDocument(doc: Document): void {
    if (this.unloaded) return;
    applyReadingPropertiesVisibility(this.settings.reading.hideProperties, doc);
    if (this.readingDocuments.has(doc)) return;
    const onSort = (event: MouseEvent | KeyboardEvent): void => {
      if (!this.unloaded && this.settings.reading.tableSort) {
        handleReadingTableSortEvent(event, table => this.tableKey(table));
      }
    };
    doc.addEventListener('click', onSort);
    doc.addEventListener('keydown', onSort);
    this.readingDocuments.set(doc, (forgetSavedSorts = true) => {
      doc.removeEventListener('click', onSort);
      doc.removeEventListener('keydown', onSort);
      resetReadingTableSort(doc, forgetSavedSorts);
      clearReadingPropertiesVisibility(doc);
    });
  }

  private trackMarkdownDocuments(): void {
    for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
      this.trackReadingDocument(leaf.view.containerEl.ownerDocument);
    }
  }

  private addLocalizedCommand(command: Omit<Command, 'name'>, key: I18nKey): void {
    const name = t(key);
    const registered = this.addCommand({ ...command, name });
    // Obsidian prefixes the returned command name with the plugin display name.
    const prefix = registered.name.endsWith(name) ? registered.name.slice(0, -name.length) : '';
    this.localizedCommands.push({ command: registered, key, prefix });
  }

  private refreshCommandNames(): void {
    if (this.unloaded) return;
    for (const { command, key, prefix } of this.localizedCommands) command.name = prefix + t(key);
    invalidateCommandCache();
  }

  private registerCommands(): void {
    for (const action of BUILTINS) {
      if (!action.commandId || !action.commandPalette) continue;
      this.addLocalizedCommand({
        id: action.commandId,
        icon: resolveIconName(action.icon),
        editorCheckCallback: (checking, editor, ctx) => {
          if (!(ctx instanceof MarkdownView) || ctx.getMode() !== 'source') return false;
          if (!canRunBuiltin(action, editor)) return false;
          if (!checking) runBuiltin(this, ctx, action, ctx.containerEl);
          return true;
        },
      }, action.commandNameKey ?? action.labelKey);
    }

    this.addLocalizedCommand({
      id: 'open-toolbar-settings',
      callback: () => {
        const setting = this.app.setting;
        setting?.open?.();
        setting?.openTabById?.(this.manifest.id);
      },
    }, 'command.openToolbarSettings');

    this.addLocalizedCommand({
      id: TOOLBAR_SEARCH_COMMAND_ID,
      icon: 'search',
      checkCallback: (checking: boolean) => {
        const view = this.activeMarkdownView();
        if (!view) {
          if (!checking) new Notice(t('notice.noEditor'));
          return false;
        }

        let mode: string;
        try {
          mode = view.getMode();
        } catch {
          return false;
        }

        let editor: Editor | null = null;
        try {
          editor = view.editor ?? null;
        } catch {
          editor = null;
        }

        if (mode !== 'source' || !editor) {
          if (!checking) new Notice(t('notice.editingModeRequired'));
          return false;
        }

        if (checking) return true;

        const visibleTabIds = this.barManager.getVisibleRibbonTabIds(view);
        new ToolbarSearchModal(this.app, this, view, {
          visibleTabIds,
          onChoose: item => runPaletteItem(this, view, item),
        }).open();
        return true;
      },
    }, 'command.openToolbarSearch');

    this.addLocalizedCommand({
      id: 'toggle-floating-toolbar',
      icon: 'panel-top',
      callback: () => {
        void this.toggleFloatingToolbar();
      },
    }, 'command.toggleFloatingToolbar');

    this.addLocalizedCommand({
      id: 'toggle-reading-bar-exclusion',
      icon: 'eye-off',
      checkCallback: (checking: boolean) => {
        const view = this.activeMarkdownView();
        const file = view?.file;
        if (!file) return false;
        if (checking) return true;
        void this.toggleReadingBarExclusion(file);
        return true;
      },
    }, 'command.toggleReadingBarExclusion');
  }

  private async toggleFloatingToolbar(): Promise<void> {
    this.settings.floating.enabled = !this.settings.floating.enabled;
    const saved = await this.saveSettings();
    this.refreshBars();
    if (!saved || this.unloaded) return;
    new Notice(t(this.settings.floating.enabled
      ? 'notice.floatingEnabled'
      : 'notice.floatingDisabled'));
  }

  private async toggleReadingBarExclusion(file: TFile): Promise<void> {
    const reading = this.settings.reading;
    if (reading.mode !== 'compact') {
      new Notice(t('notice.readingBarDisabled'));
      return;
    }
    if (isPathInExcludedFolder(file.path, reading.excludedFolders)) {
      new Notice(t('notice.readingBarFolderExcluded'));
      return;
    }

    try {
      const excluded = await toggleNoteExclusion(this.app, file);
      this.refreshBars();
      new Notice(t(excluded ? 'notice.readingBarHidden' : 'notice.readingBarShown'));
    } catch (error) {
      console.error('Custom Ribbon Toolbar: could not update note properties', error);
      new Notice(t('notice.frontmatterFailed'));
    }
  }

  private activeMarkdownView(): MarkdownView | null {
    try {
      const workspace = this.app.workspace;
      if (typeof workspace.getActiveViewOfType !== 'function') return null;
      return workspace.getActiveViewOfType(MarkdownView);
    } catch {
      return null;
    }
  }

  private tableKey(table: HTMLTableElement): string | null {
    try {
      for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
        const view = leaf.view;
        if (!(view instanceof MarkdownView)) continue;
        if (view.containerEl.contains(table)) return view.file?.path ?? null;
      }
    } catch {
      // The workspace may not be ready yet.
    }
    return null;
  }

  private registerEvents(): void {
    const sync = (): void => {
      if (this.unloaded) return;
      this.trackMarkdownDocuments();
      this.barManager.scheduleSync();
    };
    this.registerEvent(this.app.workspace.on('layout-change', sync));
    this.registerEvent(this.app.workspace.on('active-leaf-change', sync));
    this.registerEvent(this.app.workspace.on('file-open', sync));
    this.registerEvent(this.app.workspace.on('editor-menu', (menu, editor, info) => {
      if (this.unloaded) return;
      if (this.unloadSignal.aborted) return;
      if (!this.settings.showLinkContextMenu) return;
      let view: MarkdownView | null = null;
      if (info instanceof MarkdownView) {
        view = info;
      } else {
        const active = this.activeMarkdownView();
        if (active && active.file !== null && active.file === info.file) {
          view = active;
        }
      }
      if (!view) return;
      if (view.editor !== editor) return;
      if (view.getMode() !== 'source') return;
      addLinkContextMenuItems(this, menu, editor, view);
    }));
    this.registerEvent(this.app.workspace.on('window-open', (_workspace, win) => {
      this.trackReadingDocument(win.document);
      if (!this.unloaded) this.barManager.scheduleSync();
    }));
    this.registerEvent(this.app.workspace.on('window-close', (_workspace, win) => {
      closeAnchoredPopover(win.document);
      closeActiveMenu(win.document);
      closePluginModalsInDocument(this.app, win.document);
      this.barManager?.removeDocument(win.document);
      this.readingDocuments.get(win.document)?.(false);
      this.readingDocuments.delete(win.document);
    }));

    if (this.app.vault && typeof this.app.vault.on === 'function') {
      this.registerEvent(this.app.vault.on('rename', (file, oldPath) => {
        if (!(file instanceof TFolder)) return;
        const updated = renameExcludedFolder(
          this.settings.reading.excludedFolders,
          oldPath,
          file.path,
        );
        if (!updated) return;
        this.settings.reading.excludedFolders = updated;
        void this.saveSettings();
        this.refreshBars();
      }));
    }

    if (this.app.metadataCache && typeof this.app.metadataCache.on === 'function') {
      this.registerEvent(this.app.metadataCache.on('changed', file => {
        if (!this.unloaded) this.barManager.refreshFileVisibility(file);
      }));
    }
  }

  private async loadSettings(): Promise<void> {
    const signal = this.unloadSignal;
    let raw: unknown = null;
    try {
      raw = await this.loadData();
    } catch (error) {
      console.error('Custom Ribbon Toolbar: could not load settings', error);
      if (signal.aborted) return;
      this.settingsWriteBlock = 'read-error';
      this.settings = createDefaultConfig();
      setLanguage(this.settings.language);
      new Notice(t('notice.settingsWriteBlocked'));
      return;
    }
    if (signal.aborted) return;
    if (isRecord(raw) && typeof raw.version === 'number' && raw.version > 2) {
      this.settingsWriteBlock = 'future-schema';
      this.settings = createDefaultConfig();
      setLanguage(this.settings.language);
      new Notice(t('notice.newerSettings'));
      return;
    }
    const result = normalizeData(raw);
    this.settings = result.data;
    setLanguage(this.settings.language);
    if (raw != null && result.repaired) {
      this.settingsWriteBlock = 'repair';
      new Notice(t('notice.invalidConfig'));
      new Notice(t('notice.settingsWriteBlocked'));
      return;
    }
    if (raw != null && result.changed && !result.repaired) {
      await this.saveSettings();
    }
  }

  async saveSettings(): Promise<boolean> {
    if (this.unloaded || this.settingsWriteBlock !== null) return false;
    const generation = this.saveGeneration;
    const snapshot = cloneData(this.settings);
    this.saveQueue = this.saveQueue.then(async () => {
      if (generation !== this.saveGeneration || this.settingsWriteBlock !== null) return false;
      try {
        await this.saveData(snapshot);
        return true;
      } catch (error) {
        this.saveGeneration++;
        console.error('Custom Ribbon Toolbar: could not save settings', error);
        if (!this.unloaded) new Notice(t('notice.saveFailed'));
        return false;
      }
    });
    return this.saveQueue;
  }

  refreshBars(): void {
    if (!this.unloaded) {
      this.refreshCommandNames();
      this.trackMarkdownDocuments();
      for (const doc of this.readingDocuments.keys()) {
        applyReadingPropertiesVisibility(this.settings.reading.hideProperties, doc);
      }
      this.syncReadingTableSort();
      this.barManager?.refreshAll();
    }
  }

  private syncReadingTableSort(force = false): void {
    if (!force && this.appliedTableSort === this.settings.reading.tableSort) return;
    this.appliedTableSort = this.settings.reading.tableSort;

    if (!this.settings.reading.tableSort) {
      for (const doc of this.readingDocuments.keys()) resetReadingTableSort(doc);
      return;
    }

    const leaves = this.app.workspace.getLeavesOfType('markdown');
    for (const leaf of leaves) {
      try {
        const view = leaf.view;
        if (!(view instanceof MarkdownView)) continue;
        this.trackReadingDocument(view.containerEl.ownerDocument);
        const root = view.containerEl.querySelector<HTMLElement>(
          '.markdown-reading-view, .markdown-preview-view',
        );
        if (root) applyReadingTableSort(root, table => this.tableKey(table));
      } catch (error) {
        console.error('Custom Ribbon Toolbar: could not update reading view', error);
      }
    }
  }

  refreshActiveStates(): void {
    if (!this.unloaded) this.barManager?.refreshStates();
  }
}

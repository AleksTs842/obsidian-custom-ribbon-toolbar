import { Notice } from 'obsidian';
import { PluginSuggestModal } from '../modals/lifecycle';
import type { App, MarkdownView } from 'obsidian';
import type { PluginHost } from '../types';
import { t } from '../i18n';
import { applyIcon, applyTooltip, el } from '../utils/dom';
import { focusEditorIfActive } from '../utils/view-state';
import {
  buildPaletteItems,
  type PaletteItem,
  type PaletteUnavailableReason,
} from './items';
import { filterPaletteItems } from './search';

export interface ToolbarSearchOptions {
  /** Snapshot of the ribbon tabs visible for this editor, in display order. */
  visibleTabIds: readonly string[];
  onChoose(item: PaletteItem): void;
}

function unavailableReasonText(reason: PaletteUnavailableReason): string {
  if (reason === 'editor') return t('notice.noEditor');
  if (reason === 'table') return t('notice.tableRequired');
  if (reason === 'selection') return t('notice.selectionRequired');
  if (reason === 'text') return t('notice.textRequired');
  return '';
}

export class ToolbarSearchModal extends PluginSuggestModal<PaletteItem> {
  private readonly view: MarkdownView;
  private readonly options: ToolbarSearchOptions;
  private readonly items: PaletteItem[];
  private closed = false;
  private readonly unloadSignal: AbortSignal;

  constructor(
    app: App,
    plugin: PluginHost,
    view: MarkdownView,
    options: ToolbarSearchOptions,
  ) {
    super(app);
    this.unloadSignal = plugin.unloadSignal;
    this.view = view;
    this.options = options;
    this.items = buildPaletteItems(plugin, view, options.visibleTabIds);
    this.limit = Math.max(200, this.items.length);
  }

  onOpen(): void {
    this.closed = false;
    this.modalEl.classList.add('crt-toolbar-search-modal');
    this.setPlaceholder(t('palette.placeholder'));
    this.emptyStateText = t('palette.empty');
    void super.onOpen();
    this.setInstructions([
      { command: '↑↓', purpose: t('palette.navigate') },
      { command: '↵', purpose: t('palette.run') },
      { command: 'Esc', purpose: t('palette.close') },
    ]);
  }

  getSuggestions(query: string): PaletteItem[] {
    return filterPaletteItems(this.items, query);
  }

  renderSuggestion(item: PaletteItem, element: HTMLElement): void {
    element.classList.add('crt-toolbar-search-item');
    element.classList.toggle('is-disabled', !item.available);
    element.setAttribute('aria-disabled', String(!item.available));

    const iconEl = el('span', 'crt-toolbar-search-icon', element);
    applyIcon(iconEl, item.icon);

    const textEl = el('div', 'crt-toolbar-search-text', element);
    el('div', 'crt-toolbar-search-label', textEl, item.label);
    el('div', 'crt-toolbar-search-breadcrumb', textEl, item.breadcrumb);

    if (item.hotkey) {
      el('span', 'crt-toolbar-search-hotkey', element, item.hotkey);
    }

    const reason = unavailableReasonText(item.unavailableReason);
    const tooltip = [item.label, item.description, item.hotkey, reason]
      .filter(Boolean)
      .join('\n');
    applyTooltip(element, tooltip);
  }

  selectSuggestion(item: PaletteItem, evt: MouseEvent | KeyboardEvent): void {
    if (!item.available) {
      const reason = unavailableReasonText(item.unavailableReason)
        || t('notice.commandUnavailable', { name: item.label });
      new Notice(reason);
      return;
    }
    super.selectSuggestion(item, evt);
  }

  onChooseSuggestion(item: PaletteItem): void {
    if (!this.closed) this.close();
    const win = this.modalEl.ownerDocument.defaultView ?? window;
    win.setTimeout(() => {
      if (!this.unloadSignal?.aborted) this.options.onChoose(item);
    }, 0);
  }

  onClose(): void {
    this.closed = true;
    super.onClose();
    if (!this.unloadSignal?.aborted) focusEditorIfActive(this.view);
  }
}

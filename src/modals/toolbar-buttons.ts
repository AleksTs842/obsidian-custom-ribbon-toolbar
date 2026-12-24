import { PluginModal } from './lifecycle';
import type { App } from 'obsidian';
import type { ButtonConfig, PluginHost } from '../types';
import { defaultGroupName, defaultTabName, t } from '../i18n';
import { resolveButtonLabel } from '../bar/button';
import { applyIcon, applyTooltip, el } from '../utils/dom';

export interface ToolbarButtonsModalOptions {
  onSelect(buttons: ButtonConfig[], mode: 'copy' | 'move'): void;
}

interface ToolbarRow {
  button: ButtonConfig;
  label: string;
  search: string;
  hidden: boolean;
}

export class ToolbarButtonsModal extends PluginModal {
  private readonly plugin: PluginHost;
  private readonly options: ToolbarButtonsModalOptions;
  private readonly rows: ToolbarRow[];
  private readonly selected = new Set<string>();
  private query = '';
  private mode: 'copy' | 'move' = 'copy';
  private listEl: HTMLElement | null = null;
  private emptyEl: HTMLElement | null = null;
  private countEl: HTMLElement | null = null;
  private okButton: HTMLButtonElement | null = null;

  constructor(app: App, plugin: PluginHost, options: ToolbarButtonsModalOptions) {
    super(app);
    this.plugin = plugin;
    this.options = options;
    this.rows = this.collectRows();
  }

  onOpen(): void {
    this.modalEl.addClass('crt-picker-modal');
    this.titleEl.setText(t('bulk.title'));
    this.contentEl.replaceChildren();

    const search = el('input', 'crt-picker-search', this.contentEl);
    search.type = 'search';
    search.placeholder = t('bulk.search');
    search.setAttribute('aria-label', t('bulk.search'));
    search.addEventListener('input', () => {
      this.query = search.value.trim().toLowerCase();
      this.renderList();
    });

    const controls = el('div', 'crt-bulk-controls', this.contentEl);
    const mode = el('select', 'dropdown', controls);
    applyTooltip(mode, t('bulk.mode'));
    const copy = el('option', '', mode, t('bulk.copyMode'));
    copy.value = 'copy';
    const move = el('option', '', mode, t('bulk.moveMode'));
    move.value = 'move';
    mode.value = this.mode;
    mode.addEventListener('change', () => {
      this.mode = mode.value === 'move' ? 'move' : 'copy';
    });
    this.countEl = el('span', 'crt-bulk-count', controls, '');

    this.listEl = el('div', 'crt-bulk-list', this.contentEl);
    this.emptyEl = el('div', 'crt-picker-empty', this.contentEl, t('bulk.empty'));
    this.emptyEl.addClass('is-hidden');

    const actions = el('div', 'crt-modal-actions', this.contentEl);
    const cancel = el('button', 'crt-modal-button', actions, t('common.cancel'));
    cancel.type = 'button';
    cancel.addEventListener('click', () => this.close());
    this.okButton = el('button', 'crt-modal-button mod-cta', actions, t('bulk.add'));
    this.okButton.type = 'button';
    this.okButton.addEventListener('click', () => {
      const selected = this.rows
        .filter(row => this.selected.has(row.button.id))
        .map(row => row.button);
      if (!selected.length) return;
      this.options.onSelect(selected, this.mode);
      this.close();
    });

    this.renderList();
    this.defer(() => search.focus());
  }

  onClose(): void {
    this.contentEl.replaceChildren();
    this.listEl = null;
    this.emptyEl = null;
    this.countEl = null;
    this.okButton = null;
  }

  private collectRows(): ToolbarRow[] {
    const result: ToolbarRow[] = [];
    for (const tab of this.plugin.settings.tabs) {
      const tabName = tab.name ?? defaultTabName(tab.id);
      for (const group of tab.groups) {
        const groupName = group.name ?? defaultGroupName(group.id);
        for (const button of group.buttons) {
          if (button.kind === 'menu') continue;
          const label = `${tabName} / ${groupName} / ${resolveButtonLabel(this.plugin, button)}`;
          result.push({
            button,
            label,
            search: label.toLowerCase(),
            hidden: tab.hidden || group.hidden || button.hidden,
          });
        }
      }
    }
    return result;
  }

  private filtered(): ToolbarRow[] {
    if (!this.query) return this.rows;
    return this.rows.filter(row => row.search.includes(this.query));
  }

  private renderList(): void {
    if (!this.listEl || !this.emptyEl || !this.okButton || !this.countEl) return;
    this.listEl.replaceChildren();
    const rows = this.filtered();

    for (const row of rows) {
      const item = el('label', 'crt-bulk-item', this.listEl);
      const checkbox = el('input', 'crt-bulk-checkbox', item);
      checkbox.type = 'checkbox';
      checkbox.checked = this.selected.has(row.button.id);
      checkbox.addEventListener('change', () => {
        if (checkbox.checked) this.selected.add(row.button.id);
        else this.selected.delete(row.button.id);
        this.updateCount();
      });
      const icon = el('span', 'crt-bulk-icon', item);
      applyIcon(icon, row.button.icon);
      el('span', 'crt-bulk-label', item, row.label);
      if (row.hidden) el('span', 'crt-target-badge', item, t('settings.hiddenBadge'));
    }

    this.emptyEl.classList.toggle('is-hidden', rows.length > 0);
    this.updateCount();
  }

  private updateCount(): void {
    if (!this.okButton || !this.countEl) return;
    this.countEl.setText(t('bulk.selected', { count: this.selected.size }));
    this.okButton.disabled = this.selected.size === 0;
  }
}

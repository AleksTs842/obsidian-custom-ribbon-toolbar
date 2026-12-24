import { PluginModal } from '../modals/lifecycle';
import type { App } from 'obsidian';
import { BUILTINS, builtinDescription, builtinLabel, type BuiltinAction } from '../actions/builtin';
import { t } from '../i18n';
import { applyIcon, applyTooltip, clear, el } from '../utils/dom';

export interface BuiltinPickerOptions {
  onSelect(action: BuiltinAction): void;
}

export class BuiltinPickerModal extends PluginModal {
  private readonly options: BuiltinPickerOptions;
  private query = '';
  private listEl: HTMLElement | null = null;
  private emptyEl: HTMLElement | null = null;

  constructor(app: App, options: BuiltinPickerOptions) {
    super(app);
    this.options = options;
  }

  onOpen(): void {
    this.modalEl.addClass('crt-picker-modal');
    this.titleEl.setText(t('picker.builtinTitle'));
    this.contentEl.replaceChildren();

    const search = el('input', 'crt-picker-search', this.contentEl);
    search.type = 'search';
    search.placeholder = t('picker.builtinSearch');
    search.setAttribute('aria-label', t('picker.builtinSearch'));
    search.addEventListener('input', () => {
      this.query = search.value.trim().toLowerCase();
      this.renderList();
    });

    this.listEl = el('div', 'crt-picker-list', this.contentEl);
    this.emptyEl = el('div', 'crt-picker-empty', this.contentEl, t('picker.builtinEmpty'));
    this.emptyEl.addClass('is-hidden');
    this.renderList();
    this.defer(() => search.focus());
  }

  onClose(): void {
    this.contentEl.replaceChildren();
  }

  private renderList(): void {
    if (!this.listEl || !this.emptyEl) return;
    clear(this.listEl);
    const query = this.query;
    const actions = BUILTINS.filter(action => {
      if (!query) return true;
      return builtinLabel(action).toLowerCase().includes(query)
        || action.id.toLowerCase().includes(query);
    });

    for (const action of actions) {
      const row = el('button', 'crt-picker-item', this.listEl);
      row.type = 'button';
      const icon = el('span', 'crt-picker-item-icon', row);
      applyIcon(icon, action.icon);
      const text = el('span', 'crt-picker-item-text', row);
      el('span', 'crt-picker-item-name', text, builtinLabel(action));
      el('span', 'crt-picker-item-id', text, builtinDescription(action));
      applyTooltip(row, `${builtinLabel(action)}\n${builtinDescription(action)}`);
      row.addEventListener('click', () => {
        this.options.onSelect(action);
        this.close();
      });
    }

    this.emptyEl.classList.toggle('is-hidden', actions.length > 0);
  }
}

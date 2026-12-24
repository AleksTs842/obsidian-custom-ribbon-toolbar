import { getIconIds } from 'obsidian';
import { PluginModal } from '../modals/lifecycle';
import type { App } from 'obsidian';
import { t } from '../i18n';
import { applyIcon, applyTooltip, el, clear, normalizeIconName, refreshIconCache } from '../utils/dom';

export interface IconPickerOptions {
  current?: string;
  defaultIcon?: string;
  onSelect(icon: string): void;
  onReset?(): void;
}

export class IconPickerModal extends PluginModal {
  private readonly options: IconPickerOptions;
  private query = '';
  private limit = 200;
  private gridEl: HTMLElement | null = null;
  private emptyEl: HTMLElement | null = null;
  private moreEl: HTMLButtonElement | null = null;
  private icons: string[] = [];

  constructor(app: App, options: IconPickerOptions) {
    super(app);
    this.options = options;
    refreshIconCache();
    this.icons = [...new Set(getIconIds().map(icon => normalizeIconName(icon)))]
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b));
  }

  onOpen(): void {
    this.modalEl.addClass('crt-picker-modal');
    this.titleEl.setText(t('picker.iconTitle'));
    this.contentEl.replaceChildren();

    const current = normalizeIconName(this.options.current);
    const defaultIcon = normalizeIconName(this.options.defaultIcon);
    const currentBlock = el('div', 'crt-picker-current', this.contentEl);
    const preview = el('span', 'crt-picker-current-preview', currentBlock);
    applyIcon(preview, current || defaultIcon || 'command');
    const currentText = el('div', 'crt-picker-current-text', currentBlock);
    el('span', 'crt-picker-current-label', currentText, t('picker.iconCurrent'));
    el(
      'span',
      'crt-picker-current-name',
      currentText,
      current || defaultIcon || t('picker.iconDefault'),
    );
    const currentActions = el('div', 'crt-picker-current-actions', currentBlock);
    const showCurrent = el('button', 'crt-picker-current-button', currentActions, t('picker.iconShowCurrent'));
    showCurrent.type = 'button';
    showCurrent.disabled = !current;

    if (defaultIcon && this.options.onReset) {
      const reset = el('button', 'crt-picker-current-button', currentActions, t('picker.iconReset'));
      reset.type = 'button';
      reset.disabled = current === defaultIcon;
      applyTooltip(reset, t('picker.iconResetTooltip', { name: defaultIcon }));
      reset.addEventListener('click', () => {
        this.options.onReset?.();
        this.close();
      });
    }

    const search = el('input', 'crt-picker-search', this.contentEl);
    search.type = 'search';
    search.placeholder = t('picker.iconSearch');
    search.setAttribute('aria-label', t('picker.iconSearch'));
    search.addEventListener('input', () => {
      this.query = search.value.trim().toLowerCase();
      this.limit = 200;
      this.renderGrid();
    });
    showCurrent.addEventListener('click', () => {
      if (!current) return;
      search.value = current;
      this.query = current.toLowerCase();
      this.limit = 200;
      this.renderGrid();
      search.focus();
    });

    const manual = el('div', 'crt-picker-manual', this.contentEl);
    el('label', 'crt-picker-manual-label', manual, t('picker.iconManual'));
    const manualRow = el('div', 'crt-picker-manual-row', manual);
    const manualInput = el('input', 'crt-picker-search', manualRow);
    manualInput.type = 'text';
    manualInput.placeholder = t('picker.iconManualPlaceholder');
    manualInput.setAttribute('aria-label', t('picker.iconManual'));
    const manualButton = el('button', 'crt-picker-manual-button', manualRow, t('picker.select'));
    manualButton.type = 'button';
    const applyManual = (): void => {
      const value = normalizeIconName(manualInput.value);
      if (!value) return;
      this.options.onSelect(value);
      this.close();
    };
    manualButton.addEventListener('click', applyManual);
    manualInput.addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        applyManual();
      }
    });
    this.gridEl = el('div', 'crt-icon-grid', this.contentEl);
    this.emptyEl = el('div', 'crt-picker-empty', this.contentEl, t('picker.iconEmpty'));
    this.emptyEl.addClass('is-hidden');
    this.moreEl = el('button', 'crt-picker-more', this.contentEl, t('picker.select'));
    this.moreEl.type = 'button';
    this.moreEl.addClass('is-hidden');
    this.moreEl.addEventListener('click', () => {
      this.limit += 200;
      this.renderGrid();
    });

    this.renderGrid();
    this.defer(() => search.focus());
  }

  onClose(): void {
    this.contentEl.replaceChildren();
  }

  private filtered(): string[] {
    if (!this.query) return this.icons;
    return this.icons.filter(icon => icon.toLowerCase().includes(this.query));
  }

  private renderGrid(): void {
    if (!this.gridEl || !this.emptyEl || !this.moreEl) return;
    clear(this.gridEl);
    const icons = this.filtered();
    const current = normalizeIconName(this.options.current);
    for (const icon of icons.slice(0, this.limit)) {
      const cell = el('button', 'crt-icon-item' + (icon === current ? ' is-selected' : ''), this.gridEl);
      cell.type = 'button';
      const preview = el('span', 'crt-icon-item-preview', cell);
      applyIcon(preview, icon);
      el('span', 'crt-icon-item-name', cell, icon);
      applyTooltip(cell, icon);
      cell.addEventListener('click', () => {
        this.options.onSelect(icon);
        this.close();
      });
    }
    this.emptyEl.classList.toggle('is-hidden', icons.length > 0);
    this.moreEl.classList.toggle('is-hidden', icons.length <= this.limit);
    if (icons.length > this.limit) this.moreEl.textContent = `${t('picker.showMore')} (${icons.length - this.limit})`;
  }
}

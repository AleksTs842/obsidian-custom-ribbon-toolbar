import { PluginModal } from '../modals/lifecycle';
import type { App } from 'obsidian';
import { t } from '../i18n';
import type { ChainTransform } from '../chains/types';
import { getChainableTransforms } from '../chains/registry';
import { applyIcon, applyTooltip, clear, el } from '../utils/dom';

export interface ChainStepPickerOptions {
  onSelect(transform: ChainTransform): void;
}

export class ChainStepPickerModal extends PluginModal {
  private readonly options: ChainStepPickerOptions;
  private query = '';
  private listEl: HTMLElement | null = null;
  private emptyEl: HTMLElement | null = null;

  constructor(app: App, options: ChainStepPickerOptions) {
    super(app);
    this.options = options;
  }

  onOpen(): void {
    this.modalEl.addClass('crt-picker-modal');
    this.titleEl.setText(t('picker.chainStepTitle'));
    this.contentEl.replaceChildren();

    const search = el('input', 'crt-picker-search', this.contentEl);
    search.type = 'search';
    search.placeholder = t('picker.chainStepSearch');
    search.setAttribute('aria-label', t('picker.chainStepSearch'));
    search.addEventListener('input', () => {
      this.query = search.value.trim().toLowerCase();
      this.renderList();
    });

    this.listEl = el('div', 'crt-picker-list', this.contentEl);
    this.emptyEl = el('div', 'crt-picker-empty', this.contentEl, t('picker.chainStepEmpty'));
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
    const transforms = getChainableTransforms()
      .filter(transform => {
        if (!query) return true;
        return t(transform.labelKey).toLowerCase().includes(query)
          || transform.builtinId.toLowerCase().includes(query);
      })
      .sort((left, right) => {
        const byLabel = t(left.labelKey).localeCompare(
          t(right.labelKey),
          undefined,
          { sensitivity: 'base', numeric: true },
        );
        return byLabel !== 0 ? byLabel : left.builtinId.localeCompare(right.builtinId);
      });

    for (const transform of transforms) {
      const label = t(transform.labelKey);
      const description = t(transform.descKey);
      const row = el('button', 'crt-picker-item', this.listEl);
      row.type = 'button';

      const icon = el('span', 'crt-picker-item-icon', row);
      applyIcon(icon, transform.icon);

      const text = el('span', 'crt-picker-item-text', row);
      el('span', 'crt-picker-item-name', text, label);
      el('span', 'crt-picker-item-id', text, description);
      applyTooltip(row, `${label}\n${description}`);

      row.addEventListener('click', () => {
        this.options.onSelect(transform);
        this.close();
      });
    }

    this.emptyEl.classList.toggle('is-hidden', transforms.length > 0);
  }
}

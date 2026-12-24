import { PluginModal } from './lifecycle';
import type { App } from 'obsidian';
import { t } from '../i18n';
import { clear, el } from '../utils/dom';
import { chainScopeLabel } from '../chains/labels';
import type { ChainConfig } from '../chains/types';
import { CHAIN_ISSUE_KEYS, chainIssue } from '../chains/validate';

export interface ChainPickerOptions {
  chains: ChainConfig[];
  signal?: AbortSignal;
  onSelect(chain: ChainConfig): void;
}

export class ChainPickerModal extends PluginModal {
  private readonly options: ChainPickerOptions;
  private query = '';
  private listEl: HTMLElement | null = null;
  private emptyEl: HTMLElement | null = null;
  private readonly onAbort = (): void => this.close();

  constructor(app: App, options: ChainPickerOptions) {
    super(app);
    this.options = options;
  }

  onOpen(): void {
    if (this.options.signal?.aborted) {
      this.close();
      return;
    }
    this.options.signal?.addEventListener('abort', this.onAbort, { once: true });
    this.modalEl.addClass('crt-picker-modal');
    this.titleEl.setText(t('picker.chainTitle'));
    this.contentEl.replaceChildren();

    const search = el('input', 'crt-picker-search', this.contentEl);
    search.type = 'search';
    search.placeholder = t('picker.chainSearch');
    search.setAttribute('aria-label', t('picker.chainSearch'));
    search.addEventListener('input', () => {
      this.query = search.value.trim().toLowerCase();
      this.renderList();
    });

    this.listEl = el('div', 'crt-picker-list', this.contentEl);
    this.emptyEl = el('div', 'crt-picker-empty', this.contentEl, t('picker.chainEmpty'));
    this.emptyEl.addClass('is-hidden');
    this.renderList();
    this.defer(() => search.focus());
  }

  onClose(): void {
    this.options.signal?.removeEventListener('abort', this.onAbort);
    this.contentEl.replaceChildren();
    this.listEl = null;
    this.emptyEl = null;
  }

  private renderList(): void {
    if (!this.listEl || !this.emptyEl) return;
    clear(this.listEl);
    const query = this.query;
    const chains = this.options.chains.filter(chain => {
      if (!query) return true;
      return chain.name.toLowerCase().includes(query)
        || chain.scope.toLowerCase().includes(query);
    });

    for (const chain of chains) {
      const issue = chainIssue(chain);
      const row = el('button', 'crt-picker-item', this.listEl);
      row.type = 'button';

      const text = el('span', 'crt-picker-item-text', row);
      el('span', 'crt-picker-item-name', text, chain.name);

      const meta = [
        chainScopeLabel(chain.scope),
        t('picker.chainSteps', { count: chain.steps.length }),
      ].join(' · ');
      const subtitle = issue
        ? `${meta} — ${t(CHAIN_ISSUE_KEYS[issue])}`
        : meta;
      el('span', 'crt-picker-item-id', text, subtitle);

      if (issue) {
        row.disabled = true;
        row.addClass('is-disabled');
        row.setAttribute('aria-disabled', 'true');
        continue;
      }

      row.addEventListener('click', () => {
        this.options.onSelect(chain);
        this.close();
      });
    }

    this.emptyEl.classList.toggle('is-hidden', chains.length > 0);
  }
}

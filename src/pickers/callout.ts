import { PluginModal } from '../modals/lifecycle';
import type { App } from 'obsidian';
import { t } from '../i18n';
import {
  scanCustomCallouts,
  standardCalloutChoices,
  type CalloutChoice,
} from '../utils/callouts';
import { applyIcon, clear, el } from '../utils/dom';

type CalloutTab = 'standard' | 'custom';

export interface CalloutPickerOptions {
  onSelect(choice: CalloutChoice): void;
}

export class CalloutPickerModal extends PluginModal {
  private readonly options: CalloutPickerOptions;
  private tab: CalloutTab = 'standard';
  private query = '';
  private standard: CalloutChoice[] = [];
  private custom: CalloutChoice[] = [];
  private loading = false;
  private closed = false;
  private standardTabBtn: HTMLButtonElement | null = null;
  private customTabBtn: HTMLButtonElement | null = null;
  private refreshBtn: HTMLButtonElement | null = null;
  private searchEl: HTMLInputElement | null = null;
  private listEl: HTMLElement | null = null;

  constructor(app: App, options: CalloutPickerOptions) {
    super(app);
    this.options = options;
  }

  onOpen(): void {
    this.closed = false;
    this.tab = 'standard';
    this.query = '';
    this.standard = standardCalloutChoices();
    this.custom = [];
    this.loading = false;

    this.modalEl.addClass('crt-picker-modal');
    this.modalEl.addClass('crt-callout-picker-modal');
    this.titleEl.setText(t('callout.pickerTitle'));
    this.contentEl.replaceChildren();

    const tabs = el('div', 'crt-callout-tabs', this.contentEl);
    tabs.setAttribute('role', 'tablist');

    this.standardTabBtn = el('button', 'crt-callout-tab', tabs);
    this.standardTabBtn.type = 'button';
    this.standardTabBtn.setAttribute('role', 'tab');
    this.standardTabBtn.addEventListener('click', () => this.setTab('standard'));

    this.customTabBtn = el('button', 'crt-callout-tab', tabs);
    this.customTabBtn.type = 'button';
    this.customTabBtn.setAttribute('role', 'tab');
    this.customTabBtn.addEventListener('click', () => this.setTab('custom'));

    this.refreshBtn = el('button', 'crt-commands-icon-button', tabs);
    this.refreshBtn.type = 'button';
    applyIcon(this.refreshBtn, 'refresh-cw');
    this.refreshBtn.setAttribute('aria-label', t('callout.refresh'));
    this.refreshBtn.setAttribute('title', t('callout.refresh'));
    this.refreshBtn.addEventListener('click', () => {
      void this.loadCustom(true);
    });

    this.searchEl = el('input', 'crt-picker-search', this.contentEl);
    this.searchEl.type = 'search';
    this.searchEl.placeholder = t('callout.searchPlaceholder');
    this.searchEl.setAttribute('aria-label', t('callout.searchPlaceholder'));
    this.searchEl.addEventListener('input', () => {
      this.query = this.searchEl?.value ?? '';
      this.renderList();
    });
    this.searchEl.addEventListener('keydown', event => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      const first = this.filteredChoices()[0];
      if (first) this.choose(first);
    });

    this.listEl = el('div', 'crt-picker-list', this.contentEl);
    this.updateTabs();
    this.renderList();
    void this.loadCustom();
    this.defer(() => this.searchEl?.focus());
  }

  onClose(): void {
    this.closed = true;
    this.contentEl.replaceChildren();
    this.standardTabBtn = null;
    this.customTabBtn = null;
    this.refreshBtn = null;
    this.searchEl = null;
    this.listEl = null;
  }

  private setTab(tab: CalloutTab): void {
    if (this.tab === tab) return;
    this.tab = tab;
    this.query = '';
    if (this.searchEl) this.searchEl.value = '';
    this.updateTabs();
    this.renderList();
    this.searchEl?.focus();
  }

  private updateTabs(): void {
    if (this.standardTabBtn) {
      this.standardTabBtn.textContent = t('callout.standardTab');
      this.standardTabBtn.classList.toggle('is-active', this.tab === 'standard');
      this.standardTabBtn.setAttribute('aria-selected', String(this.tab === 'standard'));
    }
    if (this.customTabBtn) {
      this.customTabBtn.textContent = this.loading
        ? t('callout.customTabLoading')
        : t('callout.customTab', { count: this.custom.length });
      this.customTabBtn.classList.toggle('is-active', this.tab === 'custom');
      this.customTabBtn.setAttribute('aria-selected', String(this.tab === 'custom'));
    }
    if (this.refreshBtn) {
      this.refreshBtn.classList.toggle('is-hidden', this.tab !== 'custom');
    }
  }

  private filteredChoices(): CalloutChoice[] {
    const source = this.tab === 'standard' ? this.standard : this.custom;
    const needle = this.query.trim().toLowerCase();
    if (!needle) return source;
    return source.filter(choice => (
      choice.label.toLowerCase().includes(needle)
      || choice.type.toLowerCase().includes(needle)
    ));
  }

  private renderList(): void {
    if (!this.listEl) return;
    clear(this.listEl);

    if (this.tab === 'custom' && this.loading) {
      el('div', 'crt-picker-empty', this.listEl, t('callout.loading'));
      return;
    }

    const choices = this.filteredChoices();
    if (!choices.length) {
      if (this.tab === 'custom' && !this.query.trim()) {
        el('div', 'crt-picker-empty', this.listEl, t('callout.customEmpty'));
        el('div', 'crt-picker-note', this.listEl, t('callout.customEmptyHint'));
      } else {
        el('div', 'crt-picker-empty', this.listEl, t('callout.noMatches'));
      }
      return;
    }

    for (const choice of choices) {
      const item = el('button', 'crt-picker-item', this.listEl);
      item.type = 'button';

      const icon = el('span', 'crt-picker-item-icon', item);
      applyIcon(icon, choice.icon, choice.custom ? 'paintbrush' : 'command');

      const text = el('span', 'crt-picker-item-text', item);
      el('span', 'crt-picker-item-name', text, choice.label);
      if (choice.custom) el('span', 'crt-picker-item-id', text, choice.type);

      item.addEventListener('click', () => this.choose(choice));
    }
  }

  private async loadCustom(force = false): Promise<void> {
    this.loading = true;
    this.updateTabs();
    if (this.tab === 'custom') this.renderList();

    try {
      this.custom = await scanCustomCallouts(this.app, force);
    } catch {
      this.custom = [];
    }
    if (this.closed) return;
    this.loading = false;
    this.updateTabs();
    if (this.tab === 'custom') this.renderList();
  }

  private choose(choice: CalloutChoice): void {
    this.options.onSelect(choice);
    this.close();
  }
}

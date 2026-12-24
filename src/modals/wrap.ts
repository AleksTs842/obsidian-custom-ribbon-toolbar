import { PluginModal } from './lifecycle';
import type { App } from 'obsidian';
import { t } from '../i18n';
import type { I18nKey } from '../i18n';
import type { WrapRecentEntry } from '../types';
import { el } from '../utils/dom';

export interface WrapModalOptions {
  app: App;
  signal?: AbortSignal;
  prefix: string;
  suffix: string;
  recent: readonly WrapRecentEntry[];
  onClearRecent: () => Promise<boolean>;
}

export interface WrapModalResult {
  prefix: string;
  suffix: string;
}

function entryLabel(entry: WrapRecentEntry): string {
  const prefix = entry.prefix || '∅';
  const suffix = entry.suffix || '∅';
  const label = `${prefix} … ${suffix}`;
  return label.length > 60 ? `${label.slice(0, 57)}…` : label;
}

class WrapModal extends PluginModal {
  private readonly options: WrapModalOptions;
  private resolvePromise: ((value: WrapModalResult | null) => void) | null = null;
  private settled = false;
  private readonly onAbort = (): void => this.close();

  constructor(options: WrapModalOptions) {
    super(options.app);
    this.options = options;
  }

  wait(): Promise<WrapModalResult | null> {
    if (this.options.signal?.aborted) return Promise.resolve(null);
    return new Promise(resolve => {
      this.resolvePromise = resolve;
      this.options.signal?.addEventListener('abort', this.onAbort, { once: true });
      this.open();
    });
  }

  onOpen(): void {
    this.modalEl.addClass('crt-wrap-modal');
    this.titleEl.setText(t('dialog.wrapLinesTitle'));
    this.contentEl.replaceChildren();

    el('div', 'crt-param-hint', this.contentEl, t('param.wrapHint'));

    let prefixInput: HTMLInputElement;
    let suffixInput: HTMLInputElement;
    let errorEl: HTMLElement | null = null;

    if (this.options.recent.length > 0) {
      const recentRow = el('div', 'crt-param-row', this.contentEl);
      el('label', 'crt-param-label', recentRow, t('param.recent'));
      const recentControls = el('div', 'crt-param-inline', recentRow);
      const select = el('select', 'dropdown crt-param-input', recentControls);
      const placeholder = el('option', '', select, t('param.recentChoose'));
      placeholder.value = '';
      this.options.recent.forEach((entry, index) => {
        const option = el('option', '', select, entryLabel(entry));
        option.value = String(index);
      });
      select.addEventListener('change', () => {
        if (select.value === '') return;
        const entry = this.options.recent[Number(select.value)];
        if (!entry) return;
        prefixInput.value = entry.prefix;
        suffixInput.value = entry.suffix;
      });

      const clear = el('button', 'crt-commands-button', recentControls, t('settings.clearRecent'));
      clear.type = 'button';
      clear.addEventListener('click', () => {
        clear.disabled = true;
        void (async () => {
          try {
            if (await this.options.onClearRecent()) recentRow.remove();
          } catch (error) {
            console.error('Custom Ribbon Toolbar: could not clear wrap history', error);
          } finally {
            clear.disabled = false;
          }
        })();
      });
    }

    const prefixRow = el('div', 'crt-param-row', this.contentEl);
    el('label', 'crt-param-label', prefixRow, t('param.prefix'));
    prefixInput = el('input', 'crt-param-input', prefixRow);
    prefixInput.type = 'text';
    prefixInput.value = this.options.prefix;
    prefixInput.setAttribute('aria-label', t('param.prefix'));

    const suffixRow = el('div', 'crt-param-row', this.contentEl);
    el('label', 'crt-param-label', suffixRow, t('param.suffix'));
    suffixInput = el('input', 'crt-param-input', suffixRow);
    suffixInput.type = 'text';
    suffixInput.value = this.options.suffix;
    suffixInput.setAttribute('aria-label', t('param.suffix'));

    errorEl = el('div', 'crt-param-error', this.contentEl);

    const actions = el('div', 'crt-modal-actions', this.contentEl);
    const cancel = el('button', 'crt-modal-button', actions, t('common.cancel'));
    cancel.type = 'button';
    cancel.addEventListener('click', () => this.close());

    const submit = el('button', 'crt-modal-button mod-cta', actions, t('common.ok'));
    submit.type = 'button';
    submit.addEventListener('click', () => {
      if (this.settled) return;
      const prefix = prefixInput.value;
      const suffix = suffixInput.value;
      let errorKey: I18nKey | null = null;

      if (prefix === '' && suffix === '') {
        errorKey = 'param.error.wrapEmpty';
      } else if (prefix.length > 64 || suffix.length > 64) {
        errorKey = 'param.error.tooLong';
      } else if (/[\r\n]/u.test(prefix) || /[\r\n]/u.test(suffix)) {
        errorKey = 'param.error.newline';
      }

      if (errorKey) {
        errorEl.textContent = t(errorKey);
        return;
      }

      this.settled = true;
      this.resolvePromise?.({ prefix, suffix });
      this.close();
    });

    this.defer(() => prefixInput.focus());
  }

  onClose(): void {
    this.options.signal?.removeEventListener('abort', this.onAbort);
    this.contentEl.replaceChildren();
    if (!this.settled) {
      this.settled = true;
      this.resolvePromise?.(null);
    }
    this.resolvePromise = null;
  }
}

export function openWrapModal(options: WrapModalOptions): Promise<WrapModalResult | null> {
  return new WrapModal(options).wait();
}

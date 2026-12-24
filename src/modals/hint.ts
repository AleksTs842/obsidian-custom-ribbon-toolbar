import { PluginModal } from './lifecycle';
import type { App } from 'obsidian';
import { t } from '../i18n';
import { el } from '../utils/dom';

export type HintMode = 'default' | 'custom' | 'hidden';

export interface HintModalOptions {
  title: string;
  value: string;
  mode: HintMode;
  defaultHint: string;
  onSave(hint: string | null | undefined): void;
}

export class HintModal extends PluginModal {
  private readonly options: HintModalOptions;

  constructor(app: App, options: HintModalOptions) {
    super(app);
    this.options = options;
  }

  onOpen(): void {
    this.modalEl.addClass('crt-hint-modal');
    this.titleEl.setText(this.options.title);
    this.contentEl.replaceChildren();

    const modeText = this.options.mode === 'hidden'
      ? t('settings.hintModeHidden')
      : this.options.mode === 'custom'
        ? t('settings.hintModeCustom')
        : t('settings.hintModeDefault');
    el('div', 'crt-hint-mode', this.contentEl, modeText);
    el('div', 'crt-hint-desc', this.contentEl, t('settings.hintDesc'));

    const defaultBox = el('div', 'crt-hint-default', this.contentEl);
    el('div', 'crt-hint-default-label', defaultBox, t('settings.hintDefaultLabel'));
    el('div', 'crt-hint-default-value', defaultBox, this.options.defaultHint || t('common.none'));

    const textarea = el('textarea', 'crt-hint-input', this.contentEl);
    textarea.rows = 3;
    textarea.value = this.options.value;
    textarea.placeholder = t('settings.hintPlaceholder');
    textarea.setAttribute('aria-label', t('settings.editHintTitle'));

    const actions = el('div', 'crt-modal-actions crt-hint-actions', this.contentEl);

    const reset = el('button', 'crt-modal-button', actions, t('settings.resetHint'));
    reset.type = 'button';
    reset.addEventListener('click', () => {
      this.options.onSave(undefined);
      this.close();
    });

    const hide = el('button', 'crt-modal-button', actions, t('settings.hideHint'));
    hide.type = 'button';
    hide.addEventListener('click', () => {
      this.options.onSave(null);
      this.close();
    });

    const cancel = el('button', 'crt-modal-button', actions, t('common.cancel'));
    cancel.type = 'button';
    cancel.addEventListener('click', () => this.close());

    const save = el('button', 'crt-modal-button mod-cta', actions, t('common.ok'));
    save.type = 'button';
    save.addEventListener('click', () => {
      const value = textarea.value.trim();
      this.options.onSave(value ? value : undefined);
      this.close();
    });

    textarea.addEventListener('keydown', event => {
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        save.click();
      }
    });

    this.defer(() => {
      textarea.focus();
      textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    });
  }

  onClose(): void {
    this.contentEl.replaceChildren();
  }
}

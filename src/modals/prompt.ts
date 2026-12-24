import { PluginModal } from './lifecycle';
import type { App } from 'obsidian';
import { t } from '../i18n';
import { el } from '../utils/dom';

export interface PromptModalOptions {
  title: string;
  placeholder?: string;
  value?: string;
  submitLabel?: string;
  allowEmpty?: boolean;
  onSubmit(value: string): void;
}

export class PromptModal extends PluginModal {
  private readonly options: PromptModalOptions;

  constructor(app: App, options: PromptModalOptions) {
    super(app);
    this.options = options;
  }

  onOpen(): void {
    this.modalEl.addClass('crt-prompt-modal');
    this.titleEl.setText(this.options.title);
    this.contentEl.replaceChildren();

    const input = el('input', 'crt-prompt-input', this.contentEl);
    input.type = 'text';
    input.value = this.options.value ?? '';
    input.placeholder = this.options.placeholder ?? '';
    input.setAttribute('aria-label', this.options.title);

    const actions = el('div', 'crt-modal-actions', this.contentEl);
    const cancel = el('button', 'crt-modal-button', actions, t('common.cancel'));
    cancel.type = 'button';
    const submit = el('button', 'crt-modal-button mod-cta', actions, this.options.submitLabel ?? t('common.ok'));
    submit.type = 'button';

    const finish = (): void => {
      const value = input.value.trim();
      if (!value && !this.options.allowEmpty) return;
      this.options.onSubmit(value);
      this.close();
    };

    cancel.addEventListener('click', () => this.close());
    submit.addEventListener('click', finish);
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        finish();
      }
    });

    this.defer(() => {
      input.focus();
      input.select();
    });
  }

  onClose(): void {
    this.contentEl.replaceChildren();
  }
}

import { PluginModal } from './lifecycle';
import type { App } from 'obsidian';
import { t } from '../i18n';
import { el } from '../utils/dom';

export interface ConfirmModalOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm(): void;
}

export class ConfirmModal extends PluginModal {
  private readonly options: ConfirmModalOptions;

  constructor(app: App, options: ConfirmModalOptions) {
    super(app);
    this.options = options;
  }

  onOpen(): void {
    this.modalEl.addClass('crt-confirm-modal');
    this.titleEl.setText(this.options.title);
    this.contentEl.replaceChildren();
    el('div', 'crt-confirm-message', this.contentEl, this.options.message);

    const actions = el('div', 'crt-modal-actions', this.contentEl);
    const cancel = el('button', 'crt-modal-button', actions, this.options.cancelLabel ?? t('common.cancel'));
    cancel.type = 'button';
    cancel.addEventListener('click', () => this.close());

    const confirm = el('button', 'crt-modal-button mod-cta' + (this.options.danger ? ' mod-warning' : ''), actions, this.options.confirmLabel ?? t('common.confirm'));
    confirm.type = 'button';
    confirm.addEventListener('click', () => {
      this.options.onConfirm();
      this.close();
    });

    this.defer(() => confirm.focus());
  }

  onClose(): void {
    this.contentEl.replaceChildren();
  }
}

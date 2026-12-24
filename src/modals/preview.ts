import { PluginModal } from './lifecycle';
import type { App } from 'obsidian';
import { t } from '../i18n';
import type { I18nKey } from '../i18n';
import type { TransformStats } from '../actions/transform';
import { el } from '../utils/dom';

export const PREVIEW_LINE_LIMIT = 200;

export interface PreviewModalOptions {
  app: App;
  signal?: AbortSignal;
  titleKey: I18nKey;
  /** Inspecting a draft does not apply it to the note. */
  readOnly?: boolean;
  before: string;
  after: string;
  stats: TransformStats;
}

function limitLines(text: string): string {
  const lines = text.split('\n');
  if (lines.length <= PREVIEW_LINE_LIMIT) return text;
  return [
    ...lines.slice(0, PREVIEW_LINE_LIMIT),
    t('preview.truncated', { count: PREVIEW_LINE_LIMIT }),
  ].join('\n');
}

class PreviewModal extends PluginModal {
  private readonly options: PreviewModalOptions;
  private resolvePromise: ((value: boolean) => void) | null = null;
  private settled = false;
  private readonly onAbort = (): void => this.close();

  constructor(options: PreviewModalOptions) {
    super(options.app);
    this.options = options;
  }

  wait(): Promise<boolean> {
    if (this.options.signal?.aborted) return Promise.resolve(false);
    return new Promise(resolve => {
      this.resolvePromise = resolve;
      this.options.signal?.addEventListener('abort', this.onAbort, { once: true });
      this.open();
    });
  }

  onOpen(): void {
    this.modalEl.addClass('crt-preview-modal');
    this.titleEl.setText(t(this.options.titleKey));

    this.contentEl.replaceChildren();
    this.renderBlock(t('preview.before'), this.options.before);
    this.renderBlock(t('preview.after'), this.options.after);

    const actions = el('div', 'crt-modal-actions', this.contentEl);
    const cancel = el('button', 'crt-modal-button', actions, t(this.options.readOnly ? 'common.close' : 'common.cancel'));
    cancel.type = 'button';
    cancel.addEventListener('click', () => this.close());

    if (this.options.readOnly) return;
    const apply = el('button', 'crt-modal-button mod-cta', actions, t('preview.apply'));
    apply.type = 'button';
    apply.addEventListener('click', () => {
      if (this.settled) return;
      this.settled = true;
      this.resolvePromise?.(true);
      this.close();
    });
  }

  onClose(): void {
    this.options.signal?.removeEventListener('abort', this.onAbort);
    this.contentEl.replaceChildren();
    if (!this.settled) {
      this.settled = true;
      this.resolvePromise?.(false);
    }
    this.resolvePromise = null;
  }

  private renderBlock(label: string, text: string): void {
    el('div', 'crt-preview-label', this.contentEl, label);
    const pre = el('pre', 'crt-preview-text', this.contentEl, limitLines(text));
    pre.setAttribute('aria-label', label);
  }
}

export function showPreview(options: PreviewModalOptions): Promise<boolean> {
  return new PreviewModal(options).wait();
}

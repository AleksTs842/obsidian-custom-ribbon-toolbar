import { Notice } from 'obsidian';
import { PluginModal } from './lifecycle';
import type { App } from 'obsidian';
import type { PluginHost } from '../types';
import { t } from '../i18n';
import { exportFileName, serializeSettings, summarizeSettings } from '../config/transfer';
import { downloadText } from '../utils/download';
import { el } from '../utils/dom';

export class ExportSettingsModal extends PluginModal {
  private readonly plugin: PluginHost;

  constructor(app: App, plugin: PluginHost) {
    super(app);
    this.plugin = plugin;
  }

  onOpen(): void {
    this.modalEl.addClass('crt-picker-modal');
    this.titleEl.setText(t('export.title'));
    this.contentEl.replaceChildren();

    const summary = summarizeSettings(this.plugin.settings);
    const lines = [
      t('import.summaryTabs', { count: summary.tabs }),
      t('import.summaryGroups', { count: summary.groups }),
      t('import.summaryButtons', { count: summary.buttons }),
      t('import.summaryReading', { count: summary.readingButtons }),
      t('import.summaryFloating', { count: summary.floatingButtons }),
    ];
    const summaryEl = el('div', 'crt-transfer-summary', this.contentEl);
    for (const line of lines) el('div', 'crt-transfer-line', summaryEl, line);

    el('div', 'crt-transfer-note', this.contentEl, t('export.note'));

    const actions = el('div', 'crt-modal-actions', this.contentEl);
    const cancel = el('button', 'crt-modal-button', actions, t('common.cancel'));
    cancel.type = 'button';
    cancel.addEventListener('click', () => this.close());

    const copy = el('button', 'crt-modal-button', actions, t('export.copy'));
    copy.type = 'button';
    copy.addEventListener('click', () => { void this.copy(); });

    const download = el('button', 'crt-modal-button mod-cta', actions, t('export.download'));
    download.type = 'button';
    download.addEventListener('click', () => this.download());
  }

  onClose(): void {
    this.contentEl.replaceChildren();
  }

  private download(): void {
    downloadText(
      exportFileName(),
      serializeSettings(this.plugin.settings, this.plugin.manifest.version),
      this.modalEl.ownerDocument,
    );
    this.close();
  }

  private async copy(): Promise<void> {
    try {
      const win = this.modalEl.ownerDocument.defaultView ?? window;
      await win.navigator.clipboard.writeText(
        serializeSettings(this.plugin.settings, this.plugin.manifest.version),
      );
      new Notice(t('export.copied'));
      this.close();
    } catch {
      new Notice(t('notice.clipboardUnavailable'));
    }
  }
}

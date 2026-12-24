import { Notice } from 'obsidian';
import { PluginModal } from './lifecycle';
import type { App } from 'obsidian';
import type { PluginHost } from '../types';
import type { ChainConfig } from '../chains/types';
import { chainsFileName, serializeChains, summarizeChains } from '../chains/transfer';
import { t } from '../i18n';
import { downloadText } from '../utils/download';
import { el } from '../utils/dom';

export class ExportChainsModal extends PluginModal {
  private readonly plugin: PluginHost;
  private readonly chains: ChainConfig[];
  private readonly single: boolean;

  constructor(app: App, plugin: PluginHost, chains: ChainConfig[], single = false) {
    super(app);
    this.plugin = plugin;
    this.chains = chains;
    this.single = single;
  }

  onOpen(): void {
    this.modalEl.addClass('crt-picker-modal');
    this.titleEl.setText(t(this.single ? 'chainsExport.titleSingle' : 'chainsExport.title'));
    this.contentEl.replaceChildren();

    const summary = summarizeChains(this.chains);
    const summaryEl = el('div', 'crt-transfer-summary', this.contentEl);
    el('div', 'crt-transfer-line', summaryEl, t('chainsExport.summaryChains', {
      count: summary.chains,
    }));
    el('div', 'crt-transfer-line', summaryEl, t('chainsExport.summarySteps', {
      count: summary.steps,
    }));
    for (const chain of this.chains) {
      el(
        'div',
        'crt-transfer-line',
        summaryEl,
        `${chain.name} — ${t('picker.chainSteps', { count: chain.steps.length })}`,
      );
    }

    el('div', 'crt-transfer-note', this.contentEl, t('chainsExport.note'));

    const actions = el('div', 'crt-modal-actions', this.contentEl);
    const cancel = el('button', 'crt-modal-button', actions, t('common.cancel'));
    cancel.type = 'button';
    cancel.addEventListener('click', () => this.close());

    const copy = el('button', 'crt-modal-button', actions, t('export.copy'));
    copy.type = 'button';
    copy.addEventListener('click', () => {
      void this.copy();
    });

    const download = el('button', 'crt-modal-button mod-cta', actions, t('export.download'));
    download.type = 'button';
    download.addEventListener('click', () => this.download());
  }

  onClose(): void {
    this.contentEl.replaceChildren();
  }

  private serialize(): string {
    return serializeChains(this.chains, this.plugin.manifest.version);
  }

  private download(): void {
    downloadText(chainsFileName(), this.serialize(), this.modalEl.ownerDocument);
    this.close();
  }

  private async copy(): Promise<void> {
    try {
      const win = this.modalEl.ownerDocument.defaultView ?? window;
      await win.navigator.clipboard.writeText(this.serialize());
      new Notice(t('chainsExport.copied'));
      this.close();
    } catch {
      new Notice(t('notice.clipboardUnavailable'));
    }
  }
}

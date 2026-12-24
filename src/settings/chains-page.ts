import { Notice, Setting } from 'obsidian';
import type { PluginHost } from '../types';
import { t } from '../i18n';
import type { ChainConfig } from '../chains/types';
import { MAX_CHAINS } from '../chains/constants';
import { chainScopeLabel } from '../chains/labels';
import { chainIssue, CHAIN_ISSUE_KEYS } from '../chains/validate';
import { newId } from '../config/store';
import { ConfirmModal } from '../modals/confirm';
import { openChainEditorModal } from '../modals/chain-editor';
import { ChainExamplePickerModal } from '../modals/chain-example-picker';
import { ExportChainsModal } from '../modals/export-chains';
import { ImportChainsModal } from '../modals/import-chains';
import { el } from '../utils/dom';
import { LocalizedSettingsPage } from './localized-page';

function nextChainId(used: Set<string>): string {
  let id = newId('chain');
  while (used.has(id)) id = newId('chain');
  used.add(id);
  return id;
}

export class ChainsSettingsPage extends LocalizedSettingsPage {
  private readonly plugin: PluginHost;

  constructor(plugin: PluginHost) {
    super(plugin.unloadSignal);
    this.plugin = plugin;
  }

  display(): void {
    this.beginDisplay('settings.chainsPage');
    this.containerEl.empty();
    this.containerEl.addClass('crt-chains-page');

    el('div', 'crt-hint-desc', this.containerEl, t('settings.chainsDesc'));

    const header = el('div', 'crt-chains-header', this.containerEl);
    const add = el('button', 'crt-commands-button mod-cta', header, t('settings.addChain'));
    add.type = 'button';
    add.disabled = this.plugin.settings.chains.length >= MAX_CHAINS;
    add.addEventListener('click', () => this.addChain());

    const addExample = el('button', 'crt-commands-button', header, t('settings.addChainExample'));
    addExample.type = 'button';
    addExample.disabled = this.plugin.settings.chains.length >= MAX_CHAINS;
    addExample.addEventListener('click', () => this.addExample());

    const importButton = el('button', 'crt-commands-button', header, t('settings.importChains'));
    importButton.type = 'button';
    importButton.addEventListener('click', () => this.importChains());

    const exportAll = el('button', 'crt-commands-button', header, t('settings.exportChains'));
    exportAll.type = 'button';
    exportAll.disabled = this.plugin.settings.chains.length === 0;
    exportAll.addEventListener('click', () => this.exportChains(this.plugin.settings.chains, false));

    const list = el('div', 'crt-chains-list', this.containerEl);
    if (!this.plugin.settings.chains.length) {
      el('div', 'crt-commands-empty', list, t('settings.chainsEmpty'));
      return;
    }

    for (const chain of this.plugin.settings.chains) {
      this.renderChain(list, chain);
    }
  }

  private renderChain(parent: HTMLElement, chain: ChainConfig): void {
    const issue = chainIssue(chain);
    const meta = [
      chainScopeLabel(chain.scope),
      t('picker.chainSteps', { count: chain.steps.length }),
      chain.preview === true
        ? t('settings.chainPreviewOn')
        : t('settings.chainPreviewOff'),
    ].join(' · ');
    const description = issue
      ? `${meta} — ${t(CHAIN_ISSUE_KEYS[issue])}`
      : meta;

    new Setting(parent)
      .setName(chain.name)
      .setDesc(description)
      .addButton(button => button
        .setButtonText(t('settings.editChain'))
        .onClick(() => this.editChain(chain)))
      .addButton(button => button
        .setButtonText(t('settings.exportChain'))
        .onClick(() => this.exportChains([chain], true)))
      .addButton(button => button
        .setButtonText(t('settings.deleteChain'))
        .setDestructive()
        .onClick(() => this.confirmDelete(chain)));
  }

  private addChain(): void {
    const chains = this.plugin.settings.chains;
    if (chains.length >= MAX_CHAINS) {
      new Notice(t('notice.chainLimit'));
      return;
    }

    const used = new Set(chains.map(chain => chain.id));
    openChainEditorModal({
      app: this.plugin.app,
      signal: this.plugin.unloadSignal,
      chain: {
        id: nextChainId(used),
        name: '',
        scope: 'selection-or-block',
        preview: false,
        steps: [],
      },
      isNew: true,
      onSave: chain => this.upsertChain(chain, null),
    });
  }

  private addExample(): void {
    if (this.plugin.settings.chains.length >= MAX_CHAINS) {
      new Notice(t('notice.chainLimit'));
      return;
    }

    new ChainExamplePickerModal(this.plugin.app, {
      onSelect: example => {
        openChainEditorModal({
          app: this.plugin.app,
          signal: this.plugin.unloadSignal,
          chain: example.create(),
          isNew: true,
          onSave: chain => this.upsertChain(chain, null),
        });
      },
    }).open();
  }

  private exportChains(chains: ChainConfig[], single: boolean): void {
    new ExportChainsModal(this.plugin.app, this.plugin, chains, single).open();
  }

  private importChains(): void {
    new ImportChainsModal(this.plugin.app, this.plugin, () => this.display()).open();
  }

  private editChain(chain: ChainConfig): void {
    openChainEditorModal({
      app: this.plugin.app,
      signal: this.plugin.unloadSignal,
      chain,
      onSave: next => this.upsertChain(next, chain.id),
    });
  }

  private confirmDelete(chain: ChainConfig): void {
    new ConfirmModal(this.plugin.app, {
      title: t('settings.deleteChainTitle'),
      message: t('settings.deleteChainDesc', { name: chain.name }),
      confirmLabel: t('settings.deleteChain'),
      danger: true,
      onConfirm: () => {
        void this.deleteChain(chain.id);
      },
    }).open();
  }

  private async upsertChain(chain: ChainConfig, replaceId: string | null): Promise<boolean> {
    const previous = this.plugin.settings.chains;
    const chains = previous.slice();
    const index = replaceId
      ? chains.findIndex(item => item.id === replaceId)
      : -1;
    if (replaceId && index < 0) return false;

    if (index >= 0) chains[index] = chain;
    else chains.push(chain);

    this.plugin.settings.chains = chains;
    if (!await this.plugin.saveSettings()) {
      if (this.plugin.settings.chains === chains) this.plugin.settings.chains = previous;
      return false;
    }
    if (this.plugin.unloadSignal?.aborted) return false;
    this.plugin.refreshBars();
    this.display();
    return true;
  }

  private async deleteChain(id: string): Promise<void> {
    const previous = this.plugin.settings.chains;
    const chains = previous.slice();
    const index = chains.findIndex(chain => chain.id === id);
    if (index < 0) return;

    chains.splice(index, 1);
    this.plugin.settings.chains = chains;
    if (!await this.plugin.saveSettings()) {
      if (this.plugin.settings.chains === chains) this.plugin.settings.chains = previous;
      return;
    }
    if (this.plugin.unloadSignal?.aborted) return;
    this.plugin.refreshBars();
    this.display();
  }
}

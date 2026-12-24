import { Notice } from 'obsidian';
import { PluginModal } from './lifecycle';
import type { App } from 'obsidian';
import type { PluginHost } from '../types';
import type { ChainConfig } from '../chains/types';
import { MAX_CHAINS } from '../chains/constants';
import { chainScopeLabel } from '../chains/labels';
import { chainIssue, CHAIN_ISSUE_KEYS } from '../chains/validate';
import {
  chainsFileName,
  MAX_CHAINS_IMPORT_SIZE,
  parseChainsFile,
  serializeChains,
  type ChainsImportError,
  type ChainsImportResult,
} from '../chains/transfer';
import { newId } from '../config/store';
import type { I18nKey } from '../i18n';
import { localizedDateTime, t } from '../i18n';
import { downloadText } from '../utils/download';
import { el } from '../utils/dom';
import { ConfirmModal } from './confirm';

type ValidImport = Extract<ChainsImportResult, { ok: true }>;
type ImportMode = 'merge' | 'replace';

const ERROR_KEYS: Record<ChainsImportError | 'read-failed', I18nKey> = {
  'read-failed': 'chainsImport.errorReadFailed',
  'too-large': 'chainsImport.errorTooLarge',
  'invalid-json': 'chainsImport.errorInvalidJson',
  'wrong-format': 'chainsImport.errorWrongFormat',
  'unsupported-version': 'chainsImport.errorUnsupportedVersion',
  'invalid-data': 'chainsImport.errorInvalidData',
  'empty': 'chainsImport.errorEmpty',
  'too-many-chains': 'chainsImport.errorTooManyChains',
  'too-many-steps': 'chainsImport.errorTooManySteps',
};

export class ImportChainsModal extends PluginModal {
  private readonly plugin: PluginHost;
  private readonly onImported?: () => void;
  private textarea: HTMLTextAreaElement | null = null;
  private statusEl: HTMLElement | null = null;
  private previewEl: HTMLElement | null = null;
  private importButton: HTMLButtonElement | null = null;
  private backupFirst: HTMLInputElement | null = null;
  private mergeRadio: HTMLInputElement | null = null;
  private replaceRadio: HTMLInputElement | null = null;
  private mode: ImportMode = 'merge';
  private parsed: ValidImport | null = null;
  private readRevision = 0;
  private timer: number | null = null;
  private saving = false;

  constructor(app: App, plugin: PluginHost, onImported?: () => void) {
    super(app);
    this.plugin = plugin;
    this.onImported = onImported;
  }

  onOpen(): void {
    this.modalEl.addClass('crt-picker-modal');
    this.modalEl.addClass('crt-import-modal');
    this.titleEl.setText(t('chainsImport.title'));
    this.contentEl.replaceChildren();

    const fileRow = el('div', 'crt-transfer-file-row', this.contentEl);
    const fileInput = el('input', 'crt-transfer-file-input', fileRow);
    fileInput.type = 'file';
    fileInput.accept = '.json,application/json';
    const choose = el('button', 'crt-commands-button', fileRow, t('chainsImport.chooseFile'));
    choose.type = 'button';
    choose.addEventListener('click', () => fileInput.click());
    const fileName = el('span', 'crt-transfer-file-name', fileRow, t('chainsImport.noFile'));
    fileInput.addEventListener('change', () => {
      const revision = ++this.readRevision;
      if (this.timer !== null) {
        window.clearTimeout(this.timer);
        this.timer = null;
      }
      this.parsed = null;
      this.statusEl?.empty();
      this.previewEl?.empty();
      this.syncState();
      const file = fileInput.files?.[0];
      if (!file) return;
      fileName.setText(file.name);
      if (file.size > MAX_CHAINS_IMPORT_SIZE) {
        this.showError('too-large');
        this.syncState();
        return;
      }
      void file.text().then(text => {
        if (revision !== this.readRevision || !this.textarea) return;
        this.textarea.value = text;
        this.analyze();
      }).catch(() => {
        if (revision !== this.readRevision || !this.textarea) return;
        this.parsed = null;
        this.showError('read-failed');
        this.syncState();
      });
    });

    el('div', 'crt-transfer-label', this.contentEl, t('chainsImport.pasteLabel'));
    this.textarea = el('textarea', 'crt-transfer-textarea', this.contentEl);
    this.textarea.placeholder = t('chainsImport.pastePlaceholder');
    this.textarea.addEventListener('input', () => {
      this.readRevision += 1;
      this.parsed = null;
      this.syncState();
      this.statusEl?.empty();
      this.previewEl?.empty();
      if (this.timer !== null) window.clearTimeout(this.timer);
      this.timer = window.setTimeout(() => {
        this.timer = null;
        this.analyze();
      }, 200);
    });

    this.statusEl = el('div', 'crt-transfer-status', this.contentEl);
    this.previewEl = el('div', 'crt-transfer-preview', this.contentEl);
    el('div', 'crt-transfer-note', this.contentEl, t('chainsImport.note'));

    el('div', 'crt-transfer-label', this.contentEl, t('chainsImport.mode'));
    const mergeLabel = el('label', 'crt-transfer-check', this.contentEl);
    this.mergeRadio = el('input', 'crt-transfer-checkbox', mergeLabel);
    this.mergeRadio.type = 'radio';
    this.mergeRadio.name = 'crt-chains-import-mode';
    this.mergeRadio.checked = true;
    el('span', '', mergeLabel, t('chainsImport.modeMerge'));
    this.mergeRadio.addEventListener('change', () => {
      if (!this.mergeRadio?.checked) return;
      this.mode = 'merge';
      this.syncState();
    });

    const replaceLabel = el('label', 'crt-transfer-check', this.contentEl);
    this.replaceRadio = el('input', 'crt-transfer-checkbox', replaceLabel);
    this.replaceRadio.type = 'radio';
    this.replaceRadio.name = 'crt-chains-import-mode';
    el('span', '', replaceLabel, t('chainsImport.modeReplace'));
    this.replaceRadio.addEventListener('change', () => {
      if (!this.replaceRadio?.checked) return;
      this.mode = 'replace';
      this.syncState();
    });

    const backupLabel = el('label', 'crt-transfer-check', this.contentEl);
    this.backupFirst = el('input', 'crt-transfer-checkbox', backupLabel);
    this.backupFirst.type = 'checkbox';
    this.backupFirst.checked = this.plugin.settings.chains.length > 0;
    el('span', '', backupLabel, t('chainsImport.backupFirst'));

    const actions = el('div', 'crt-modal-actions', this.contentEl);
    const cancel = el('button', 'crt-modal-button', actions, t('common.cancel'));
    cancel.type = 'button';
    cancel.addEventListener('click', () => this.close());
    this.importButton = el('button', 'crt-modal-button mod-cta', actions, t('chainsImport.action'));
    this.importButton.type = 'button';
    this.importButton.disabled = true;
    this.importButton.addEventListener('click', () => this.confirmImport());

    this.defer(() => this.textarea?.focus());
  }

  onClose(): void {
    this.readRevision += 1;
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = null;
    this.contentEl.replaceChildren();
    this.textarea = null;
    this.statusEl = null;
    this.previewEl = null;
    this.importButton = null;
    this.backupFirst = null;
    this.mergeRadio = null;
    this.replaceRadio = null;
    this.parsed = null;
  }

  private analyze(): void {
    const text = this.textarea?.value.trim() ?? '';
    this.parsed = null;
    this.statusEl?.empty();
    this.previewEl?.empty();
    if (!text) {
      this.syncState();
      return;
    }

    const result = parseChainsFile(text);
    if (!result.ok) {
      this.showError(result.error);
      this.syncState();
      return;
    }

    this.parsed = result;
    this.renderPreview(result);
    this.syncState();
  }

  private showError(error: ChainsImportError | 'read-failed'): void {
    if (!this.statusEl) return;
    this.statusEl.empty();
    this.statusEl.addClass('is-error');
    this.statusEl.setText(t(ERROR_KEYS[error]));
  }

  private showLimitError(): void {
    if (!this.statusEl) return;
    this.statusEl.empty();
    this.statusEl.addClass('is-error');
    this.statusEl.setText(t('chainsImport.errorLimit', {
      current: this.plugin.settings.chains.length,
      incoming: this.parsed?.chains.length ?? 0,
      max: MAX_CHAINS,
    }));
  }

  private renderPreview(result: ValidImport): void {
    if (!this.statusEl || !this.previewEl) return;
    this.statusEl.empty();
    this.statusEl.removeClass('is-error');
    this.statusEl.setText(t('chainsImport.valid'));

    this.previewEl.empty();
    el('div', 'crt-transfer-line', this.previewEl, t('chainsExport.summaryChains', {
      count: result.summary.chains,
    }));
    el('div', 'crt-transfer-line', this.previewEl, t('chainsExport.summarySteps', {
      count: result.summary.steps,
    }));

    let issueCount = 0;
    for (const chain of result.chains) {
      const issue = chainIssue(chain);
      if (issue) issueCount += 1;
      const meta = [
        chainScopeLabel(chain.scope),
        t('picker.chainSteps', { count: chain.steps.length }),
        chain.preview === true
          ? t('settings.chainPreviewOn')
          : t('settings.chainPreviewOff'),
      ].join(' · ');
      const suffix = issue ? ` — ${t(CHAIN_ISSUE_KEYS[issue])}` : '';
      el(
        'div',
        issue ? 'crt-transfer-line crt-transfer-warning' : 'crt-transfer-line',
        this.previewEl,
        `${chain.name} — ${meta}${suffix}`,
      );
    }
    if (issueCount > 0) {
      el('div', 'crt-transfer-warning', this.previewEl, t('chainsImport.summaryIssues', {
        count: issueCount,
      }));
    }
    if (result.pluginVersion) {
      el('div', 'crt-transfer-line', this.previewEl, t('import.summaryVersion', {
        version: result.pluginVersion,
      }));
    }
    if (result.exportedAt) {
      el('div', 'crt-transfer-line', this.previewEl, t('import.summaryExported', {
        date: localizedDateTime(result.exportedAt),
      }));
    }
    if (result.repaired) {
      el('div', 'crt-transfer-warning', this.previewEl, t('import.repaired'));
    }
  }

  private syncState(): void {
    if (!this.importButton) return;
    if (!this.parsed || this.saving) {
      this.importButton.disabled = true;
      return;
    }

    if (
      this.mode === 'merge'
      && this.plugin.settings.chains.length + this.parsed.chains.length > MAX_CHAINS
    ) {
      this.showLimitError();
      this.importButton.disabled = true;
      return;
    }

    if (this.statusEl) {
      this.statusEl.empty();
      this.statusEl.removeClass('is-error');
      this.statusEl.setText(t('chainsImport.valid'));
    }
    this.importButton.disabled = false;
  }

  private confirmImport(): void {
    if (!this.parsed || this.saving) return;
    const parsed = this.parsed;
    const revision = this.readRevision;
    const mode = this.mode;
    const backupFirst = this.backupFirst?.checked === true;
    if (mode === 'replace') {
      new ConfirmModal(this.app, {
        title: t('chainsImport.confirmTitle'),
        message: t('chainsImport.confirmDesc'),
        confirmLabel: t('chainsImport.action'),
        danger: true,
        onConfirm: () => {
          if (
            this.parsed !== parsed
            || this.readRevision !== revision
            || !this.modalEl.isConnected
            || this.plugin.unloadSignal?.aborted
          ) return;
          void this.applyImport(parsed, mode, backupFirst);
        },
      }).open();
      return;
    }
    void this.applyImport(parsed, mode, backupFirst);
  }

  private prepareChains(chains: ChainConfig[]): ChainConfig[] {
    const usedChainIds = new Set(this.plugin.settings.chains.map(chain => chain.id));
    return chains.map(chain => {
      let id = newId('chain');
      while (usedChainIds.has(id)) id = newId('chain');
      usedChainIds.add(id);

      const usedStepIds = new Set<string>();
      const steps = chain.steps.map(step => {
        let stepId = newId('step');
        while (usedStepIds.has(stepId)) stepId = newId('step');
        usedStepIds.add(stepId);
        return { ...step, id: stepId, params: { ...step.params } };
      });
      return { ...chain, id, steps, preview: chain.preview === true };
    });
  }

  private async applyImport(
    parsed: ValidImport,
    mode: ImportMode,
    backupFirst: boolean,
  ): Promise<void> {
    if (this.saving || this.plugin.unloadSignal?.aborted) return;

    if (backupFirst && this.plugin.settings.chains.length > 0) {
      downloadText(
        chainsFileName(),
        serializeChains(this.plugin.settings.chains, this.plugin.manifest.version),
        this.modalEl.ownerDocument,
      );
    }

    const imported = this.prepareChains(parsed.chains);
    const previous = this.plugin.settings.chains;
    if (mode !== 'replace' && previous.length + imported.length > MAX_CHAINS) {
      this.syncState();
      return;
    }
    const next = mode === 'replace' ? imported : [...previous, ...imported];
    this.saving = true;
    const unlock = this.lockControls();
    this.plugin.settings.chains = next;
    try {
      if (!await this.plugin.saveSettings()) {
        if (this.plugin.settings.chains === next) this.plugin.settings.chains = previous;
        this.statusEl?.addClass('is-error');
        this.statusEl?.setText(t('notice.saveFailed'));
        return;
      }
      if (this.plugin.unloadSignal?.aborted) return;
      this.plugin.refreshBars();
      if (!this.modalEl.isConnected) return;
      this.onImported?.();
      new Notice(t('chainsImport.success', { count: imported.length }));
      this.close();
    } finally {
      this.saving = false;
      unlock();
    }
  }
}

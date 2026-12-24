import { Notice } from 'obsidian';
import { PluginModal } from './lifecycle';
import type { App } from 'obsidian';
import type { PluginHost } from '../types';
import { localizedDateTime, setLanguage, t } from '../i18n';
import {
  exportFileName,
  MAX_IMPORT_SIZE,
  mergePanelData,
  parseSettingsFile,
  serializeSettings,
  type ImportError,
  type ImportResult,
} from '../config/transfer';
import { downloadText } from '../utils/download';
import { el } from '../utils/dom';
import { ConfirmModal } from './confirm';
import { cloneData } from '../config/defaults';

type ValidImport = Extract<ImportResult, { ok: true }>;

const ERROR_KEYS: Record<ImportError | 'read-failed', Parameters<typeof t>[0]> = {
  'read-failed': 'import.errorReadFailed',
  'too-large': 'import.errorTooLarge',
  'invalid-json': 'import.errorInvalidJson',
  'wrong-format': 'import.errorWrongFormat',
  'unsupported-format-version': 'import.errorUnsupportedVersion',
  'unsupported-schema-version': 'import.errorUnsupportedSchema',
  'invalid-data': 'import.errorInvalidData',
};

export class ImportSettingsModal extends PluginModal {
  private readonly plugin: PluginHost;
  private readonly onImported?: () => void;
  private textarea: HTMLTextAreaElement | null = null;
  private statusEl: HTMLElement | null = null;
  private previewEl: HTMLElement | null = null;
  private importButton: HTMLButtonElement | null = null;
  private applyLanguage: HTMLInputElement | null = null;
  private backupFirst: HTMLInputElement | null = null;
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
    this.titleEl.setText(t('import.title'));
    this.contentEl.replaceChildren();

    const fileRow = el('div', 'crt-transfer-file-row', this.contentEl);
    const fileInput = el('input', 'crt-transfer-file-input', fileRow);
    fileInput.type = 'file';
    fileInput.accept = '.json,application/json';
    const choose = el('button', 'crt-commands-button', fileRow, t('import.chooseFile'));
    choose.type = 'button';
    choose.addEventListener('click', () => fileInput.click());
    const fileName = el('span', 'crt-transfer-file-name', fileRow, t('import.noFile'));
    fileInput.addEventListener('change', () => {
      const revision = ++this.readRevision;
      if (this.timer !== null) {
        window.clearTimeout(this.timer);
        this.timer = null;
      }
      const file = fileInput.files?.[0];
      if (!file) return;
      fileName.setText(file.name);
      this.parsed = null;
      this.previewEl?.empty();
      this.updateButton();
      if (file.size > MAX_IMPORT_SIZE) {
        this.showError('too-large');
        this.updateButton();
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
        this.updateButton();
      });
    });

    el('div', 'crt-transfer-label', this.contentEl, t('import.pasteLabel'));
    this.textarea = el('textarea', 'crt-transfer-textarea', this.contentEl);
    this.textarea.placeholder = t('import.pastePlaceholder');
    this.textarea.addEventListener('input', () => {
      this.readRevision += 1;
      this.parsed = null;
      this.updateButton();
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
    el('div', 'crt-transfer-note', this.contentEl, t('import.chainsNote'));

    const applyLabel = el('label', 'crt-transfer-check', this.contentEl);
    this.applyLanguage = el('input', 'crt-transfer-checkbox', applyLabel);
    this.applyLanguage.type = 'checkbox';
    this.applyLanguage.checked = false;
    el('span', '', applyLabel, t('import.applyLanguage'));

    const backupLabel = el('label', 'crt-transfer-check', this.contentEl);
    this.backupFirst = el('input', 'crt-transfer-checkbox', backupLabel);
    this.backupFirst.type = 'checkbox';
    this.backupFirst.checked = true;
    el('span', '', backupLabel, t('import.backupFirst'));

    const actions = el('div', 'crt-modal-actions', this.contentEl);
    const cancel = el('button', 'crt-modal-button', actions, t('common.cancel'));
    cancel.type = 'button';
    cancel.addEventListener('click', () => this.close());
    this.importButton = el('button', 'crt-modal-button mod-cta', actions, t('import.action'));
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
    this.applyLanguage = null;
    this.backupFirst = null;
    this.parsed = null;
  }

  private analyze(): void {
    const text = this.textarea?.value.trim() ?? '';
    this.parsed = null;
    this.statusEl?.empty();
    this.previewEl?.empty();
    if (!text) {
      this.updateButton();
      return;
    }

    const result = parseSettingsFile(text);
    if (!result.ok) {
      this.showError(result.error);
      this.updateButton();
      return;
    }

    this.parsed = result;
    this.renderPreview(result);
    this.updateButton();
  }

  private showError(error: ImportError | 'read-failed'): void {
    if (!this.statusEl) return;
    this.statusEl.empty();
    this.statusEl.addClass('is-error');
    this.statusEl.setText(t(ERROR_KEYS[error]));
  }

  private renderPreview(result: ValidImport): void {
    if (!this.statusEl || !this.previewEl) return;
    this.statusEl.empty();
    this.statusEl.removeClass('is-error');
    this.statusEl.setText(t('import.valid'));

    this.previewEl.empty();
    const language = result.data.language === 'en'
      ? t('settings.languageEn')
      : result.data.language === 'ru'
        ? t('settings.languageRu')
        : t('settings.languageAuto');
    const lines = [
      t('import.summaryTabs', { count: result.summary.tabs }),
      t('import.summaryGroups', { count: result.summary.groups }),
      t('import.summaryButtons', { count: result.summary.buttons }),
      t('import.summaryReading', { count: result.summary.readingButtons }),
      t('import.summaryFloating', { count: result.summary.floatingButtons }),
      t('import.summaryLanguage', { language }),
    ];
    if (result.pluginVersion) lines.push(t('import.summaryVersion', { version: result.pluginVersion }));
    if (result.exportedAt) lines.push(t('import.summaryExported', { date: localizedDateTime(result.exportedAt) }));
    for (const line of lines) el('div', 'crt-transfer-line', this.previewEl, line);
    if (result.repaired) {
      el('div', 'crt-transfer-warning', this.previewEl, t('import.repaired'));
    }
  }

  private updateButton(): void {
    if (this.importButton) this.importButton.disabled = this.saving || !this.parsed;
  }

  private confirmImport(): void {
    if (!this.parsed || this.saving) return;
    const parsed = this.parsed;
    const revision = this.readRevision;
    const applyLanguage = this.applyLanguage?.checked === true;
    const backupFirst = this.backupFirst?.checked === true;
    new ConfirmModal(this.app, {
      title: t('import.confirmTitle'),
      message: t('import.confirmDesc'),
      confirmLabel: t('import.action'),
      danger: true,
      onConfirm: () => {
        if (
          this.parsed !== parsed
          || this.readRevision !== revision
          || !this.modalEl.isConnected
          || this.plugin.unloadSignal?.aborted
        ) return;
        void this.applyImport(parsed, applyLanguage, backupFirst);
      },
    }).open();
  }

  private async applyImport(
    parsed: ValidImport,
    applyLanguage: boolean,
    backupFirst: boolean,
  ): Promise<void> {
    if (this.saving || this.plugin.unloadSignal?.aborted) return;
    if (backupFirst) {
      downloadText(
        exportFileName(),
        serializeSettings(this.plugin.settings, this.plugin.manifest.version),
        this.modalEl.ownerDocument,
      );
    }

    const data = cloneData(parsed.data);
    if (!applyLanguage) data.language = this.plugin.settings.language;
    const previous = this.plugin.settings;
    const next = mergePanelData(data, previous.chains);
    this.saving = true;
    const unlock = this.lockControls();
    this.plugin.settings = next;
    try {
      if (!await this.plugin.saveSettings()) {
        if (this.plugin.settings === next) this.plugin.settings = previous;
        this.statusEl?.addClass('is-error');
        this.statusEl?.setText(t('notice.saveFailed'));
        return;
      }
      if (this.plugin.unloadSignal?.aborted) return;
      setLanguage(this.plugin.settings.language);
      this.plugin.refreshBars();
      if (!this.modalEl.isConnected) return;
      this.onImported?.();
      new Notice(t('import.success'));
      this.close();
    } finally {
      this.saving = false;
      unlock();
      this.updateButton();
    }
  }
}

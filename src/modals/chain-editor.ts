import { MarkdownView, Notice } from 'obsidian';
import { PluginModal } from './lifecycle';
import type { App } from 'obsidian';
import { t } from '../i18n';
import type { I18nKey } from '../i18n';
import type { ParamSpec, ParamValues } from '../actions/transform';
import type { ChainConfig, ChainScope, ChainStepConfig, ChainTransform } from '../chains/types';
import { MAX_CHAIN_STEPS } from '../chains/constants';
import { getChainableTransform } from '../chains/registry';
import { chainStepLabel, runChainSteps } from '../chains/run';
import { resolveScope } from '../actions/scope';
import { newId } from '../config/store';
import { openParamModal } from './params';
import { showPreview } from './preview';
import { ChainStepPickerModal } from '../pickers/chain-step';
import { applyIcon, applyTooltip, el } from '../utils/dom';

export interface ChainEditorModalOptions {
  app: App;
  signal?: AbortSignal;
  chain: ChainConfig;
  isNew?: boolean;
  onSave(chain: ChainConfig): boolean | void | Promise<boolean | void>;
}

function cloneChain(chain: ChainConfig): ChainConfig {
  return {
    ...chain,
    steps: chain.steps.map(step => ({ ...step, params: { ...step.params } })),
  };
}

function paramValue(spec: ParamSpec, values: ParamValues, defaults: ParamValues): ParamValues[string] {
  if (spec.name in values) return values[spec.name];
  if (spec.name in defaults) return defaults[spec.name];
  return spec.defaultValue;
}

function summarizeParams(transform: ChainTransform, params: ParamValues): string {
  const parts: string[] = [];
  for (const spec of transform.params) {
    const value = paramValue(spec, params, transform.defaults);
    if (spec.type === 'boolean') {
      if (value === true) parts.push(t(spec.labelKey));
      continue;
    }
    if (value === undefined || value === null || String(value) === '') continue;

    let rendered = String(value);
    if (spec.type === 'select') {
      const option = spec.options?.find(item => item.value === rendered);
      if (option) rendered = option.labelKey ? t(option.labelKey) : option.label ?? option.value;
    }
    parts.push(`${t(spec.labelKey)}: ${rendered}`);
  }
  return parts.join(' · ');
}

function nextStepId(used: Set<string>): string {
  let id = newId('step');
  while (used.has(id)) id = newId('step');
  used.add(id);
  return id;
}

export class ChainEditorModal extends PluginModal {
  private readonly options: ChainEditorModalOptions;
  private readonly draft: ChainConfig;
  private nameInput: HTMLInputElement | null = null;
  private saving = false;
  private readonly lifetime = new AbortController();
  private previewController: AbortController | null = null;
  private readonly onAbort = (): void => this.close();

  constructor(options: ChainEditorModalOptions) {
    super(options.app);
    this.options = options;
    this.draft = cloneChain(options.chain);
  }

  onOpen(): void {
    if (this.options.signal?.aborted) {
      this.close();
      return;
    }
    this.options.signal?.addEventListener('abort', this.onAbort, { once: true });
    this.modalEl.addClass('crt-chain-editor-modal');
    this.titleEl.setText(t(this.options.isNew ? 'settings.newChain' : 'settings.editChainTitle'));
    this.render();
  }

  onClose(): void {
    this.options.signal?.removeEventListener('abort', this.onAbort);
    this.lifetime.abort();
    this.previewController?.abort();
    this.previewController = null;
    this.nameInput = null;
    this.contentEl.replaceChildren();
  }

  private render(): void {
    this.contentEl.replaceChildren();
    this.contentEl.addClass('crt-chain-editor');

    this.renderFields();
    this.renderSteps();
    this.renderActions();
  }

  private renderFields(): void {
    const nameRow = el('div', 'crt-param-row', this.contentEl);
    el('label', 'crt-param-label', nameRow, t('settings.chainName'));
    const input = el('input', 'crt-param-input', nameRow);
    input.type = 'text';
    input.value = this.draft.name;
    input.maxLength = 100;
    input.placeholder = t('settings.chainNamePlaceholder');
    input.addEventListener('input', () => {
      this.draft.name = input.value;
    });
    this.nameInput = input;

    const scopeRow = el('div', 'crt-param-row', this.contentEl);
    el('label', 'crt-param-label', scopeRow, t('settings.chainScope'));
    el('div', 'crt-param-hint', scopeRow, t('settings.chainScopeDesc'));
    const select = el('select', 'dropdown crt-param-input', scopeRow);
    const options: Array<[ChainScope, I18nKey]> = [
      ['selection-or-block', 'chain.scope.selectionOrBlock'],
      ['selection-or-document-body', 'chain.scope.selectionOrDocumentBody'],
    ];
    for (const [value, key] of options) {
      const option = el('option', '', select, t(key));
      option.value = value;
    }
    select.value = this.draft.scope;
    select.addEventListener('change', () => {
      this.draft.scope = select.value === 'selection-or-document-body'
        ? 'selection-or-document-body'
        : 'selection-or-block';
    });

    const previewRow = el('label', 'crt-param-checkbox crt-chain-preview-toggle', this.contentEl);
    const preview = el('input', '', previewRow);
    preview.type = 'checkbox';
    preview.checked = this.draft.preview === true;
    preview.addEventListener('change', () => {
      this.draft.preview = preview.checked;
    });
    el('span', '', previewRow, t('settings.chainPreview'));
  }

  private renderSteps(): void {
    const header = el('div', 'crt-chain-steps-header', this.contentEl);
    el('div', 'crt-chain-steps-title', header, t('settings.chainSteps'));

    const add = el('button', 'crt-commands-button', header, t('settings.chainAddStep'));
    add.type = 'button';
    add.disabled = this.draft.steps.length >= MAX_CHAIN_STEPS;
    add.addEventListener('click', () => this.addStep());

    const list = el('div', 'crt-chain-step-list', this.contentEl);
    if (!this.draft.steps.length) {
      el('div', 'crt-commands-empty', list, t('settings.chainNoSteps'));
      return;
    }

    this.draft.steps.forEach((step, index) => this.renderStep(list, step, index));
  }

  private renderStep(parent: HTMLElement, step: ChainStepConfig, index: number): void {
    const transform = getChainableTransform(step.builtinId);
    const row = el('div', 'crt-chain-step', parent);

    el('span', 'crt-chain-step-index', row, String(index + 1));

    const icon = el('span', 'crt-chain-step-icon', row);
    applyIcon(icon, transform ? transform.icon : 'help-circle');

    const text = el('span', 'crt-chain-step-text', row);
    el(
      'span',
      'crt-chain-step-name',
      text,
      transform ? t(transform.labelKey) : step.builtinId,
    );
    const summary = transform
      ? summarizeParams(transform, step.params)
      : t('settings.chainStepUnavailable');
    el(
      'span',
      'crt-chain-step-summary',
      text,
      summary || t('settings.chainNoParams'),
    );

    const controls = el('span', 'crt-chain-step-controls', row);

    const up = el('button', 'crt-commands-icon-button', controls);
    up.type = 'button';
    applyIcon(up, 'arrow-up');
    applyTooltip(up, t('settings.chainMoveUp'));
    up.disabled = index === 0;
    up.addEventListener('click', () => this.moveStep(index, -1));

    const down = el('button', 'crt-commands-icon-button', controls);
    down.type = 'button';
    applyIcon(down, 'arrow-down');
    applyTooltip(down, t('settings.chainMoveDown'));
    down.disabled = index === this.draft.steps.length - 1;
    down.addEventListener('click', () => this.moveStep(index, 1));

    if (transform && transform.params.length > 0) {
      const params = el('button', 'crt-commands-icon-button', controls);
      params.type = 'button';
      applyIcon(params, 'settings-2');
      applyTooltip(params, t('settings.chainEditParams'));
      params.addEventListener('click', () => {
        void this.editParams(step, transform);
      });
    }

    const remove = el('button', 'crt-commands-icon-button', controls);
    remove.type = 'button';
    applyIcon(remove, 'trash-2');
    applyTooltip(remove, t('settings.chainDeleteStep'));
    remove.addEventListener('click', () => {
      this.draft.steps.splice(index, 1);
      this.render();
    });
  }

  private renderActions(): void {
    const actions = el('div', 'crt-modal-actions', this.contentEl);

    const preview = el('button', 'crt-modal-button', actions, t('settings.chainPreviewButton'));
    preview.type = 'button';
    preview.addEventListener('click', () => {
      void this.preview();
    });

    const cancel = el('button', 'crt-modal-button', actions, t('common.cancel'));
    cancel.type = 'button';
    cancel.addEventListener('click', () => this.close());

    const save = el('button', 'crt-modal-button mod-cta', actions, t('common.save'));
    save.type = 'button';
    save.addEventListener('click', () => { void this.save(); });
  }

  private addStep(): void {
    if (this.draft.steps.length >= MAX_CHAIN_STEPS) {
      new Notice(t('notice.chainStepLimit'));
      return;
    }

    new ChainStepPickerModal(this.app, {
      onSelect: transform => {
        const used = new Set(this.draft.steps.map(step => step.id));
        this.draft.steps.push({
          id: nextStepId(used),
          builtinId: transform.builtinId,
          params: { ...transform.defaults },
        });
        this.render();
      },
    }).open();
  }

  private moveStep(index: number, delta: number): void {
    const target = index + delta;
    if (target < 0 || target >= this.draft.steps.length) return;
    const [step] = this.draft.steps.splice(index, 1);
    this.draft.steps.splice(target, 0, step);
    this.render();
  }

  private async editParams(step: ChainStepConfig, transform: ChainTransform): Promise<void> {
    const values = await openParamModal({
      app: this.app,
      signal: this.lifetime.signal,
      titleKey: transform.titleKey ?? transform.labelKey,
      specs: transform.params,
      values: { ...transform.defaults, ...step.params },
      ...(transform.validate ? { validate: transform.validate } : {}),
    });
    if (!values || this.lifetime.signal.aborted) return;

    const next: ParamValues = {};
    for (const spec of transform.params) {
      next[spec.name] = values[spec.name] ?? spec.defaultValue;
    }
    step.params = next;
    this.render();
  }

  private async preview(): Promise<void> {
    if (this.lifetime.signal.aborted) return;
    this.previewController?.abort();
    const controller = new AbortController();
    this.previewController = controller;
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    const editor = view?.editor ?? null;
    if (!editor) {
      new Notice(t('notice.chainPreviewNoEditor'));
      return;
    }

    const scope = resolveScope(editor, this.draft.scope);
    if (!scope) {
      new Notice(t('notice.blockRequired'));
      return;
    }

    const draft = cloneChain(this.draft);
    const result = await runChainSteps(scope, draft, controller.signal);
    if (controller.signal.aborted) return;
    if (!result.ok) {
      new Notice((result.errorStepId ? t('notice.chainPreviewFailed', {
        step: chainStepLabel(draft, result.errorStepId),
      }) : t('notice.chainPreviewFailedGeneral')) + (result.error && result.error.messageKey !== 'notice.chainFailed'
        ? ` ${t(result.error.messageKey)}` : ''));
      return;
    }

    if (!result.changed) {
      new Notice(t('notice.noChanges'));
      return;
    }

    await showPreview({
      app: this.app,
      signal: controller.signal,
      titleKey: 'preview.title',
      readOnly: true,
      before: scope.text,
      after: result.text,
      stats: result.stats,
    });
  }

  private async save(): Promise<void> {
    if (this.saving || this.lifetime.signal.aborted) return;
    const name = this.draft.name.trim();
    if (!name) {
      new Notice(t('settings.chainNameRequired'));
      this.nameInput?.focus();
      return;
    }
    if (!this.draft.steps.length) {
      new Notice(t('settings.chainStepsRequired'));
      return;
    }
    if (this.draft.steps.length > MAX_CHAIN_STEPS) {
      new Notice(t('notice.chainStepLimit'));
      return;
    }

    this.saving = true;
    const unlock = this.lockControls();
    try {
      const saved = await this.options.onSave({
        ...cloneChain(this.draft),
        name,
        preview: this.draft.preview === true,
      });
      if (saved !== false && !this.lifetime.signal.aborted) this.close();
    } finally {
      this.saving = false;
      unlock();
    }
  }
}

export function openChainEditorModal(options: ChainEditorModalOptions): void {
  new ChainEditorModal(options).open();
}

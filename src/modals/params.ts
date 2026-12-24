import { PluginModal } from './lifecycle';
import type { App } from 'obsidian';
import { t } from '../i18n';
import type { I18nKey } from '../i18n';
import type {
  ParamSpec,
  ParamValidationError,
  ParamValues,
} from '../actions/transform';
import { el } from '../utils/dom';

export interface ParamModalOptions {
  app: App;
  signal?: AbortSignal;
  titleKey: I18nKey;
  specs: ParamSpec[];
  values: ParamValues;
  /** Дополнительная проверка, например пустые prefix/suffix у wrap-lines. */
  validate?: (values: ParamValues) => ParamValidationError[];
}

function requiredNow(spec: ParamSpec, values: ParamValues): boolean {
  if (spec.required) return true;
  if (!spec.requiredWhen) return false;
  return String(values[spec.requiredWhen.name]) === spec.requiredWhen.equals;
}

export function isParamVisible(spec: ParamSpec, values: ParamValues): boolean {
  if (!spec.visibleWhen) return true;
  const conditions = Array.isArray(spec.visibleWhen) ? spec.visibleWhen : [spec.visibleWhen];
  return conditions.every(condition => String(values[condition.name]) === condition.equals);
}

export function paramDescriptionKey(
  spec: ParamSpec,
  values: ParamValues,
): I18nKey | undefined {
  if (!spec.descriptionByValue) return spec.descriptionKey;
  const value = String(values[spec.descriptionByValue.name] ?? '');
  return spec.descriptionByValue.values[value];
}

export function validateParams(
  specs: ParamSpec[],
  values: ParamValues,
): ParamValidationError[] {
  const errors: ParamValidationError[] = [];

  for (const spec of specs) {
    if (!isParamVisible(spec, values)) continue;
    const value = values[spec.name] ?? spec.defaultValue;
    const required = requiredNow(spec, values);

    if (spec.type === 'text' || spec.type === 'textarea') {
      if (typeof value !== 'string') {
        errors.push({ name: spec.name, messageKey: 'notice.invalidParams' });
        continue;
      }
      const empty = spec.allowWhitespace ? value.length === 0 : value.trim() === '';
      if (required && empty) {
        errors.push({ name: spec.name, messageKey: 'param.error.required' });
        continue;
      }
      if (spec.maxLength !== undefined && value.length > spec.maxLength) {
        errors.push({ name: spec.name, messageKey: 'param.error.tooLong' });
      }
      if (spec.forbidNewlines && /[\r\n]/u.test(value)) {
        errors.push({ name: spec.name, messageKey: 'param.error.newline' });
      }
      continue;
    }

    if (spec.type === 'boolean') {
      if (typeof value !== 'boolean') {
        errors.push({ name: spec.name, messageKey: 'notice.invalidParams' });
      }
      continue;
    }

    if (spec.type === 'integer') {
      if (value === '') {
        if (required) errors.push({ name: spec.name, messageKey: 'param.error.range' });
        continue;
      }
      if (typeof value !== 'number' || !Number.isInteger(value)) {
        errors.push({ name: spec.name, messageKey: 'param.error.range' });
        continue;
      }
      if (spec.min !== undefined && value < spec.min) {
        errors.push({ name: spec.name, messageKey: 'param.error.range' });
      }
      if (spec.max !== undefined && value > spec.max) {
        errors.push({ name: spec.name, messageKey: 'param.error.range' });
      }
      continue;
    }

    if (spec.type === 'select') {
      if (typeof value !== 'string' || !spec.options?.some(option => option.value === value)) {
        errors.push({ name: spec.name, messageKey: 'param.error.option' });
      }
    }
  }

  return errors;
}

function readInput(spec: ParamSpec, input: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement): string | number | boolean {
  if (spec.type === 'boolean') return (input as HTMLInputElement).checked;
  if (spec.type === 'integer') {
    const raw = input.value.trim();
    return raw === '' ? '' : Number(raw);
  }
  return input.value;
}

class ParamModal extends PluginModal {
  private readonly options: ParamModalOptions;
  private readonly values: ParamValues;
  private readonly errors = new Map<string, I18nKey>();
  private resolvePromise: ((value: ParamValues | null) => void) | null = null;
  private settled = false;
  private readonly onAbort = (): void => this.close();

  constructor(options: ParamModalOptions) {
    super(options.app);
    this.options = options;
    this.values = { ...options.values };
    for (const spec of options.specs) {
      if (!(spec.name in this.values)) this.values[spec.name] = spec.defaultValue;
    }
  }

  wait(): Promise<ParamValues | null> {
    if (this.options.signal?.aborted) return Promise.resolve(null);
    return new Promise(resolve => {
      this.resolvePromise = resolve;
      this.options.signal?.addEventListener('abort', this.onAbort, { once: true });
      this.open();
    });
  }

  onOpen(): void {
    this.modalEl.addClass('crt-param-modal');
    this.titleEl.setText(t(this.options.titleKey));
    this.render();
  }

  onClose(): void {
    this.options.signal?.removeEventListener('abort', this.onAbort);
    this.contentEl.replaceChildren();
    if (!this.settled) {
      this.settled = true;
      this.resolvePromise?.(null);
    }
    this.resolvePromise = null;
  }

  private finish(): void {
    if (this.settled) return;
    const errors = [
      ...validateParams(this.options.specs, this.values),
      ...(this.options.validate?.(this.values) ?? []),
    ];
    this.errors.clear();
    for (const error of errors) this.errors.set(error.name, error.messageKey);
    if (errors.length) {
      this.render();
      return;
    }

    this.settled = true;
    this.resolvePromise?.(this.values);
    this.close();
  }

  private render(): void {
    this.contentEl.replaceChildren();

    for (const spec of this.options.specs) {
      if (!isParamVisible(spec, this.values)) continue;
      this.renderField(spec);
    }

    const actions = el('div', 'crt-modal-actions', this.contentEl);
    const cancel = el('button', 'crt-modal-button', actions, t('common.cancel'));
    cancel.type = 'button';
    cancel.addEventListener('click', () => this.close());

    const submit = el('button', 'crt-modal-button mod-cta', actions, t('common.ok'));
    submit.type = 'button';
    submit.addEventListener('click', () => this.finish());
  }

  private renderField(spec: ParamSpec): void {
    const row = el('div', 'crt-param-row', this.contentEl);
    const label = el('label', 'crt-param-label', row, t(spec.labelKey));
    const dynamicDescription = spec.descriptionByValue
      ? paramDescriptionKey(spec, this.values)
      : undefined;

    if (dynamicDescription) {
      label.title = t(dynamicDescription);
    } else if (spec.descriptionKey) {
      label.title = t(spec.descriptionKey);
      el('div', 'crt-param-hint', row, t(spec.descriptionKey));
    }

    let input: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

    if (spec.type === 'textarea') {
      const textarea = el('textarea', 'crt-param-input', row);
      textarea.rows = 4;
      textarea.value = String(this.values[spec.name] ?? '');
      if (spec.placeholderKey) textarea.placeholder = t(spec.placeholderKey);
      input = textarea;
    } else if (spec.type === 'select') {
      const select = el('select', 'dropdown crt-param-input', row);
      for (const option of spec.options ?? []) {
        const optionEl = el('option', '', select, option.labelKey ? t(option.labelKey) : (option.label ?? option.value));
        optionEl.value = option.value;
      }
      select.value = String(this.values[spec.name] ?? spec.defaultValue);
      input = select;
    } else if (spec.type === 'boolean') {
      const wrapper = el('label', 'crt-param-checkbox', row);
      const checkbox = el('input', '', wrapper);
      checkbox.type = 'checkbox';
      checkbox.checked = Boolean(this.values[spec.name] ?? spec.defaultValue);
      input = checkbox;
    } else {
      const inputEl = el('input', 'crt-param-input', row);
      inputEl.type = spec.type === 'integer' ? 'number' : 'text';
      if (spec.type === 'integer') {
        if (spec.min !== undefined) inputEl.min = String(spec.min);
        if (spec.max !== undefined) inputEl.max = String(spec.max);
      }
      inputEl.value = String(this.values[spec.name] ?? '');
      if (spec.placeholderKey) inputEl.placeholder = t(spec.placeholderKey);
      input = inputEl;
    }

    if (spec.type === 'text' || spec.type === 'textarea' || spec.type === 'integer') {
      input.addEventListener('input', () => {
        this.values[spec.name] = readInput(spec, input);
      });
    } else {
      input.addEventListener('change', () => {
        this.values[spec.name] = readInput(spec, input);
        this.render();
      });
    }

    if (dynamicDescription) {
      el('div', 'crt-param-hint', row, t(dynamicDescription));
    }

    const errorKey = this.errors.get(spec.name);
    if (errorKey) {
      el('div', 'crt-param-error', row, t(errorKey));
    }
  }
}

export function openParamModal(options: ParamModalOptions): Promise<ParamValues | null> {
  return new ParamModal(options).wait();
}

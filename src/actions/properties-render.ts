import { parseYaml } from 'obsidian';
import { t } from '../i18n';
import { clear, el } from '../utils/dom';

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?=\r?\n|$)/;

export interface FrontmatterResult {
  values: Record<string, unknown> | null;
  raw: string;
  error: boolean;
  hasFrontmatter: boolean;
}

export function readFrontmatter(text: string): FrontmatterResult {
  const match = FRONTMATTER.exec(text);
  if (!match) return { values: null, raw: '', error: false, hasFrontmatter: false };
  const raw = match[1];
  try {
    const parsed: unknown = parseYaml(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { values: parsed as Record<string, unknown>, raw, error: false, hasFrontmatter: true };
    }
    return { values: null, raw, error: true, hasFrontmatter: true };
  } catch {
    return { values: null, raw, error: true, hasFrontmatter: true };
  }
}

export function valueText(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) {
    return value.map(item => valueText(item)).join(', ');
  }
  try {
    return JSON.stringify(value) ?? '—';
  } catch {
    return '—';
  }
}

/** Draw the note frontmatter table into a container, replacing its content. */
export function renderPropertiesBody(
  container: HTMLElement,
  text: string,
  hasFile: boolean,
): void {
  clear(container);

  if (!hasFile) {
    el('div', 'crt-popover-empty', container, t('props.noFile'));
    return;
  }

  const result = readFrontmatter(text);
  if (!result.hasFrontmatter) {
    el('div', 'crt-popover-empty', container, t('props.empty'));
    return;
  }
  if (result.error || !result.values) {
    el('div', 'crt-popover-empty', container, t('props.yamlError'));
    el('div', 'crt-popover-label', container, t('props.raw'));
    el('pre', 'crt-popover-raw', container, result.raw);
    return;
  }

  const keys = Object.keys(result.values);
  if (!keys.length) {
    el('div', 'crt-popover-empty', container, t('props.empty'));
    return;
  }

  const table = el('div', 'crt-popover-table', container);
  for (const key of keys) {
    const row = el('div', 'crt-popover-row', table);
    el('div', 'crt-popover-key', row, key);
    el('div', 'crt-popover-value', row, valueText(result.values[key]));
  }
}

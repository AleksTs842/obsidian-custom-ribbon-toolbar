import type { Editor } from 'obsidian';
import type { I18nKey } from '../i18n';
import type { PluginHost } from '../types';
import { t } from '../i18n';
import { openAnchoredPopover } from '../utils/anchored-popover';
import { applyIcon, button, el } from '../utils/dom';
import { hasTextTarget } from './format';
import {
  BACKGROUND_COLORS,
  BRIGHT_BACKGROUND_COLORS,
  DEFAULT_HIGHLIGHT,
  FONT_COLORS,
  applyColor,
  currentColor,
  normalizeColor,
  parseColor,
  sameColor,
  shadeRows,
  toHex,
  type ColorKind,
  type ColorValue,
} from './color';

export interface ColorPickerOptions {
  plugin: PluginHost;
  editor: Editor;
  anchor: HTMLElement;
  kind: ColorKind;
}

let activeCleanup: (() => void) | null = null;
let activeAnchor: HTMLElement | null = null;

export function closeColorPicker(): void {
  const cleanup = activeCleanup;
  activeCleanup = null;
  cleanup?.();
}

function saveLastColor(plugin: PluginHost, kind: ColorKind, value: ColorValue): void {
  if (kind === 'font') {
    plugin.settings.colors.font = typeof value === 'string' && value !== 'default' ? value : null;
    return;
  }
  plugin.settings.colors.background = typeof value === 'string' && value !== 'default' ? value : null;
}

function rememberRecent(plugin: PluginHost, kind: ColorKind, value: string): void {
  const key = kind === 'font' ? 'recentFont' : 'recentBackground';
  const list = plugin.settings.colors[key];
  plugin.settings.colors[key] = [value, ...list.filter(item => !sameColor(item, value))].slice(0, 10);
}

function section(body: HTMLElement, labelKey: I18nKey, cols: number): HTMLElement {
  el('div', 'crt-color-section-label', body, t(labelKey));
  const grid = el('div', 'crt-color-grid', body);
  grid.style.setProperty('--crt-color-cols', String(cols));
  return grid;
}

export function openColorPicker(options: ColorPickerOptions): void {
  const { plugin, editor, anchor, kind } = options;
  if (activeAnchor === anchor) {
    closeColorPicker();
    return;
  }
  if (!hasTextTarget(editor)) return;
  closeColorPicker();

  const current = currentColor(editor, kind);
  let pendingValue: ColorValue = current === 'default' ? 'default' : current;
  let pendingCustom = false;
  const swatches: Array<{ element: HTMLButtonElement; value: ColorValue }> = [];

  let cleanup = (): void => {};
  let cleaned = false;
  const title = t(kind === 'font' ? 'color.fontTitle' : 'color.backgroundTitle');
  const layer = openAnchoredPopover({
    anchor,
    ariaLabel: title,
    className: 'crt-color-popover',
    onClose: () => {
      if (activeCleanup === cleanup) activeCleanup = null;
      if (activeAnchor === anchor) activeAnchor = null;
    },
  });
  const popover = layer.root;

  const header = el('div', 'crt-popover-header', popover);
  popover.insertBefore(header, layer.body);
  el('span', 'crt-popover-title', header, title);
  const close = button(header, 'crt-popover-close', t('common.close'), () => cleanup());
  applyIcon(close, 'x');

  const body = layer.body;
  body.classList.add('crt-color-body');

  const choose = (value: ColorValue, custom = false): void => {
    const applied = applyColor(editor, kind, value);
    if (applied) {
      saveLastColor(plugin, kind, value);
      if (custom && typeof value === 'string' && value !== 'default') {
        const normalized = normalizeColor(value, kind);
        if (normalized) rememberRecent(plugin, kind, normalized);
      }
      void plugin.saveSettings();
    }
    cleanup();
    editor.focus();
    if (applied) plugin.refreshBars();
  };

  const automatic = button(
    body,
    'crt-color-auto',
    t(kind === 'font' ? 'color.automatic' : 'color.noColor'),
    () => choose(null),
  );
  const autoChip = el('span', 'crt-color-auto-chip', automatic);
  if (kind === 'font') autoChip.textContent = t('color.sampleLetter');
  el('span', 'crt-color-auto-label', automatic, t(kind === 'font' ? 'color.automatic' : 'color.noColor'));

  const addSwatch = (
    parent: HTMLElement,
    cssColor: string,
    value: ColorValue,
    label: string,
  ): void => {
    const swatch = el('button', 'crt-color-swatch', parent);
    swatch.type = 'button';
    swatch.style.setProperty('--crt-color-swatch', cssColor);
    swatch.setAttribute('aria-label', label);
    swatches.push({ element: swatch, value });
    swatch.addEventListener('mousedown', event => event.preventDefault());
    swatch.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      selectSwatch(value);
    });
  };

  if (kind === 'font') {
    const standard = section(body, 'color.standard', FONT_COLORS.length);
    for (const color of FONT_COLORS) addSwatch(standard, color, color, color.toUpperCase());

    const shades = section(body, 'color.shades', FONT_COLORS.length);
    for (const row of shadeRows(FONT_COLORS)) {
      for (const color of row) addSwatch(shades, color, color, color.toUpperCase());
    }
  } else {
    const standard = section(body, 'color.standard', BACKGROUND_COLORS.length + 1);
    addSwatch(standard, DEFAULT_HIGHLIGHT, 'default', t('color.defaultHighlight'));
    for (const color of BACKGROUND_COLORS) addSwatch(standard, color, color, color.toUpperCase());

    const bright = section(body, 'color.bright', BACKGROUND_COLORS.length + 1);
    for (const color of BRIGHT_BACKGROUND_COLORS) addSwatch(bright, color, color, color.toUpperCase());
  }

  const recent = kind === 'font'
    ? plugin.settings.colors.recentFont
    : plugin.settings.colors.recentBackground;
  const recentLimit = kind === 'font' ? FONT_COLORS.length : BACKGROUND_COLORS.length + 1;
  if (recent.length) {
    const grid = section(body, 'color.recent', recentLimit);
    for (const color of recent.slice(0, 10)) {
      addSwatch(grid, color, color, color.toUpperCase());
    }
  }

  el('div', 'crt-color-section-label', body, t('color.custom'));
  const custom = el('div', 'crt-color-custom', body);

  const well = el('input', 'crt-color-native', custom);
  well.type = 'color';
  well.tabIndex = -1;
  well.setAttribute('aria-hidden', 'true');
  well.setAttribute('aria-label', t('color.pick'));

  const more = button(custom, 'crt-color-more', t('color.more'), () => {
    try {
      well.showPicker();
    } catch {
      well.click();
    }
  });
  applyIcon(more, 'pipette');
  el('span', 'crt-color-more-label', more, t('color.more'));

  const code = el('input', 'crt-color-hex', custom);
  code.type = 'text';
  code.maxLength = 9;
  code.spellcheck = false;
  code.setAttribute('aria-label', t('color.hex'));
  code.placeholder = '#C00000';

  const preview = el('span', 'crt-color-preview', custom, t('font.sample'));

  const fallback = kind === 'font' ? '#C00000' : '#FFD00066';
  const last = kind === 'font' ? plugin.settings.colors.font : plugin.settings.colors.background;
  const startValue = pendingValue !== null && pendingValue !== 'default'
    ? pendingValue
    : pendingValue === 'default'
      ? (kind === 'background' ? '#FFD00066' : fallback)
      : (last ?? fallback);
  const start = parseColor(startValue) ?? parseColor(fallback) ?? { r: 0, g: 0, b: 0, a: 1 };
  let alpha = kind === 'background' ? start.a : 1;

  well.value = toHex({ r: start.r, g: start.g, b: start.b, a: 1 }, false);
  code.value = kind === 'font'
    ? well.value
    : toHex({ r: start.r, g: start.g, b: start.b, a: alpha });

  let range: HTMLInputElement | null = null;
  let percent: HTMLSpanElement | null = null;
  if (kind === 'background') {
    const opacity = el('div', 'crt-color-opacity', body);
    el('span', 'crt-color-opacity-label', opacity, t('color.opacity'));
    range = el('input', 'crt-color-range', opacity);
    range.type = 'range';
    range.min = '10';
    range.max = '100';
    range.step = '5';
    range.value = String(Math.round(alpha * 20) * 5);
    range.setAttribute('aria-label', t('color.opacity'));
    percent = el('span', 'crt-color-opacity-value', opacity);
  }

  const footer = el('div', 'crt-color-footer', body);
  const apply = button(footer, 'crt-color-apply', t('color.apply'), () => applyPending());
  apply.textContent = t('color.apply');

  const readValue = (): string | null => {
    const parsed = parseColor(code.value);
    if (!parsed) return null;
    return kind === 'font'
      ? toHex({ ...parsed, a: 1 }, false)
      : toHex({ ...parsed, a: alpha });
  };

  const updatePreview = (value: ColorValue): void => {
    preview.style.removeProperty('color');
    preview.style.removeProperty('background-color');
    if (!value) return;
    if (kind === 'font') {
      if (value !== 'default') preview.style.setProperty('color', value, 'important');
      return;
    }
    preview.style.setProperty(
      'background-color',
      value === 'default' ? DEFAULT_HIGHLIGHT : value,
      'important',
    );
  };

  const markSwatches = (): void => {
    for (const item of swatches) {
      const active = pendingValue !== null && sameColor(item.value, pendingValue);
      item.element.classList.toggle('is-active', active);
      if (active) item.element.setAttribute('aria-pressed', 'true');
      else item.element.removeAttribute('aria-pressed');
    }
  };

  const refresh = (): void => {
    const value = readValue();
    code.classList.toggle('is-invalid', !value);
    code.setAttribute('title', value ? '' : t('color.invalidColor'));
    apply.disabled = pendingValue === null;
    if (percent) percent.textContent = `${Math.round(alpha * 100)}%`;
    updatePreview(value);
  };

  const markCustom = (): void => {
    pendingCustom = true;
    pendingValue = readValue();
    markSwatches();
    refresh();
  };

  function selectSwatch(value: ColorValue): void {
    pendingValue = value;
    pendingCustom = false;
    if (value === 'default') {
      const base = parseColor('#FFD000') ?? { r: 255, g: 208, b: 0, a: 1 };
      alpha = 0.4;
      well.value = toHex({ ...base, a: 1 }, false);
      code.value = toHex({ ...base, a: alpha });
      if (range) range.value = '40';
      if (percent) percent.textContent = '40%';
      code.classList.remove('is-invalid');
      code.removeAttribute('title');
      apply.disabled = false;
      updatePreview('default');
    } else if (typeof value === 'string') {
      const parsed = parseColor(value);
      if (parsed) {
        alpha = kind === 'background' ? parsed.a : 1;
        well.value = toHex({ ...parsed, a: 1 }, false);
        code.value = kind === 'font'
          ? well.value
          : toHex({ ...parsed, a: alpha });
        if (range) range.value = String(Math.round(alpha * 20) * 5);
      }
      refresh();
    } else {
      apply.disabled = true;
      updatePreview(null);
    }
    markSwatches();
  }

  function applyPending(): void {
    if (pendingValue === null) return;
    choose(pendingValue, pendingCustom);
  }

  const syncWell = (): void => {
    const parsed = parseColor(well.value);
    if (!parsed) return;
    code.value = kind === 'font'
      ? toHex({ ...parsed, a: 1 }, false)
      : toHex({ ...parsed, a: alpha });
    markCustom();
  };

  well.addEventListener('input', syncWell);
  well.addEventListener('change', syncWell);

  code.addEventListener('input', () => {
    const parsed = parseColor(code.value);
    if (parsed) {
      well.value = toHex({ ...parsed, a: 1 }, false);
      if (kind === 'background' && parsed.a < 0.999) {
        alpha = parsed.a;
        if (range) range.value = String(Math.round(alpha * 20) * 5);
      }
    }
    markCustom();
  });

  code.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    applyPending();
  });

  if (range) {
    range.addEventListener('input', () => {
      alpha = Number(range.value) / 100;
      const parsed = parseColor(code.value);
      if (parsed) code.value = toHex({ ...parsed, a: alpha });
      markCustom();
    });
  }

  refresh();
  if (pendingValue === 'default') updatePreview('default');
  else if (pendingValue === null) updatePreview(null);
  markSwatches();

  cleanup = (): void => {
    if (cleaned) return;
    cleaned = true;
    layer.close();
  };

  activeCleanup = cleanup;
  activeAnchor = anchor;

  layer.place();
  try {
    popover.focus({ preventScroll: true });
  } catch {
    popover.focus();
  }
}

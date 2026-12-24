import type { Editor } from 'obsidian';
import { getTargetRange } from './format';
import {
  escapeAttr,
  getAttr,
  matchHighlightWrapper,
  matchTagWrapper,
  setAttr,
  setResultSelection,
  styleValue,
  tagText,
  updateStyle,
  wrapLinesWithTag,
  type HighlightWrapperMatch,
  type TagWrapperMatch,
} from './span';

type WrapperMatch = TagWrapperMatch | HighlightWrapperMatch;

export type ColorKind = 'font' | 'background';
/** A CSS color string, the sentinel "default", or null for no color. */
export type ColorValue = string | null;

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

/** Theme-aware default highlight used when a span cannot be replaced with ==. */
export const DEFAULT_HIGHLIGHT = 'var(--text-highlight-bg)';

/** Word-like standard text colors. */
export const FONT_COLORS: readonly string[] = [
  '#000000', '#7F7F7F', '#C00000', '#FF0000', '#FF8C00',
  '#BF9000', '#00B050', '#00B0F0', '#0070C0', '#7030A0',
];

/** Soft highlight colors that stay readable in both themes. */
export const BACKGROUND_COLORS: readonly string[] = [
  '#FFD00066', '#4CAF5066', '#00BCD466', '#FF80AB66',
  '#448AFF59', '#FF525266', '#FF980066', '#B388FF66', '#9E9E9E59',
];

/** More saturated highlight colors. */
export const BRIGHT_BACKGROUND_COLORS: readonly string[] = [
  '#FFD000B3', '#4CAF50B3', '#00BCD4B3', '#FF80ABB3',
  '#448AFFB3', '#FF5252B3', '#FF9800B3', '#B388FFB3',
];

const SHADE_STEPS = [0.6, 0.3, -0.25, -0.5];
const GRAY_STEPS = [0.85, 0.65, 0.45, 0.25];

function clampChannel(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function hex2(value: number): string {
  return clampChannel(value).toString(16).padStart(2, '0');
}

export function parseColor(input: string): Rgba | null {
  const raw = String(input ?? '').trim();
  if (!raw) return null;

  const hex = raw.replace(/^#/, '');
  if (/^([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(hex)) {
    const expanded = hex.length <= 4
      ? hex.split('').map(char => char + char).join('')
      : hex;
    const channel = (index: number): number => parseInt(expanded.slice(index, index + 2), 16);
    return {
      r: channel(0),
      g: channel(2),
      b: channel(4),
      a: expanded.length === 8 ? channel(6) / 255 : 1,
    };
  }

  const rgb = raw.match(
    /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+%?))?\s*\)$/i,
  );
  if (!rgb) return null;
  const r = Number(rgb[1]);
  const g = Number(rgb[2]);
  const b = Number(rgb[3]);
  if (![r, g, b].every(Number.isFinite)) return null;
  let a = 1;
  if (rgb[4] !== undefined) {
    const rawAlpha = rgb[4];
    const parsed = Number(rawAlpha.endsWith('%') ? rawAlpha.slice(0, -1) : rawAlpha);
    if (!Number.isFinite(parsed)) return null;
    a = rawAlpha.endsWith('%') ? parsed / 100 : parsed;
  }
  return { r, g, b, a: Math.max(0, Math.min(1, a)) };
}

export function toHex(color: Rgba, includeAlpha = color.a < 0.999): string {
  const base = `#${hex2(color.r)}${hex2(color.g)}${hex2(color.b)}`.toUpperCase();
  return includeAlpha ? `${base}${hex2(color.a * 255)}`.toUpperCase() : base;
}

export function normalizeColor(input: string, kind: ColorKind): string | null {
  const parsed = parseColor(input);
  if (!parsed) return null;
  if (kind === 'font') return toHex({ ...parsed, a: 1 }, false);
  return toHex(parsed);
}

export function sameColor(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return a === b;
  const left = parseColor(a);
  const right = parseColor(b);
  if (!left || !right) return a.toLowerCase() === b.toLowerCase();
  return Math.abs(left.r - right.r) < 0.5
    && Math.abs(left.g - right.g) < 0.5
    && Math.abs(left.b - right.b) < 0.5
    && Math.abs(left.a - right.a) < 0.01;
}

export function shadeColor(input: string, amount: number): string {
  const color = parseColor(input);
  if (!color) return input;
  const target = amount >= 0 ? 255 : 0;
  const k = Math.abs(amount);
  return toHex({
    r: color.r + (target - color.r) * k,
    g: color.g + (target - color.g) * k,
    b: color.b + (target - color.b) * k,
    a: color.a,
  });
}

/** Four rows of Word-like tints and shades for the base colors. */
export function shadeRows(colors: readonly string[]): string[][] {
  return SHADE_STEPS.map((step, row) => colors.map(color => {
    const parsed = parseColor(color);
    const isBlack = !!parsed && parsed.r === 0 && parsed.g === 0 && parsed.b === 0;
    return shadeColor(color, isBlack ? GRAY_STEPS[row] : step);
  }));
}

function findWrapper(full: string, from: number, to: number, kind: ColorKind): WrapperMatch | null {
  const span = matchTagWrapper(full, from, to, 'span');
  if (span) return span;

  if (kind === 'font') {
    const font = matchTagWrapper(full, from, to, 'font');
    if (font) return font;
    return matchHighlightWrapper(full, from, to);
  }

  const mark = matchTagWrapper(full, from, to, 'mark');
  if (mark) return mark;
  return matchHighlightWrapper(full, from, to);
}

interface WrapperUpdate {
  text: string;
  contentStart: number;
  contentLength: number;
}

function updateWrapper(
  wrapper: WrapperMatch,
  kind: ColorKind,
  value: ColorValue,
): WrapperUpdate | null {
  const content = wrapper.content;
  const unwrap = (): WrapperUpdate => ({
    text: content,
    contentStart: 0,
    contentLength: content.length,
  });

  if (wrapper.type === 'highlight') {
    if (kind === 'font') {
      if (value === null || value === 'default') return null;
      const style = updateStyle(
        updateStyle('', 'color', value),
        'background-color',
        DEFAULT_HIGHLIGHT,
      );
      const attrs = ` style="${escapeAttr(style)}"`;
      return {
        text: tagText('span', attrs, content),
        contentStart: `<span${attrs}>`.length,
        contentLength: content.length,
      };
    }
    if (value === 'default') return null;
    if (value === null) return unwrap();
    const style = updateStyle('', 'background-color', value);
    const attrs = ` style="${escapeAttr(style)}"`;
    return {
      text: tagText('span', attrs, content),
      contentStart: `<span${attrs}>`.length,
      contentLength: content.length,
    };
  }

  if (wrapper.type === 'font') {
    if (kind !== 'font') return null;
    const style = getAttr(wrapper.attrs, 'style') ?? '';
    const hasColorAttr = getAttr(wrapper.attrs, 'color') !== null;
    const hasColorStyle = styleValue(style, 'color') !== undefined;
    if (!hasColorAttr && hasColorStyle) {
      const nextStyle = updateStyle(style, 'color', value === 'default' ? null : value);
      const attrs = setAttr(wrapper.attrs, 'style', nextStyle || null);
      if (!attrs.trim()) return unwrap();
      const text = tagText('font', attrs, content);
      return { text, contentStart: text.indexOf('>') + 1, contentLength: content.length };
    }
    const attrs = setAttr(wrapper.attrs, 'color', value === 'default' ? null : value);
    if (!attrs.trim()) return unwrap();
    const text = tagText('font', attrs, content);
    return { text, contentStart: text.indexOf('>') + 1, contentLength: content.length };
  }

  if (wrapper.type === 'mark') {
    if (kind !== 'background') return null;
    const style = getAttr(wrapper.attrs, 'style') ?? '';
    if (value === null) {
      const nextStyle = updateStyle(updateStyle(style, 'background', null), 'background-color', null);
      const attrs = setAttr(wrapper.attrs, 'style', nextStyle || null);
      if (!attrs.trim()) return unwrap();
      // A bare <mark> always adds the default yellow background, so keep other
      // attributes/styles on a neutral span instead.
      const text = tagText('span', attrs, content);
      return { text, contentStart: text.indexOf('>') + 1, contentLength: content.length };
    }
    let nextStyle = style;
    if (value === 'default') {
      nextStyle = updateStyle(updateStyle(nextStyle, 'background', null), 'background-color', null);
    } else {
      nextStyle = updateStyle(updateStyle(nextStyle, 'background', null), 'background-color', value);
    }
    const attrs = setAttr(wrapper.attrs, 'style', nextStyle || null);
    const text = tagText('mark', attrs, content);
    return { text, contentStart: text.indexOf('>') + 1, contentLength: content.length };
  }

  const style = getAttr(wrapper.attrs, 'style') ?? '';
  let nextStyle = style;
  if (kind === 'font') {
    nextStyle = updateStyle(nextStyle, 'color', value === 'default' ? null : value);
  } else if (value === null) {
    nextStyle = updateStyle(updateStyle(nextStyle, 'background', null), 'background-color', null);
  } else if (value === 'default') {
    nextStyle = updateStyle(
      updateStyle(nextStyle, 'background', null),
      'background-color',
      DEFAULT_HIGHLIGHT,
    );
  } else {
    nextStyle = updateStyle(updateStyle(nextStyle, 'background', null), 'background-color', value);
  }

  const attrs = setAttr(wrapper.attrs, 'style', nextStyle || null);
  if (!attrs.trim()) return unwrap();
  const text = tagText('span', attrs, content);
  return { text, contentStart: text.indexOf('>') + 1, contentLength: content.length };
}

function wrapTag(kind: ColorKind, value: Exclude<ColorValue, null>): { open: string; close: string } {
  if (kind === 'background' && value === 'default') {
    return { open: '==', close: '==' };
  }
  const property = kind === 'font' ? 'color' : 'background-color';
  const open = `<span style="${property}: ${escapeAttr(value)}">`;
  return { open, close: '</span>' };
}

function wrapLines(
  full: string,
  from: number,
  to: number,
  kind: ColorKind,
  value: Exclude<ColorValue, null>,
) {
  const { open, close } = wrapTag(kind, value);
  return wrapLinesWithTag(full, from, to, open, close);
}

function wrapperColor(wrapper: WrapperMatch, kind: ColorKind): ColorValue {
  if (wrapper.type === 'highlight') return kind === 'background' ? 'default' : null;
  if (wrapper.type === 'font') {
    if (kind !== 'font') return null;
    const attr = getAttr(wrapper.attrs, 'color');
    if (attr !== null) return normalizeColor(attr, 'font');
    const style = getAttr(wrapper.attrs, 'style') ?? '';
    const value = styleValue(style, 'color');
    return value ? normalizeColor(value, 'font') : null;
  }
  const style = getAttr(wrapper.attrs, 'style') ?? '';
  if (wrapper.type === 'mark') {
    if (kind !== 'background') return null;
    const value = styleValue(style, 'background-color') ?? styleValue(style, 'background');
    if (!value) return 'default';
    if (value === DEFAULT_HIGHLIGHT) return 'default';
    return normalizeColor(value, 'background');
  }
  if (kind === 'font') {
    const value = styleValue(style, 'color');
    return value ? normalizeColor(value, 'font') : null;
  }
  const value = styleValue(style, 'background-color') ?? styleValue(style, 'background');
  if (!value) return null;
  if (value === DEFAULT_HIGHLIGHT) return 'default';
  return normalizeColor(value, 'background');
}

/** Current color of the target selection/word, if it can be recognized. */
export function currentColor(editor: Editor, kind: ColorKind): ColorValue {
  const target = getTargetRange(editor);
  if (!target) return null;
  const full = editor.getValue();
  const from = editor.posToOffset(target.from);
  const to = editor.posToOffset(target.to);
  const wrapper = findWrapper(full, from, to, kind);
  return wrapper ? wrapperColor(wrapper, kind) : null;
}

/**
 * Apply a font or background color to the selection or the word under the cursor.
 * An existing exact wrapper is updated in place. Multi-line selections are wrapped
 * line by line while keeping Markdown block prefixes intact.
 */
export function applyColor(editor: Editor, kind: ColorKind, value: ColorValue): boolean {
  const normalized = value === null || value === 'default'
    ? value
    : normalizeColor(value, kind);
  if (normalized === null && value !== null) return false;
  if (kind === 'font' && normalized === 'default') return false;

  const target = getTargetRange(editor);
  if (!target) return false;
  const full = editor.getValue();
  const from = editor.posToOffset(target.from);
  const to = editor.posToOffset(target.to);
  if (from === to) return false;

  const hadSelection = editor.somethingSelected();
  const cursor = editor.getCursor();
  const cursorOffset = editor.posToOffset(cursor);
  const wrapper = findWrapper(full, from, to, kind);

  if (wrapper) {
    const update = updateWrapper(wrapper, kind, normalized);
    if (!update) return false;
    if (update.text === full.slice(wrapper.start, wrapper.end)) return false;
    editor.replaceRange(
      update.text,
      editor.offsetToPos(wrapper.start),
      editor.offsetToPos(wrapper.end),
    );
    setResultSelection(
      editor,
      wrapper.start,
      update.contentStart,
      update.contentLength,
      hadSelection,
      cursorOffset - wrapper.contentStart,
    );
    return true;
  }

  if (normalized === null) return false;
  const wrapped = wrapLines(full, from, to, kind, normalized);
  if (!wrapped) return false;
  editor.replaceRange(
    wrapped.text,
    editor.offsetToPos(from),
    editor.offsetToPos(to),
  );
  setResultSelection(
    editor,
    from,
    wrapped.contentStart,
    wrapped.contentLength,
    hadSelection,
    cursorOffset - from,
  );
  return true;
}

import { Menu } from 'obsidian';
import type { Editor } from 'obsidian';
import { t, type I18nKey } from '../i18n';
import { normalizeFontStack } from '../utils/font-stack';
import { showMenuAt } from '../utils/menu';
import { codeLineFlags } from '../utils/markdown';
import { getTargetRange, hasTextTarget } from './format';

export interface TagWrapperMatch {
  type: 'span' | 'font' | 'mark';
  start: number;
  end: number;
  contentStart: number;
  contentEnd: number;
  content: string;
  attrs: string;
}

export interface HighlightWrapperMatch {
  type: 'highlight';
  start: number;
  end: number;
  contentStart: number;
  contentEnd: number;
  content: string;
  attrs: string;
}

export function matchTagWrapper(
  full: string,
  from: number,
  to: number,
  tag: 'span' | 'font' | 'mark',
): TagWrapperMatch | null {
  const before = full.slice(0, from);
  const after = full.slice(to);
  const openRe = new RegExp(`<${tag}\\b([^>]*)>$`, 'i');
  const open = before.match(openRe);
  const closeRe = new RegExp(`^<\\/${tag}>`, 'i');
  if (open && closeRe.test(after)) {
    return {
      type: tag,
      start: from - open[0].length,
      end: to + `</${tag}>`.length,
      contentStart: from,
      contentEnd: to,
      content: full.slice(from, to),
      attrs: open[1] ?? '',
    };
  }

  const target = full.slice(from, to);
  const wholeOpen = target.match(new RegExp(`^<${tag}\\b([^>]*)>`, 'i'));
  if (!wholeOpen) return null;
  const closeTag = `</${tag}>`;
  const closeIndex = target.toLowerCase().indexOf(closeTag);
  if (closeIndex < 0 || closeIndex + closeTag.length !== target.length) return null;
  const contentStart = from + wholeOpen[0].length;
  return {
    type: tag,
    start: from,
    end: to,
    contentStart,
    contentEnd: from + closeIndex,
    content: full.slice(contentStart, from + closeIndex),
    attrs: wholeOpen[1] ?? '',
  };
}

export function matchHighlightWrapper(
  full: string,
  from: number,
  to: number,
): HighlightWrapperMatch | null {
  const target = full.slice(from, to);
  const before = full.slice(0, from);
  const after = full.slice(to);
  if (before.endsWith('==') && after.startsWith('==')) {
    return {
      type: 'highlight',
      start: from - 2,
      end: to + 2,
      contentStart: from,
      contentEnd: to,
      content: target,
      attrs: '',
    };
  }
  if (target.startsWith('==') && target.endsWith('==') && target.length >= 4) {
    return {
      type: 'highlight',
      start: from,
      end: to,
      contentStart: from + 2,
      contentEnd: to - 2,
      content: target.slice(2, -2),
      attrs: '',
    };
  }
  return null;
}

export function splitStyle(style: string): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  for (const char of style) {
    if (char === '(') depth += 1;
    if (char === ')') depth = Math.max(0, depth - 1);
    if (char === ';' && depth === 0) {
      parts.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  parts.push(current);
  return parts.filter(part => part.trim());
}

export function styleValue(style: string, name: string): string | undefined {
  for (const part of splitStyle(style)) {
    const index = part.indexOf(':');
    if (index < 0) continue;
    if (part.slice(0, index).trim().toLowerCase() === name) {
      return part.slice(index + 1).trim();
    }
  }
  return undefined;
}

export function updateStyle(style: string, name: string, value: string | null): string {
  const target = name.toLowerCase();
  const declarations: Array<{ name: string; value: string }> = [];
  for (const part of splitStyle(style)) {
    const index = part.indexOf(':');
    if (index < 0) continue;
    const key = part.slice(0, index).trim().toLowerCase();
    const rawValue = part.slice(index + 1).trim();
    if (!key || !rawValue) continue;
    if (key === target) {
      if (value !== null && !declarations.some(item => item.name === key)) {
        declarations.push({ name: key, value });
      }
      continue;
    }
    declarations.push({ name: key, value: rawValue });
  }
  if (value !== null && !declarations.some(item => item.name === target)) {
    declarations.push({ name: target, value });
  }
  const priority = (name: string): number => {
    if (name === 'color') return 0;
    if (name === 'background-color' || name === 'background') return 1;
    return 2;
  };
  declarations.sort((a, b) => priority(a.name) - priority(b.name));
  return declarations.map(item => `${item.name}: ${item.value}`).join('; ');
}

export function getAttr(attrs: string, name: string): string | null {
  const match = attrs.match(
    new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>]+))`, 'i'),
  );
  if (!match) return null;
  return match[1] ?? match[2] ?? match[3] ?? '';
}

export function escapeAttr(value: string): string {
  return value.replace(/"/g, '&quot;');
}

export function setAttr(attrs: string, name: string, value: string | null): string {
  const source = attrs.trim();
  const re = new RegExp(
    `(^|\\s)${name}\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s"'=<>]+)`,
    'i',
  );
  const match = source.match(re);
  if (value === null) {
    return match
      ? source.replace(re, (_match, prefix: string) => (prefix ? ' ' : '')).trim()
      : source;
  }
  const replacement = `${name}="${escapeAttr(value)}"`;
  if (match) {
    return source.replace(re, (_match, prefix: string) => `${prefix || ' '}${replacement}`).trim();
  }
  return source ? `${source} ${replacement}` : replacement;
}

export function tagText(type: 'span' | 'font' | 'mark', attrs: string, content: string): string {
  const suffix = attrs.trim() ? ` ${attrs.trim()}` : '';
  return `<${type}${suffix}>${content}</${type}>`;
}

const BLOCK_PREFIX = /^(\s{0,3}(?:#{1,6}\s+|>\s?|(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?))/;
const HR_LINE = /^\s*(?:---+|\*\*\*+|___+)\s*$/;

function blockPrefixLength(line: string): number {
  let length = 0;
  for (let guard = 0; guard < 8; guard += 1) {
    const match = line.slice(length).match(BLOCK_PREFIX);
    if (!match) break;
    length += match[1].length;
  }
  return length;
}

interface LineInfo {
  start: number;
  end: number;
}

function lineInfo(full: string): LineInfo[] {
  const lines = full.split('\n');
  const result: LineInfo[] = [];
  let offset = 0;
  for (const line of lines) {
    result.push({ start: offset, end: offset + line.length });
    offset += line.length + 1;
  }
  return result;
}

export interface WrappedSelection {
  text: string;
  contentStart: number;
  contentLength: number;
}

/** Wrap selected lines with an inline tag while preserving block prefixes. */
export function wrapLinesWithTag(
  full: string,
  from: number,
  to: number,
  open: string,
  close: string,
): WrappedSelection | null {
  const lines = full.split('\n');
  const info = lineInfo(full);
  const inCode = codeLineFlags(lines);

  let cursor = from;
  let output = '';
  let firstContentStart = -1;
  let lastContentEnd = -1;

  for (let index = 0; index < info.length; index += 1) {
    const line = lines[index];
    const segmentStart = Math.max(from, info[index].start);
    const segmentEnd = Math.min(to, info[index].end);
    if (segmentStart >= segmentEnd) continue;
    if (inCode[index] || HR_LINE.test(line)) continue;

    // Wrapping table pipes would break the table. Text inside a single cell is fine.
    if (line.includes('|') && full.slice(segmentStart, segmentEnd).includes('|')) {
      continue;
    }

    let start = segmentStart;
    const prefixLength = blockPrefixLength(line);
    if (start < info[index].start + prefixLength) start = info[index].start + prefixLength;
    if (start >= segmentEnd) continue;

    const content = full.slice(start, segmentEnd);
    if (!content.trim()) continue;

    output += full.slice(cursor, start);
    if (firstContentStart < 0) firstContentStart = from + output.length + open.length;
    output += open + content + close;
    lastContentEnd = from + output.length - close.length;
    cursor = segmentEnd;
  }

  if (firstContentStart < 0 || lastContentEnd < 0) return null;
  output += full.slice(cursor, to);
  return {
    text: output,
    contentStart: firstContentStart - from,
    contentLength: lastContentEnd - firstContentStart,
  };
}

export function setResultSelection(
  editor: Editor,
  replacementStart: number,
  contentStart: number,
  contentLength: number,
  hadSelection: boolean,
  relativeCursor: number,
): void {
  const start = replacementStart + contentStart;
  if (hadSelection) {
    editor.setSelection(
      editor.offsetToPos(start),
      editor.offsetToPos(start + contentLength),
    );
  } else {
    const offset = Math.max(0, Math.min(relativeCursor, contentLength));
    editor.setCursor(editor.offsetToPos(start + offset));
  }
  editor.focus();
}

export type SpanStyleProperty = 'font-size' | 'font-family';

export interface FontStyleOption {
  labelKey?: I18nKey;
  label?: string;
  value: string | null;
}

export const FONT_SIZE_OPTIONS: readonly FontStyleOption[] = [
  { labelKey: 'font.default', value: null },
  { label: '0.75 em', value: '0.75em' },
  { label: '0.9 em', value: '0.9em' },
  { label: '1.25 em', value: '1.25em' },
  { label: '1.5 em', value: '1.5em' },
  { label: '2 em', value: '2em' },
  { label: '3 em', value: '3em' },
];

function styleTag(property: SpanStyleProperty, value: string): { open: string; close: string } {
  const style = updateStyle('', property, value);
  return { open: `<span style="${escapeAttr(style)}">`, close: '</span>' };
}

export function currentSpanStyle(editor: Editor, property: SpanStyleProperty): string | null {
  const target = getTargetRange(editor);
  if (!target) return null;
  const full = editor.getValue();
  const from = editor.posToOffset(target.from);
  const to = editor.posToOffset(target.to);
  const wrapper = matchTagWrapper(full, from, to, 'span')
    ?? matchTagWrapper(full, from, to, 'font')
    ?? matchTagWrapper(full, from, to, 'mark');
  if (!wrapper) return null;
  const style = getAttr(wrapper.attrs, 'style') ?? '';
  const value = styleValue(style, property);
  if (value !== undefined) return value;
  if (property === 'font-family' && wrapper.type === 'font') {
    return getAttr(wrapper.attrs, 'face');
  }
  return null;
}

function updateWrapperStyle(
  editor: Editor,
  full: string,
  wrapper: TagWrapperMatch,
  property: SpanStyleProperty,
  value: string | null,
  hadSelection: boolean,
  cursorOffset: number,
): boolean {
  const style = getAttr(wrapper.attrs, 'style') ?? '';
  const current = styleValue(style, property);
  const face = wrapper.type === 'font' && property === 'font-family'
    ? getAttr(wrapper.attrs, 'face')
    : null;
  const effective = current ?? face ?? undefined;
  const same = value === null
    ? effective === undefined
    : effective !== undefined && (
      property === 'font-family'
        ? normalizeFontStack(effective) === normalizeFontStack(value)
        : effective === value
    );
  if (same) return false;

  let attrs = wrapper.attrs;
  // Legacy <font face> would come back after the style is removed.
  if (wrapper.type === 'font' && property === 'font-family') {
    attrs = setAttr(attrs, 'face', null);
  }
  const nextStyle = updateStyle(style, property, value);
  attrs = setAttr(attrs, 'style', nextStyle || null);
  // A bare <mark> still has the default yellow background, so keep the tag.
  const keepTag = wrapper.type === 'mark' && attrs.trim().length === 0;
  const wrapped = attrs.trim().length > 0 || keepTag;
  const text = wrapped ? tagText(wrapper.type, attrs, wrapper.content) : wrapper.content;
  if (text === full.slice(wrapper.start, wrapper.end)) return false;

  editor.replaceRange(
    text,
    editor.offsetToPos(wrapper.start),
    editor.offsetToPos(wrapper.end),
  );
  setResultSelection(
    editor,
    wrapper.start,
    wrapped ? text.indexOf('>') + 1 : 0,
    wrapper.content.length,
    hadSelection,
    cursorOffset - wrapper.contentStart,
  );
  return true;
}

function updateHighlightStyle(
  editor: Editor,
  full: string,
  wrapper: HighlightWrapperMatch,
  property: SpanStyleProperty,
  value: string | null,
  hadSelection: boolean,
  cursorOffset: number,
): boolean {
  if (value === null) return false;

  const { open, close } = styleTag(property, value);
  const text = `==${open}${wrapper.content}${close}==`;
  if (text === full.slice(wrapper.start, wrapper.end)) return false;

  editor.replaceRange(
    text,
    editor.offsetToPos(wrapper.start),
    editor.offsetToPos(wrapper.end),
  );
  setResultSelection(
    editor,
    wrapper.start,
    2 + open.length,
    wrapper.content.length,
    hadSelection,
    cursorOffset - wrapper.contentStart,
  );
  return true;
}

/**
 * Apply an inline font property to the selection or the word under the cursor.
 * Existing spans are updated in place; otherwise the selection is wrapped line by line.
 */
export function applySpanStyle(
  editor: Editor,
  property: SpanStyleProperty,
  value: string | null,
): boolean {
  const normalized = value === null ? null : value.trim() || null;
  if (value !== null && normalized === null) return false;

  const target = getTargetRange(editor);
  if (!target) return false;
  const full = editor.getValue();
  const from = editor.posToOffset(target.from);
  const to = editor.posToOffset(target.to);
  if (from === to) return false;

  const hadSelection = editor.somethingSelected();
  const cursor = editor.getCursor();
  const cursorOffset = editor.posToOffset(cursor);

  const spanWrapper = matchTagWrapper(full, from, to, 'span');
  if (spanWrapper) {
    return updateWrapperStyle(editor, full, spanWrapper, property, normalized, hadSelection, cursorOffset);
  }
  const fontWrapper = matchTagWrapper(full, from, to, 'font');
  if (fontWrapper) {
    return updateWrapperStyle(editor, full, fontWrapper, property, normalized, hadSelection, cursorOffset);
  }
  const markWrapper = matchTagWrapper(full, from, to, 'mark');
  if (markWrapper) {
    return updateWrapperStyle(editor, full, markWrapper, property, normalized, hadSelection, cursorOffset);
  }
  const highlight = matchHighlightWrapper(full, from, to);
  if (highlight) {
    return updateHighlightStyle(editor, full, highlight, property, normalized, hadSelection, cursorOffset);
  }
  if (normalized === null) return false;

  const { open, close } = styleTag(property, normalized);
  const wrapped = wrapLinesWithTag(full, from, to, open, close);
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

function showStyleMenu(
  editor: Editor,
  anchor: HTMLElement,
  property: SpanStyleProperty,
  options: readonly FontStyleOption[],
): void {
  if (!hasTextTarget(editor)) return;
  const current = currentSpanStyle(editor, property);
  const menu = new Menu();
  for (const option of options) {
    const label = option.labelKey ? t(option.labelKey) : option.label ?? '';
    menu.addItem(item => {
      item.setTitle(label);
      if ((current ?? null) === option.value) item.setChecked(true);
      item.onClick(() => {
        if (applySpanStyle(editor, property, option.value)) editor.focus();
      });
    });
  }
  showMenuAt(menu, anchor);
}

export function showFontSizeMenu(editor: Editor, anchor: HTMLElement): void {
  showStyleMenu(editor, anchor, 'font-size', FONT_SIZE_OPTIONS);
}

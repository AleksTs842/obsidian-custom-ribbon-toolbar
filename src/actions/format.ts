import type { Editor, EditorPosition } from 'obsidian';

export interface TargetRange {
  from: EditorPosition;
  to: EditorPosition;
  text: string;
}

export interface MarkCandidate {
  open: string;
  close: string;
  removeOpen: number;
  removeClose: number;
  requireWordBoundary?: boolean;
  forbidAdjacent?: string;
}

export interface InlineMarkSpec {
  id: string;
  candidates: MarkCandidate[];
  insertOpen: string;
  insertClose: string;
}

interface WrapperMatch {
  start: number;
  end: number;
  removeOpen: number;
  removeClose: number;
  openLen: number;
  closeLen: number;
  inside: boolean;
}

const WORD_CHAR = /[\p{L}\p{N}_'’-]/u;

function isWordChar(char: string | undefined): boolean {
  return !!char && WORD_CHAR.test(char);
}

export function getTargetRange(editor: Editor): TargetRange | null {
  if (editor.somethingSelected()) {
    const from = editor.getCursor('from');
    const to = editor.getCursor('to');
    return { from, to, text: editor.getRange(from, to) };
  }

  const cursor = editor.getCursor();
  const line = editor.getLine(cursor.line);
  let start = Math.min(cursor.ch, line.length);
  let end = Math.min(cursor.ch, line.length);

  while (start > 0 && isWordChar(line[start - 1])) start -= 1;
  while (end < line.length && isWordChar(line[end])) end += 1;

  if (start === end) return null;

  const from: EditorPosition = { line: cursor.line, ch: start };
  const to: EditorPosition = { line: cursor.line, ch: end };
  return { from, to, text: line.slice(start, end) };
}

/** Whether the editor has selected text or a word under the cursor. */
export function hasTextTarget(editor: Editor | null): boolean {
  if (!editor) return false;
  try {
    const target = getTargetRange(editor);
    return !!target && target.text.trim().length > 0;
  } catch {
    return false;
  }
}

function boundaryOk(full: string, start: number, end: number, candidate: MarkCandidate): boolean {
  if (candidate.requireWordBoundary) {
    if (start > 0 && isWordChar(full[start - 1])) return false;
    if (end < full.length && isWordChar(full[end])) return false;
  }
  if (candidate.forbidAdjacent) {
    if (start > 0 && full[start - 1] === candidate.forbidAdjacent) return false;
    if (end < full.length && full[end] === candidate.forbidAdjacent) return false;
  }
  return true;
}

function findWrapper(full: string, from: number, to: number, candidate: MarkCandidate): WrapperMatch | null {
  const before = full.slice(0, from);
  const after = full.slice(to);

  if (before.endsWith(candidate.open) && after.startsWith(candidate.close)) {
    const start = from - candidate.open.length;
    const end = to + candidate.close.length;
    if (boundaryOk(full, start, end, candidate)) {
      return {
        start,
        end,
        removeOpen: candidate.removeOpen,
        removeClose: candidate.removeClose,
        openLen: candidate.open.length,
        closeLen: candidate.close.length,
        inside: false,
      };
    }
  }

  const target = full.slice(from, to);
  if (
    target.startsWith(candidate.open)
    && target.endsWith(candidate.close)
    && target.length >= candidate.open.length + candidate.close.length
  ) {
    let adjacentOk = true;
    if (candidate.forbidAdjacent) {
      if (target[candidate.open.length] === candidate.forbidAdjacent) adjacentOk = false;
      const closeIndex = target.length - candidate.close.length - 1;
      if (closeIndex >= 0 && target[closeIndex] === candidate.forbidAdjacent) adjacentOk = false;
    }
    if (adjacentOk && boundaryOk(full, from, to, candidate)) {
      return {
        start: from,
        end: to,
        removeOpen: candidate.removeOpen,
        removeClose: candidate.removeClose,
        openLen: candidate.open.length,
        closeLen: candidate.close.length,
        inside: true,
      };
    }
  }

  return null;
}

function maxBacktickRun(text: string): number {
  let max = 0;
  for (const match of text.matchAll(/`+/g)) max = Math.max(max, match[0].length);
  return max;
}

export function inlineCodeSpec(targetText: string): InlineMarkSpec {
  const run = maxBacktickRun(targetText) + 1;
  const marker = '`'.repeat(Math.max(1, run));
  return {
    id: 'inline-code',
    candidates: [
      { open: '``', close: '``', removeOpen: 2, removeClose: 2, forbidAdjacent: '`' },
      { open: '`', close: '`', removeOpen: 1, removeClose: 1, forbidAdjacent: '`' },
    ],
    insertOpen: marker,
    insertClose: marker,
  };
}

export function toggleInlineMark(editor: Editor, spec: InlineMarkSpec): boolean {
  const target = getTargetRange(editor);
  if (!target) return false;

  const full = editor.getValue();
  const from = editor.posToOffset(target.from);
  const to = editor.posToOffset(target.to);
  const hadSelection = editor.somethingSelected();
  const cursor = editor.getCursor();
  const cursorOffset = editor.posToOffset(cursor);

  for (const candidate of spec.candidates) {
    const match = findWrapper(full, from, to, candidate);
    if (!match) continue;

    const rangeText = full.slice(match.start, match.end);
    const newText = rangeText.slice(match.removeOpen, rangeText.length - match.removeClose);
    const newTargetStart = match.start + (match.openLen - match.removeOpen);
    const keptTargetLength = match.inside
      ? Math.max(0, target.text.length - candidate.open.length - candidate.close.length)
      : target.text.length;
    const newTargetEnd = Math.min(newText.length + match.start, newTargetStart + keptTargetLength);

    editor.replaceRange(
      newText,
      editor.offsetToPos(match.start),
      editor.offsetToPos(match.end),
    );

    if (hadSelection) {
      editor.setSelection(editor.offsetToPos(newTargetStart), editor.offsetToPos(newTargetEnd));
    } else {
      const relative = Math.max(0, Math.min(cursorOffset - from, keptTargetLength));
      editor.setCursor(editor.offsetToPos(newTargetStart + relative));
    }
    editor.focus();
    return true;
  }

  const insert = spec.insertOpen + target.text + spec.insertClose;
  editor.replaceRange(insert, target.from, target.to);
  const newTargetStart = from + spec.insertOpen.length;
  const newTargetEnd = newTargetStart + target.text.length;

  if (hadSelection) {
    editor.setSelection(editor.offsetToPos(newTargetStart), editor.offsetToPos(newTargetEnd));
  } else {
    const relative = Math.max(0, Math.min(cursorOffset - from, target.text.length));
    editor.setCursor(editor.offsetToPos(newTargetStart + relative));
  }
  editor.focus();
  return true;
}

const BLOCK_PREFIX = /^(\s{0,3}(?:#{1,6}\s+|>\s?|(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?))/;
const TABLE_LINE = /\|/;
const HR_LINE = /^\s*(?:---+|\*\*\*+|___+)\s*$/;

const ALIGN_VALUE = '(?:"(?:left|center|right|justify)"|\'(?:left|center|right|justify)\'|(?:left|center|right|justify)(?=\\s|>))';
const ALIGN_OPEN = `<p\\b(?=[^>]*\\s+align\\s*=\\s*${ALIGN_VALUE})[^>]*>`;
const ALIGN_WRAPPER = new RegExp(`(${ALIGN_OPEN})([\\s\\S]*?)(<\\/p\\s*>)`, 'gi');

export interface TextRange {
  from: number;
  to: number;
}

export function findAlignmentWrapper(text: string, from: number, to: number): TextRange | null {
  ALIGN_WRAPPER.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = ALIGN_WRAPPER.exec(text))) {
    const innerStart = match.index + match[1].length;
    const innerEnd = innerStart + match[2].length;
    if (innerStart === from && innerEnd === to) {
      return { from: match.index, to: match.index + match[0].length };
    }
    if (match.index > to) break;
  }
  return null;
}

function stripAlignmentWrappers(text: string): string {
  ALIGN_WRAPPER.lastIndex = 0;
  return text.replace(ALIGN_WRAPPER, (_match, _open: string, inner: string) => inner);
}

function protectFencedCode(text: string, store: string[]): string {
  const lines = text.split('\n');
  const result: string[] = [];
  let index = 0;

  while (index < lines.length) {
    const open = lines[index].match(/^\s{0,3}(`{3,}|~{3,})/);
    if (!open) {
      result.push(lines[index]);
      index += 1;
      continue;
    }

    const marker = open[1][0];
    const markerLength = open[1].length;
    let end = index + 1;
    while (end < lines.length) {
      const close = lines[end].match(/^\s{0,3}(`{3,}|~{3,})\s*$/);
      if (close && close[1][0] === marker && close[1].length >= markerLength) break;
      end += 1;
    }

    const last = end < lines.length ? end : lines.length - 1;
    const token = `\uE000${store.length}\uE001`;
    store.push(lines.slice(index, last + 1).join('\n'));
    result.push(token);
    index = last + 1;
  }

  return result.join('\n');
}

function protect(
  text: string,
  regex: RegExp,
  store: string[],
  unwrap?: (match: string) => string,
): string {
  return text.replace(regex, match => {
    const token = `\uE000${store.length}\uE001`;
    store.push(unwrap ? unwrap(match) : match);
    return token;
  });
}

function restore(text: string, store: string[]): string {
  if (!store.length) return text;
  return text.replace(/\uE000(\d+)\uE001/g, (_match, index: string) => store[Number(index)] ?? '');
}

function stripMarkdownInline(text: string): string {
  let value = text;
  for (let pass = 0; pass < 4; pass += 1) {
    const before = value;
    value = value
      .replace(/\*\*\*(?=\S)([\s\S]*?\S)\*\*\*/g, '$1')
      .replace(/(^|[^\p{L}\p{N}_])___(?=\S)([\s\S]*?\S)___([^\p{L}\p{N}_]|$)/gu, '$1$2$3')
      .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '$1')
      .replace(/(^|[^\p{L}\p{N}_])__(?=\S)([\s\S]*?\S)__([^\p{L}\p{N}_]|$)/gu, '$1$2$3')
      .replace(/\*(?=\S)([\s\S]*?\S)\*/g, '$1')
      .replace(/(^|[^\p{L}\p{N}_])_(?=\S)([\s\S]*?\S)_([^\p{L}\p{N}_]|$)/gu, '$1$2$3')
      .replace(/~~(?=\S)([\s\S]*?\S)~~/g, '$1')
      .replace(/==(?:🔴|🟥|🟠|🟧|🟡|🟨|🟢|🟩|🔵|🟦|🟣|🟪)?(?=\S)([\s\S]*?\S)==/g, '$1')
      .replace(/`{1,3}([^`\n]+?)`{1,3}/g, '$1');
    if (value === before) break;
  }
  return value;
}

function stripInlineHtml(text: string): string {
  return text
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/?(?:u|span|mark|sup|sub|b|i|strong|em|s|del|code|font|small|big)\b[^>]*>/gi, '');
}

export function clearInlineFormatting(text: string): string {
  if (!text) return text;

  const protectedStore: string[] = [];
  let value = protectFencedCode(text, protectedStore);

  value = protect(value, /!\[\[[^\]]+\]\]/g, protectedStore);
  value = protect(value, /!\[[^\]]*\]\([^)]*\)/g, protectedStore);
  value = protect(value, /\[\[[^\]]+\]\]/g, protectedStore);
  value = protect(value, /\[[^\]]*\]\([^)]*\)/g, protectedStore);
  value = protect(value, /\$\$[\s\S]*?\$\$/g, protectedStore);
  value = protect(value, /\$[^$\n]+\$/g, protectedStore);
  value = protect(value, /%%[\s\S]*?%%/g, protectedStore);
  value = protect(
    value,
    /<code\b[^>]*>([\s\S]*?)<\/code>/gi,
    protectedStore,
    match => match.replace(/^<code\b[^>]*>/i, '').replace(/<\/code>$/i, ''),
  );
  value = protect(value, /\\[^\n]/g, protectedStore);
  value = protect(
    value,
    /`{1,3}([^`\n]+?)`{1,3}/g,
    protectedStore,
    match => match.replace(/^`+/, '').replace(/`+$/, ''),
  );
  value = stripAlignmentWrappers(value);

  const lines = value.split('\n');
  let inFence = false;
  let fenceMarker = '';

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const fence = line.match(/^\s*(`{3,}|~{3,})/);
    if (fence) {
      const marker = fence[1][0];
      if (!inFence) {
        inFence = true;
        fenceMarker = marker;
      } else if (marker === fenceMarker) {
        inFence = false;
        fenceMarker = '';
      }
      continue;
    }
    if (inFence || TABLE_LINE.test(line) || HR_LINE.test(line)) continue;

    const prefixMatch = line.match(BLOCK_PREFIX);
    const prefix = prefixMatch ? prefixMatch[1] : '';
    let rest = prefix ? line.slice(prefix.length) : line;
    rest = stripInlineHtml(rest);
    rest = stripMarkdownInline(rest);
    lines[i] = prefix + rest;
  }

  return restore(lines.join('\n'), protectedStore);
}

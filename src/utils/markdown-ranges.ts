import {
  DEFAULT_PROTECTION,
  type ProtectionOptions,
  type TransformScope,
} from '../actions/transform';
import { stripBlockquotePrefix } from './blockquote';
import { findFencedCodeBlocks } from './code-blocks';
import { markdownLinkRanges } from './link-ranges';

export type ProtectedRangeKind =
  | 'frontmatter'
  | 'fenced-code'
  | 'indented-code'
  | 'inline-code'
  | 'math'
  | 'comment'
  | 'link'
  | 'url'
  | 'table-row';

export interface ProtectedRange {
  kind: ProtectedRangeKind;
  from: number;
  to: number;
}

interface LineRecord {
  start: number;
  end: number;
  endWithNewline: number;
  text: string;
}

const TABLE_ROW = /^[ \t]*\|/;

/** Rebuild the surrounding document with the current (possibly chained) result. */
export function documentTextForScope(scope: TransformScope): string {
  return scope.fullText.slice(0, scope.from) + scope.text + scope.fullText.slice(scope.to);
}

/** Clip document offsets to the current scope and make them relative to its text. */
export function rangesInScope<T extends { from: number; to: number }>(
  ranges: readonly T[],
  scope: TransformScope,
): T[] {
  const end = scope.from + scope.text.length;
  return ranges.filter(range => range.from < end && range.to > scope.from).map(range => ({
    ...range,
    from: Math.max(range.from, scope.from) - scope.from,
    to: Math.min(range.to, end) - scope.from,
  }));
}

function lineRecords(text: string): LineRecord[] {
  const records: LineRecord[] = [];
  let start = 0;
  for (const line of text.split('\n')) {
    const end = start + line.length;
    records.push({
      start,
      end,
      endWithNewline: end < text.length ? end + 1 : end,
      text: line,
    });
    start = end + 1;
  }
  return records;
}

function findFrontmatter(text: string, lines: LineRecord[]): { from: number; to: number } | null {
  if (!lines.length) return null;
  const first = lines[0].text.replace(/\r$/u, '').trim();
  if (first !== '---') return null;

  for (let index = 1; index < lines.length; index += 1) {
    const value = lines[index].text.replace(/\r$/u, '').trim();
    if (value === '---' || value === '...') {
      return { from: 0, to: lines[index].endWithNewline };
    }
  }

  return { from: 0, to: text.length };
}

function overlaps(ranges: readonly ProtectedRange[], from: number, to: number): boolean {
  return ranges.some(range => from < range.to && to > range.from);
}

function addIfFree(
  ranges: ProtectedRange[],
  kind: ProtectedRangeKind,
  from: number,
  to: number,
  length: number,
): void {
  const start = Math.max(0, Math.min(from, length));
  const end = Math.max(0, Math.min(to, length));
  if (end <= start) return;
  // An outer link/comment may contain an already protected inline code span.
  // Keep the outer range too so its remaining content cannot be edited.
  ranges.push({ kind, from: start, to: end });
}

function addMatches(
  ranges: ProtectedRange[],
  kind: ProtectedRangeKind,
  text: string,
  regex: RegExp,
  length: number,
): void {
  regex.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const start = match.index ?? 0;
    addIfFree(ranges, kind, start, start + match[0].length, length);
    if (match[0].length === 0) regex.lastIndex += 1;
  }
}

function mergeRanges(ranges: readonly ProtectedRange[]): ProtectedRange[] {
  if (ranges.length < 2) return ranges.slice();
  const sorted = ranges.slice().sort((left, right) => left.from - right.from || left.to - right.to);
  const merged: ProtectedRange[] = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (!last || range.from > last.to) {
      merged.push({ ...range });
      continue;
    }
    if (range.to > last.to) last.to = range.to;
  }
  return merged;
}

function collectFencedRanges(
  lines: readonly LineRecord[],
): ProtectedRange[] {
  return findFencedCodeBlocks(lines.map(line => line.text)).map(block => ({
    kind: 'fenced-code',
    from: lines[block.openLine].start,
    to: lines[block.lastLine].endWithNewline,
  }));
}

function indentWidth(value: string): number {
  let width = 0;
  for (const char of value) width += char === '\t' ? 4 - width % 4 : 1;
  return width;
}

/** Indented code cannot interrupt a paragraph; list indentation is not code. */
function collectIndentedRanges(lines: readonly LineRecord[], blocked: readonly ProtectedRange[]): ProtectedRange[] {
  const result: ProtectedRange[] = [];
  const lists: number[] = [];
  let previousBlank = true;
  let inCode = false;
  let quoteDepth = 0;
  let pendingBlanks: LineRecord[] = [];
  for (const line of lines) {
    const quote = /^(?: {0,3}>[ \t]?)+/.exec(line.text)?.[0] ?? '';
    const depth = (quote.match(/>/g) ?? []).length;
    if (depth !== quoteDepth) {
      lists.length = 0;
      previousBlank = true;
      inCode = false;
      pendingBlanks = [];
      quoteDepth = depth;
    }
    const content = line.text.slice(quote.length);
    if (overlaps(blocked, line.start, line.endWithNewline)) {
      inCode = false;
      previousBlank = true;
      pendingBlanks = [];
      continue;
    }
    if (!content.trim()) {
      previousBlank = true;
      if (inCode) pendingBlanks.push(line);
      continue;
    }
    const indent = indentWidth(content.match(/^[ \t]*/)?.[0] ?? '');
    while (lists.length && indent < lists[lists.length - 1]) lists.pop();
    const base = lists[lists.length - 1] ?? 0;
    if (indent >= base + 4 && (previousBlank || inCode)) {
      for (const blank of pendingBlanks) result.push({ kind: 'indented-code', from: blank.start, to: blank.endWithNewline });
      result.push({ kind: 'indented-code', from: line.start, to: line.endWithNewline });
      inCode = true;
    } else {
      inCode = false;
      const item = /^([ \t]*)(?:[-*+]|\d+[.)])([ \t]+)/.exec(content);
      if (item && indent < base + 4) lists.push(indentWidth(item[0]));
    }
    pendingBlanks = [];
    previousBlank = false;
  }
  return result;
}

export function collectProtectedRanges(
  scope: TransformScope,
  options?: ProtectionOptions,
): ProtectedRange[] {
  const text = documentTextForScope(scope);
  const opts = { ...DEFAULT_PROTECTION, ...options };
  const lines = lineRecords(text);
  const ranges: ProtectedRange[] = [];

  if (opts.frontmatter) {
    const frontmatter = findFrontmatter(text, lines);
    if (frontmatter) {
      addIfFree(ranges, 'frontmatter', frontmatter.from, frontmatter.to, text.length);
    }
  }

  if (opts.fencedCode) {
    for (const range of collectFencedRanges(lines)) {
      addIfFree(ranges, range.kind, range.from, range.to, text.length);
    }
    ranges.push(...collectIndentedRanges(lines, ranges));
  }

  if (opts.tableRows) {
    for (const line of lines) {
      if (!TABLE_ROW.test(stripBlockquotePrefix(line.text))) continue;
      addIfFree(ranges, 'table-row', line.start, line.endWithNewline, text.length);
    }
  }

  if (opts.inlineCode) {
    addMatches(ranges, 'inline-code', text, /(`+)([^`\n]+?)\1/g, text.length);
  }

  if (opts.math) {
    addMatches(ranges, 'math', text, /\$\$[\s\S]*?\$\$/g, text.length);
    addMatches(ranges, 'math', text, /(?<!\\)\$[^$\n]+\$/g, text.length);
  }

  if (opts.comments) {
    addMatches(ranges, 'comment', text, /%%[\s\S]*?%%/g, text.length);
  }

  if (opts.links) {
    addMatches(ranges, 'link', text, /!?\[\[[^\]\n]+\]\]/g, text.length);
    for (const range of markdownLinkRanges(text)) {
      addIfFree(ranges, 'link', range.from, range.to, text.length);
    }
    addMatches(ranges, 'url', text, /https?:\/\/[^\s<>()"']+/g, text.length);
  }

  return rangesInScope(mergeRanges(ranges), scope);
}

export function mapUnprotected(
  text: string,
  ranges: readonly ProtectedRange[],
  transform: (chunk: string, start: number) => string,
): string {
  const merged = mergeRanges(ranges);
  if (!merged.length) return transform(text, 0);

  let output = '';
  let cursor = 0;
  for (const range of merged) {
    if (range.from > cursor) {
      output += transform(text.slice(cursor, range.from), cursor);
    }
    output += text.slice(range.from, range.to);
    cursor = Math.max(cursor, range.to);
  }
  if (cursor < text.length) {
    output += transform(text.slice(cursor), cursor);
  }
  return output;
}

export function protectedLineFlags(
  text: string,
  ranges: readonly ProtectedRange[],
): boolean[] {
  const merged = mergeRanges(ranges);
  let index = 0;
  return lineRecords(text).map(line => {
    while (index < merged.length && merged[index].to <= line.start) index++;
    const range = merged[index];
    return !!range && line.start < range.to && line.endWithNewline > range.from;
  });
}

export function isOffsetProtected(
  ranges: readonly ProtectedRange[],
  offset: number,
): boolean {
  return ranges.some(range => offset >= range.from && offset < range.to);
}

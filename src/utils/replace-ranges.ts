import type { TransformScope } from '../actions/transform';
import { collectProtectedRanges } from './markdown-ranges';
import { findCalloutRanges } from './callout-ranges';
import { findTablesInLines } from '../actions/table';
import { splitBlockquotePrefix } from './blockquote';
import { tableCellRanges } from './table-cells';
import { markdownLinkRanges } from './link-ranges';

export interface TextRange {
  from: number;
  to: number;
}

interface LineInfo {
  start: number;
  end: number;
  text: string;
}

const WIKILINK = /!?\[\[[^\]\n]+\]\]/g;
const URL = /https?:\/\/[^\s<>()"']+/g;
const HTML_TAG = /<\/?[A-Za-z][^>\n]*>/g;
const FENCE_OPEN = /^[ \t]{0,3}(`{3,}|~{3,})/;
const FENCE_CLOSE = /^[ \t]{0,3}(`{3,}|~{3,})[ \t]*$/;
const HEADING = /^[ \t]{0,3}#{1,6}[ \t]+/;
const LIST_ITEM = /^[ \t]*(?:[-*+]|\d+[.)])[ \t]+/;
const TASK_ITEM = /^\[[ xX]\][ \t]+/;
const CALLOUT_MARKER = /^\[![^\]]+\][+-]?[ \t]*/;
const HORIZONTAL_RULE = /^[ \t]{0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const SETEXT_UNDERLINE = /^[ \t]{0,3}(?:=+|-+)[ \t]*$/;

function lineInfos(text: string): LineInfo[] {
  const lines: LineInfo[] = [];
  let start = 0;
  for (const line of text.split('\n')) {
    const end = start + line.length;
    lines.push({ start, end, text: line });
    start = end + 1;
  }
  return lines;
}

function addRange(
  ranges: TextRange[],
  from: number,
  to: number,
  length: number,
): void {
  const start = Math.max(0, Math.min(from, length));
  const end = Math.max(0, Math.min(to, length));
  if (end > start) ranges.push({ from: start, to: end });
}

function mergeRanges(ranges: TextRange[], length: number): TextRange[] {
  const clipped = ranges
    .map(range => ({
      from: Math.max(0, Math.min(range.from, length)),
      to: Math.max(0, Math.min(range.to, length)),
    }))
    .filter(range => range.to > range.from)
    .sort((left, right) => left.from - right.from || left.to - right.to);

  const merged: TextRange[] = [];
  for (const range of clipped) {
    const last = merged[merged.length - 1];
    if (!last || range.from > last.to) {
      merged.push({ ...range });
      continue;
    }
    last.to = Math.max(last.to, range.to);
  }
  return merged;
}

function allowedFromDisallowed(
  length: number,
  disallowed: readonly TextRange[],
): TextRange[] {
  const merged = mergeRanges(disallowed.slice(), length);
  const allowed: TextRange[] = [];
  let cursor = 0;

  for (const range of merged) {
    if (range.from > cursor) allowed.push({ from: cursor, to: range.from });
    cursor = Math.max(cursor, range.to);
  }
  if (cursor < length) allowed.push({ from: cursor, to: length });
  return allowed;
}

function intersectRanges(left: readonly TextRange[], right: readonly TextRange[]): TextRange[] {
  const result: TextRange[] = [];
  let index = 0;
  for (const range of left) {
    while (index < right.length && right[index].to <= range.from) index += 1;
    for (let cursor = index; cursor < right.length && right[cursor].from < range.to; cursor += 1) {
      const from = Math.max(range.from, right[cursor].from);
      const to = Math.min(range.to, right[cursor].to);
      if (to > from) result.push({ from, to });
    }
  }
  return result;
}

function protectedBaseRanges(text: string, allowFrontmatter: boolean): TextRange[] {
  const scope: TransformScope = {
    kind: 'block',
    fullText: text,
    from: 0,
    to: text.length,
    text,
  };
  return collectProtectedRanges(scope, {
    frontmatter: allowFrontmatter,
    fencedCode: true,
    inlineCode: true,
    math: true,
    comments: true,
    links: false,
    tableRows: false,
  });
}

function addLinkSyntax(
  ranges: TextRange[],
  text: string,
  textOnly: boolean,
): void {
  WIKILINK.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = WIKILINK.exec(text)) !== null) {
    const start = match.index;
    const raw = match[0];
    const pipe = raw.indexOf('|');
    const embed = raw.startsWith('!');

    if (textOnly || embed || pipe < 0) {
      addRange(ranges, start, start + raw.length, text.length);
      continue;
    }

    const aliasStart = start + pipe + 1;
    const aliasEnd = start + raw.length - 2;
    addRange(ranges, start, aliasStart, text.length);
    addRange(ranges, aliasEnd, start + raw.length, text.length);
  }

  for (const link of markdownLinkRanges(text)) {
    if (textOnly || link.image || link.labelFrom === link.labelTo) {
      addRange(ranges, link.from, link.to, text.length);
      continue;
    }
    addRange(ranges, link.from, link.labelFrom, text.length);
    addRange(ranges, link.labelTo, link.to, text.length);
  }

  URL.lastIndex = 0;
  while ((match = URL.exec(text)) !== null) {
    addRange(ranges, match.index, match.index + match[0].length, text.length);
  }

  HTML_TAG.lastIndex = 0;
  while ((match = HTML_TAG.exec(text)) !== null) {
    addRange(ranges, match.index, match.index + match[0].length, text.length);
  }
}

function addTableSyntax(
  ranges: TextRange[],
  text: string,
  textOnly: boolean,
): void {
  const lines = lineInfos(text);
  const stripped = lines.map(line => splitBlockquotePrefix(line.text).content);
  const tables = findTablesInLines(stripped);

  for (const table of tables) {
    if (textOnly) {
      addRange(
        ranges,
        lines[table.startLine].start,
        lines[table.endLine].end,
        text.length,
      );
      continue;
    }

    for (let lineIndex = table.startLine; lineIndex <= table.endLine; lineIndex += 1) {
      const line = lines[lineIndex];
      const { prefix, content } = splitBlockquotePrefix(line.text);
      const prefixStart = line.start;
      const contentStart = prefixStart + prefix.length;

      if (lineIndex === table.startLine + 1) {
        addRange(ranges, line.start, line.end, text.length);
        continue;
      }

      addRange(ranges, prefixStart, contentStart, text.length);

      const cells = tableCellRanges(content);
      let cursor = 0;
      for (const cell of cells) {
        if (cell.from > cursor) {
          addRange(ranges, contentStart + cursor, contentStart + cell.from, text.length);
        }
        cursor = cell.to;
      }
      if (cursor < content.length) {
        addRange(ranges, contentStart + cursor, contentStart + content.length, text.length);
      }
    }
  }
}

function addCalloutBlocks(
  ranges: TextRange[],
  text: string,
): void {
  const lines = lineInfos(text);
  for (const range of findCalloutRanges(lines.map(line => line.text))) {
    addRange(
      ranges,
      lines[range.startLine].start,
      lines[range.endLine].end,
      text.length,
    );
  }
}

function addLineMarkers(
  ranges: TextRange[],
  text: string,
): void {
  for (const line of lineInfos(text)) {
    const { prefix, content } = splitBlockquotePrefix(line.text);
    const contentStart = line.start + prefix.length;

    if (prefix) addRange(ranges, line.start, contentStart, text.length);

    const callout = CALLOUT_MARKER.exec(content);
    if (callout) {
      addRange(ranges, contentStart, contentStart + callout[0].length, text.length);
    }

    const heading = HEADING.exec(content);
    if (heading) {
      addRange(ranges, contentStart, contentStart + heading[0].length, text.length);
    }

    const item = LIST_ITEM.exec(content);
    if (item) {
      addRange(ranges, contentStart, contentStart + item[0].length, text.length);
      const afterMarker = contentStart + item[0].length;
      const task = TASK_ITEM.exec(text.slice(afterMarker, line.end));
      if (task) {
        addRange(ranges, afterMarker, afterMarker + task[0].length, text.length);
      }
    }

    if (HORIZONTAL_RULE.test(content) || SETEXT_UNDERLINE.test(content)) {
      addRange(ranges, contentStart, line.end, text.length);
    }
  }
}

function markdownDisallowed(
  text: string,
  textOnly: boolean,
  allowFrontmatter: boolean,
): TextRange[] {
  const ranges = protectedBaseRanges(text, allowFrontmatter);
  addLinkSyntax(ranges, text, textOnly);
  addTableSyntax(ranges, text, textOnly);
  if (textOnly) addCalloutBlocks(ranges, text);
  addLineMarkers(ranges, text);
  addInlineMarkers(ranges, text);
  return ranges;
}

function addInlineMarkers(ranges: TextRange[], text: string): void {
  // Escapes, including table pipes, are indivisible source syntax.
  for (const match of text.matchAll(/\\[!"#$%&'()*+,\-./:;<=>?@[\]\\^_`{|}~]/g)) {
    addRange(ranges, match.index, match.index + match[0].length, text.length);
  }
  const allowed = allowedFromDisallowed(text.length, ranges);
  const stacks = new Map<string, Array<{ from: number; length: number }>>();
  let last = 0;
  for (const match of text.matchAll(/\*+|_+|~{2,}|={2,}/g)) {
    const from = match.index;
    const end = from + match[0].length;
    if (/\n[ \t]*\n/.test(text.slice(last, from))) stacks.clear();
    last = end;
    if (!isAllowedRange(allowed, from, end)) continue;
    const char = match[0][0];
    const before = text[from - 1] ?? '';
    const after = text[end] ?? '';
    if (char === '_' && /[\p{L}\p{N}]/u.test(before) && /[\p{L}\p{N}]/u.test(after)) continue;
    const punctuation = (value: string): boolean => value === '' || /[\s\p{P}\p{S}]/u.test(value);
    const canOpen = after !== '' && !/\s/.test(after) && (punctuation(before) || !punctuation(after));
    const canClose = before !== '' && !/\s/.test(before) && (punctuation(after) || !punctuation(before));
    const stack = stacks.get(char) ?? [];
    stacks.set(char, stack);
    let remaining = match[0].length;
    let closeStart = from;
    while (canClose && remaining && stack.length) {
      const open = stack[stack.length - 1];
      const count = Math.min(open.length, remaining);
      addRange(ranges, open.from + open.length - count, open.from + open.length, text.length);
      addRange(ranges, closeStart, closeStart + count, text.length);
      open.length -= count;
      remaining -= count;
      closeStart += count;
      if (!open.length) stack.pop();
    }
    if (canOpen && remaining) stack.push({ from: closeStart, length: remaining });
  }
}

export function markdownAllowedRanges(text: string): TextRange[] {
  return allowedFromDisallowed(text.length, markdownDisallowed(text, false, true));
}

export function textAllowedRanges(text: string): TextRange[] {
  return allowedFromDisallowed(text.length, markdownDisallowed(text, true, true));
}

export function tableAllowedRanges(text: string): TextRange[] {
  const lines = lineInfos(text);
  const stripped = lines.map(line => splitBlockquotePrefix(line.text).content);
  const tables = findTablesInLines(stripped);
  const allowed: TextRange[] = [];

  for (const table of tables) {
    for (let lineIndex = table.startLine; lineIndex <= table.endLine; lineIndex += 1) {
      if (lineIndex === table.startLine + 1) continue;

      const line = lines[lineIndex];
      const { prefix, content } = splitBlockquotePrefix(line.text);
      const contentStart = line.start + prefix.length;

      for (const cell of tableCellRanges(content)) {
        allowed.push({ from: contentStart + cell.from, to: contentStart + cell.to });
      }
    }
  }

  return intersectRanges(allowed, markdownAllowedRanges(text));
}

export function calloutAllowedRanges(text: string): TextRange[] {
  const lines = lineInfos(text);
  const ranges = findCalloutRanges(lines.map(line => line.text));
  const allowed: TextRange[] = [];

  for (const range of ranges) {
    allowed.push({ from: lines[range.startLine].start, to: lines[range.endLine].end });
  }

  return intersectRanges(allowed, markdownAllowedRanges(text));
}

export function codeAllowedRanges(text: string): TextRange[] {
  const lines = lineInfos(text);
  const allowed: TextRange[] = [];
  const fencedBlocks: TextRange[] = [];
  let fence: { char: string; length: number; from: number } | null = null;

  for (const line of lines) {
    const { prefix, content } = splitBlockquotePrefix(line.text);
    const contentStart = line.start + prefix.length;

    if (!fence) {
      const open = FENCE_OPEN.exec(content);
      if (!open) continue;
      fence = {
        char: open[1][0],
        length: open[1].length,
        from: line.start,
      };
      continue;
    }

    const close = FENCE_CLOSE.exec(content);
    if (close && close[1][0] === fence.char && close[1].length >= fence.length) {
      fencedBlocks.push({ from: fence.from, to: line.end });
      fence = null;
      continue;
    }

    addRange(allowed, contentStart, line.end, text.length);
  }

  if (fence) {
    fencedBlocks.push({ from: fence.from, to: text.length });
  }

  const baseProtected = (() => {
    const scope: TransformScope = {
      kind: 'block',
      fullText: text,
      from: 0,
      to: text.length,
      text,
    };
    return collectProtectedRanges(scope, {
      frontmatter: true,
      fencedCode: false,
      inlineCode: false,
      math: false,
      comments: false,
      links: false,
      tableRows: false,
    });
  })();

  const inline = /(`+)([^`\n]*?)\1/g;
  let match: RegExpExecArray | null;
  while ((match = inline.exec(text)) !== null) {
    const start = match.index;
    const end = start + match[0].length;
    const blocked = fencedBlocks.some(range => start < range.to && end > range.from)
      || baseProtected.some(range => start < range.to && end > range.from);
    if (blocked) continue;

    const fenceLength = match[1].length;
    addRange(allowed, start + fenceLength, end - fenceLength, text.length);
  }

  return allowed;
}

export function isAllowedRange(
  ranges: readonly TextRange[],
  start: number,
  end: number,
): boolean {
  return ranges.some(range => start >= range.from && end <= range.to);
}

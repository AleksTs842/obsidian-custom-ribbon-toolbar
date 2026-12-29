import type { Editor, EditorPosition } from 'obsidian';
import { findEditableLinkRanges, type LinkRange } from './link-cleanup';
import {
  EXTERNAL_DESTINATION,
  decodePercent,
  parseDestination,
  splitWikiContent,
} from './link-parser';

export type ParsedLinkKind = 'wiki' | 'markdown-internal' | 'external' | 'autolink';

export interface ParsedMarkdownSyntax {
  labelFrom: number;
  labelTo: number;
  destinationFrom: number;
  destinationTo: number;
  titleRaw: string;
  angleWrapped: boolean;
}

export interface ParsedLink {
  from: EditorPosition;
  to: EditorPosition;
  raw: string;
  kind: ParsedLinkKind;
  text: string;
  target: string;
  heading?: string;
  hasAlias?: boolean;
  inTable: boolean;
  markdown?: ParsedMarkdownSyntax;
}

function isTableRowLine(line: string): boolean {
  return line.replace(/!?\[\[[^\]\r\n]*\]\]/gu, '').trim().includes('|');
}

function unescapedHashIndex(text: string): number {
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '\\') {
      index += 1;
      continue;
    }
    if (char === '#') return index;
  }
  return -1;
}

function unescapedLength(value: string): number {
  let length = 0;
  for (let index = 0; index < value.length; index += 1) {
    if (value[index] === '\\' && index + 1 < value.length) index += 1;
    length += 1;
  }
  return length;
}

function parseWikiRange(line: string, lineNumber: number, range: LinkRange): ParsedLink | null {
  const raw = line.slice(range.from, range.to);
  if (!raw.startsWith('[[') || !raw.endsWith(']]')) return null;
  const content = raw.slice(2, -2);
  const inTable = isTableRowLine(line);
  const { target: rawTarget, alias } = splitWikiContent(content, inTable);
  const hash = rawTarget.indexOf('#');
  const target = hash >= 0 ? rawTarget.slice(0, hash) : rawTarget;
  const heading = hash >= 0 ? rawTarget.slice(hash + 1) : '';
  const hasAlias = alias !== null;
  const result: ParsedLink = {
    from: { line: lineNumber, ch: range.from },
    to: { line: lineNumber, ch: range.to },
    raw,
    kind: 'wiki',
    text: alias ?? '',
    target,
    hasAlias,
    inTable,
  };
  if (heading) result.heading = heading;
  return result;
}

function parseMarkdownRange(line: string, lineNumber: number, range: LinkRange): ParsedLink | null {
  const raw = line.slice(range.from, range.to);
  const labelFrom = range.labelFrom === undefined ? -1 : range.labelFrom - range.from;
  const labelTo = range.labelTo === undefined ? -1 : range.labelTo - range.from;
  if (labelFrom < 0 || labelTo < labelFrom || labelTo >= raw.length) return null;
  const openParen = labelTo + 1;
  if (raw[labelTo] !== ']' || raw[openParen] !== '(') return null;
  const parsed = parseDestination(raw, openParen);
  if (!parsed || parsed.end !== raw.length) return null;

  const text = raw.slice(labelFrom, labelTo);
  const markdown: ParsedMarkdownSyntax = {
    labelFrom,
    labelTo,
    destinationFrom: parsed.destinationFrom,
    destinationTo: parsed.destinationTo,
    titleRaw: parsed.titleRaw,
    angleWrapped: parsed.angleWrapped,
  };
  const base: ParsedLink = {
    from: { line: lineNumber, ch: range.from },
    to: { line: lineNumber, ch: range.to },
    raw,
    kind: 'external',
    text,
    target: parsed.destination,
    inTable: isTableRowLine(line),
    markdown,
  };
  if (EXTERNAL_DESTINATION.test(parsed.destination.trim())) {
    return base;
  }

  const rawDestination = raw.slice(parsed.destinationFrom, parsed.destinationTo);
  const hash = unescapedHashIndex(rawDestination);
  if (hash < 0) {
    base.kind = 'markdown-internal';
    base.target = decodePercent(parsed.destination);
    return base;
  }
  const hashIndex = unescapedLength(rawDestination.slice(0, hash));
  const path = parsed.destination.slice(0, hashIndex);
  const heading = parsed.destination.slice(hashIndex + 1);
  base.kind = 'markdown-internal';
  base.target = decodePercent(path);
  const decodedHeading = decodePercent(heading);
  if (decodedHeading) base.heading = decodedHeading;
  return base;
}

function parseAutolinkRange(line: string, lineNumber: number, range: LinkRange): ParsedLink | null {
  const raw = line.slice(range.from, range.to);
  if (!raw.startsWith('<') || !raw.endsWith('>')) return null;
  return {
    from: { line: lineNumber, ch: range.from },
    to: { line: lineNumber, ch: range.to },
    raw,
    kind: 'autolink',
    text: '',
    target: raw.slice(1, -1),
    inTable: isTableRowLine(line),
  };
}

export function parseLinkRange(line: string, lineNumber: number, range: LinkRange): ParsedLink | null {
  if (range.from < 0 || range.to > line.length || range.from >= range.to) return null;
  if (range.kind === 'wiki') return parseWikiRange(line, lineNumber, range);
  if (range.kind === 'markdown') return parseMarkdownRange(line, lineNumber, range);
  if (range.kind === 'autolink') return parseAutolinkRange(line, lineNumber, range);
  return null;
}

export function findLinkAtPosition(editor: Editor, position: EditorPosition): ParsedLink | null {
  if (editor.somethingSelected()) return null;
  if (!Number.isInteger(position.line) || !Number.isInteger(position.ch)) return null;
  if (position.line < 0 || position.line > editor.lastLine()) return null;
  const line = editor.getLine(position.line);
  if (typeof line !== 'string') return null;
  if (position.ch < 0 || position.ch > line.length) return null;
  if (!line.includes('[') && !line.includes('<')) return null;
  const ranges = findEditableLinkRanges(editor.getValue(), position.line);
  const range = ranges.find(item => item.from <= position.ch && position.ch < item.to)
    ?? ranges.find(item => item.to === position.ch);
  if (!range) return null;
  return parseLinkRange(line, position.line, range);
}

export function findLinkAtCursor(editor: Editor): ParsedLink | null {
  if (editor.somethingSelected()) return null;
  return findLinkAtPosition(editor, editor.getCursor());
}

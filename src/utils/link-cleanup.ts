import { findFencedCodeBlocks } from './code-blocks';
import { isEscaped } from './link-parser';
import { markdownLinkRanges } from './link-ranges';

export interface LinkRange {
  from: number;
  to: number;
  /** Images and embeds occupy a range but are never replaced. */
  label: string | null;
  kind: 'wiki' | 'markdown' | 'autolink';
  labelFrom?: number;
  labelTo?: number;
}

interface LinkContext {
  fullText: string;
  from: number;
}

/** Match equal-length backtick runs, including code spans containing shorter runs. */
function maskCodeSpans(text: string): string {
  if (!text.includes('`')) return text;
  const runs = Array.from(text.matchAll(/`+/g));
  const next = new Map<number, number>();
  const closing: Array<number | undefined> = [];
  for (let i = runs.length - 1; i >= 0; i--) {
    const length = runs[i][0].length;
    closing[i] = next.get(length);
    next.set(length, i);
  }
  let cursor = 0;
  let masked = '';
  for (let i = 0; i < runs.length; i++) {
    const end = closing[i];
    const start = runs[i].index;
    if (end === undefined || isEscaped(text, start)) continue;
    masked += text.slice(cursor, start);
    cursor = runs[end].index + runs[end][0].length;
    masked += text.slice(start, cursor).replace(/[^\r\n]/g, ' ');
    i = end;
  }
  return masked + text.slice(cursor);
}

/** A code span may cross a soft line break, but cannot cross a blank line or fence. */
function maskCode(lines: string[]): string[] {
  const masked = lines.map(line => line.endsWith('\r') ? line.slice(0, -1) : line);
  for (const block of findFencedCodeBlocks(masked)) {
    masked.fill('', block.openLine, block.lastLine + 1);
  }
  for (let start = 0; start < masked.length; start++) {
    if (!masked[start].includes('`')) continue;
    let end = start + 1;
    while (end < masked.length && masked[end].trim()) end++;
    const paragraph = maskCodeSpans(masked.slice(start, end).join('\n')).split('\n');
    for (let i = start; i < end; i++) masked[i] = paragraph[i - start];
    start = end - 1;
  }
  return masked;
}

function wikiLabel(content: string): string {
  const pipe = content.indexOf('|');
  if (pipe >= 0) return content.slice(pipe + 1);
  const hash = content.indexOf('#');
  if (hash < 0) return content;
  return hash === 0 ? content.slice(1) : content.slice(0, hash);
}

function lineLinks(line: string, masked: string, remove: boolean): LinkRange[] {
  const links: LinkRange[] = markdownLinkRanges(masked, 'inline').map(link => {
    const label = line.slice(link.labelFrom, link.labelTo);
    // Deleting an outer link would also delete a linked image or code span.
    const protectedLabel = remove && (label !== masked.slice(link.labelFrom, link.labelTo)
      || /!\[\[|!\[.*?\]\(/.test(label));
    return {
      from: link.from,
      to: link.to,
      label: link.image || protectedLabel ? null : label,
      kind: 'markdown',
      labelFrom: link.labelFrom,
      labelTo: link.labelTo,
    };
  });
  for (const match of masked.matchAll(/!?\[\[[^[\]\r\n]+\]\]|<https?:\/\/[^\s<>]+>/gi)) {
    const from = match.index;
    const to = from + match[0].length;
    const embed = match[0].startsWith('!');
    const protectedCode = remove && match[0] !== line.slice(from, to);
    const label = embed || protectedCode || isEscaped(line, from) ? null
      : match[0].startsWith('<') ? line.slice(from + 1, to - 1)
        : wikiLabel(line.slice(from + 2, to - 2));
    links.push({
      from,
      to,
      label,
      kind: match[0].startsWith('<') ? 'autolink' : 'wiki',
    });
  }
  // A complete outer link or image owns its label, title and destination.
  return links.sort((a, b) => a.from - b.from || b.to - a.to);
}

/** Drop ranges nested inside earlier outer ranges, including protected ones. */
function outerLinkRanges(ranges: readonly LinkRange[]): LinkRange[] {
  const result: LinkRange[] = [];
  let covered = 0;
  for (const range of ranges) {
    if (range.from < covered) continue;
    result.push(range);
    covered = range.to;
  }
  return result;
}

/** Find editable link ranges on a single line, skipping code, images, and embeds. */
export function findEditableLinkRanges(fullText: string, lineNumber: number): LinkRange[] {
  const lines = fullText.split('\n');
  if (!Number.isInteger(lineNumber) || lineNumber < 0 || lineNumber >= lines.length) return [];
  const line = lines[lineNumber];
  if (!line.includes('[') && !line.includes('<')) return [];
  const masked = maskCode(lines);
  if (masked[lineNumber] === '') return [];
  const links = outerLinkRanges(lineLinks(line, masked[lineNumber], true));
  return links.filter(link => link.label !== null);
}

function cleanLine(line: string, masked: string, from: number, to: number, remove: boolean): string {
  let cursor = from;
  let result = '';
  for (const link of outerLinkRanges(lineLinks(line, masked, remove))) {
    if (link.label === null || link.from < from || link.to > to) continue;
    result += line.slice(cursor, link.from);
    cursor = link.to;
    if (!remove) {
      result += link.label;
    } else if (line[cursor] === ' ') {
      // At a selection boundary consume only the separator inside the selection.
      if (cursor < to && (result.endsWith(' ') || (!result && (!from || line[from - 1] === ' ')))) {
        cursor++;
      } else if (cursor === to && result.endsWith(' ') && /\S/.test(line.slice(0, link.from))) {
        result = result.slice(0, -1);
      }
    }
  }
  return result + line.slice(cursor, to);
}

/** Inspect complete lines and fences, but return only the requested fragment. */
function cleanLinks(text: string, remove: boolean, context?: LinkContext): string {
  if (!text.includes('[') && !text.includes('<')) return text;
  const { fullText, from } = context ?? { fullText: text, from: 0 };
  const to = from + text.length;
  const lines = fullText.split('\n');
  const masked = maskCode(lines);
  let offset = 0;
  let result = '';
  for (let i = 0; i < lines.length && offset < to; i++) {
    const line = lines[i];
    const end = offset + line.length;
    if (end >= from) {
      const start = Math.max(0, from - offset);
      const stop = Math.min(line.length, to - offset);
      result += masked[i] ? cleanLine(line, masked[i], start, stop, remove) : line.slice(start, stop);
      if (end < to) result += '\n';
    }
    offset = end + 1;
  }
  return result;
}

export function unlinkText(text: string, context?: LinkContext): string {
  return cleanLinks(text, false, context);
}

export function deleteLinks(text: string, context?: LinkContext): string {
  return cleanLinks(text, true, context);
}

import type { Editor } from 'obsidian';
import type { I18nKey } from '../i18n';
import { BUILTIN_IDS, type BuiltinId } from './builtin-ids';
import {
  noChange,
  ok,
  type TransformResult,
  type TransformScope,
} from './transform';
import {
  collectProtectedRanges,
  documentTextForScope,
  mapUnprotected,
  protectedLineFlags,
  rangesInScope,
  type ProtectedRange,
} from '../utils/markdown-ranges';
import type { ChainableCapability } from '../chains/types';
import { markdownLinkRanges } from '../utils/link-ranges';

interface TextScope {
  doc: string;
  from: number;
  to: number;
  selected: boolean;
}

interface LineScope {
  lines: string[];
  first: number;
  last: number;
}

const INVISIBLE = /[\u00ad\u200b\u2060\ufeff]/gu;
const BARE_URL = /https?:\/\/[^\s<>()"']+/giu;
const EMPHASIS_STRONG = /(?<![\w_])__(?!_)([^_\n]+?)(?<!_)__(?![\w_])/gu;
const EMPHASIS = /(?<![\w_])_(?!_)([^_\n]+?)(?<!_)_(?![\w_])/gu;

export interface CountedTextResult {
  text: string;
  count: number;
}

export function removeInvisibleText(text: string): CountedTextResult {
  let count = 0;
  const next = text
    .replace(INVISIBLE, () => {
      count += 1;
      return '';
    })
    .replace(/\u00a0/gu, () => {
      count += 1;
      return ' ';
    });
  return { text: next, count };
}

function splitTextLines(text: string): { lines: string[]; trailingNewline: boolean } {
  const trailingNewline = text.endsWith('\n');
  const lines = text.split('\n');
  if (trailingNewline) lines.pop();
  return { lines, trailingNewline };
}

function joinTextLines(lines: readonly string[], trailingNewline: boolean): string {
  const text = lines.join('\n');
  return trailingNewline ? `${text}\n` : text;
}

export function collapseBlankLinesText(
  text: string,
  protectedFlags: readonly boolean[],
): CountedTextResult {
  const { lines, trailingNewline } = splitTextLines(text);
  const next: string[] = [];
  let previousBlank = false;
  let count = 0;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (protectedFlags[index] === true || line.trim() !== '') {
      previousBlank = false;
      next.push(line);
      continue;
    }
    if (previousBlank) {
      count += 1;
      continue;
    }
    previousBlank = true;
    next.push(line);
  }

  return { text: joinTextLines(next, trailingNewline), count };
}

export function trimTrailingSpacesText(
  text: string,
  protectedFlags: readonly boolean[],
): CountedTextResult {
  const { lines, trailingNewline } = splitTextLines(text);
  let count = 0;
  const next = lines.map((line, index) => {
    if (protectedFlags[index] === true) return line;
    const trimmed = line.replace(/[ \t]+$/u, '');
    if (trimmed !== line) count += 1;
    return trimmed;
  });
  return { text: joinTextLines(next, trailingNewline), count };
}

function readScope(editor: Editor): TextScope {
  const doc = editor.getValue();
  const selected = editor.somethingSelected();
  if (!selected) return { doc, from: 0, to: doc.length, selected };
  return {
    doc,
    from: editor.posToOffset(editor.getCursor('from')),
    to: editor.posToOffset(editor.getCursor('to')),
    selected,
  };
}

function lineScope(doc: string, from: number, to: number, selected: boolean): LineScope {
  const lines = doc.split('\n');
  const starts: number[] = [];
  let offset = 0;
  for (const line of lines) {
    starts.push(offset);
    offset += line.length + 1;
  }

  let first = 0;
  for (let index = 1; index < lines.length; index += 1) {
    if (starts[index] <= from) first = index;
    else break;
  }

  let last = first;
  for (let index = first + 1; index < lines.length; index += 1) {
    if (starts[index] <= to) last = index;
    else break;
  }

  // A selection ending at the very start of a line does not include that line.
  if (selected && last > first && to === starts[last]) last -= 1;
  return { lines, first, last };
}

function replaceLines(
  editor: Editor,
  doc: string,
  first: number,
  last: number,
  nextLines: readonly string[],
): boolean {
  const lines = doc.split('\n');
  const original = lines.slice(first, last + 1).join('\n');
  const next = nextLines.join('\n');
  if (original === next) return false;

  editor.replaceRange(
    next,
    { line: first, ch: 0 },
    { line: last, ch: lines[last]?.length ?? 0 },
  );
  return true;
}

function transformLineScope(
  editor: Editor,
  transform: (text: string, flags: readonly boolean[]) => CountedTextResult,
): boolean {
  const scope = readScope(editor);
  const { lines, first, last } = lineScope(scope.doc, scope.from, scope.to, scope.selected);
  const flags = codeProtectionFlags(scope.doc);
  const result = transform(
    lines.slice(first, last + 1).join('\n'),
    flags.slice(first, last + 1),
  );
  if (result.count === 0) return false;
  return replaceLines(editor, scope.doc, first, last, result.text.split('\n'));
}

function codeProtectionFlags(text: string): boolean[] {
  return protectedLineFlags(text, collectProtectedRanges({
    kind: 'document-body', fullText: text, text, from: 0, to: text.length,
  }, {
    frontmatter: true, fencedCode: true, inlineCode: false,
    math: false, comments: false, links: false, tableRows: false,
  }));
}

function transformInline(editor: Editor, transform: (part: string) => string): boolean {
  const scope = readScope(editor);
  const text = scope.doc.slice(scope.from, scope.to);
  const ranges = collectProtectedRanges({
    kind: scope.selected ? 'selection' : 'document-body',
    fullText: scope.doc, from: scope.from, to: scope.to, text,
  }, {
    frontmatter: true, fencedCode: true, inlineCode: true,
    math: false, comments: false, links: true, tableRows: false,
  });
  const nextScope = mapUnprotected(text, ranges, transform);
  if (nextScope === text) return false;
  editor.replaceRange(
    nextScope,
    editor.offsetToPos(scope.from),
    editor.offsetToPos(scope.to),
  );
  return true;
}

export function removeTrailingSpaces(editor: Editor): boolean {
  return transformLineScope(editor, trimTrailingSpacesText);
}

export function collapseBlankLines(editor: Editor): boolean {
  return transformLineScope(editor, collapseBlankLinesText);
}

export function convertBareUrls(editor: Editor): boolean {
  const source = readScope(editor);
  const scope: TransformScope = {
    kind: source.selected ? 'selection' : 'document-body',
    fullText: source.doc, from: source.from, to: source.to,
    text: source.doc.slice(source.from, source.to),
  };
  const result = chainBareUrls(scope);
  if (!result.changed) return false;
  editor.replaceRange(result.text, editor.offsetToPos(scope.from), editor.offsetToPos(scope.to));
  return true;
}

export function normalizeEmphasis(editor: Editor): boolean {
  return transformInline(editor, normalizeEmphasisText);
}

export function normalizeBulletStyle(editor: Editor): boolean {
  return transformLineScope(editor, normalizeBulletStyleText);
}

export function removeInvisibleCharacters(editor: Editor): boolean {
  return transformInline(editor, stripInvisible);
}

export function linkBareUrls(part: string): string {
  return mapUnprotected(part, existingLinkRanges(part), chunk => chunk.replace(BARE_URL, (url, offset: number) => {
    const previous = chunk[offset - 1] ?? '';
    // Already a Markdown link, an autolink or an HTML attribute.
    if (previous === '(' || previous === '[' || previous === '<') return url;

    const punctuation = url.match(/[.,!?;:]+$/u)?.[0] ?? '';
    const clean = punctuation ? url.slice(0, -punctuation.length) : url;
    if (!clean) return url;
    return `[${clean}](${clean})${punctuation}`;
  }));
}

function existingLinkRanges(text: string): ProtectedRange[] {
  const ranges: ProtectedRange[] = markdownLinkRanges(text).map(({ from, to }) => ({ kind: 'link', from, to }));
  for (const match of text.matchAll(/!?\[\[[^\]\n]+\]\]|<[^>\n]*>/g)) {
    ranges.push({ kind: 'link', from: match.index, to: match.index + match[0].length });
  }
  return ranges;
}

export function normalizeEmphasisText(part: string): string {
  const normalized = part
    .replace(EMPHASIS_STRONG, '**$1**')
    .replace(EMPHASIS, '*$1*');
  // Never turn adjacent markers into a run of four asterisks.
  return normalized.includes('****') ? part : normalized;
}

function stripInvisible(part: string): string {
  return part.replace(INVISIBLE, '').replace(/\u00a0/gu, ' ');
}

export function normalizeBulletStyleText(
  text: string,
  protectedFlags: readonly boolean[],
): CountedTextResult {
  const { lines, trailingNewline } = splitTextLines(text);
  let count = 0;
  const next = lines.map((line, index) => {
    if (protectedFlags[index] === true) return line;
    const replaced = line.replace(/^(\s*)[+*](\s+)/u, '$1-$2');
    if (replaced !== line) count += 1;
    return replaced;
  });
  return { text: joinTextLines(next, trailingNewline), count };
}

function lineProtectionFlags(
  scope: TransformScope,
  options: Parameters<typeof collectProtectedRanges>[1],
): boolean[] {
  return protectedLineFlags(scope.text, collectProtectedRanges(scope, options));
}

function lineChainTransform(
  scope: TransformScope,
  options: Parameters<typeof collectProtectedRanges>[1],
  transform: (text: string, flags: readonly boolean[]) => CountedTextResult,
): TransformResult {
  const flags = lineProtectionFlags(scope, options);
  const { text, count } = transform(scope.text, flags);
  return count === 0
    ? noChange(scope.text, { count: 0 })
    : ok(scope.text, text, { count });
}

function chainTrailingSpaces(scope: TransformScope): TransformResult {
  return lineChainTransform(
    scope,
    { frontmatter: true, fencedCode: true, tableRows: false },
    trimTrailingSpacesText,
  );
}

function chainBlankLines(scope: TransformScope): TransformResult {
  return lineChainTransform(
    scope,
    { frontmatter: true, fencedCode: true, tableRows: false },
    collapseBlankLinesText,
  );
}

function chainInvisible(scope: TransformScope): TransformResult {
  let count = 0;
  const text = mapUnprotected(
    scope.text,
    collectProtectedRanges(scope, {
      frontmatter: true,
      fencedCode: true,
      inlineCode: true,
      math: false,
      comments: false,
      links: true,
      tableRows: false,
    }),
    chunk => {
      const result = removeInvisibleText(chunk);
      count += result.count;
      return result.text;
    },
  );

  return count === 0
    ? noChange(scope.text, { count: 0 })
    : ok(scope.text, text, { count });
}

function chainBullets(scope: TransformScope): TransformResult {
  return lineChainTransform(
    scope,
    { frontmatter: true, fencedCode: true, tableRows: false },
    normalizeBulletStyleText,
  );
}

function chainEmphasis(scope: TransformScope): TransformResult {
  const text = mapUnprotected(
    scope.text,
    collectProtectedRanges(scope, {
      frontmatter: true,
      fencedCode: true,
      inlineCode: true,
      math: false,
      comments: false,
      links: true,
      tableRows: false,
    }),
    normalizeEmphasisText,
  );

  return text === scope.text
    ? noChange(scope.text, { count: 0 })
    : ok(scope.text, text, { count: 1 });
}

function chainBareUrls(scope: TransformScope): TransformResult {
  const text = mapUnprotected(
    scope.text,
    [...collectProtectedRanges(scope, {
      frontmatter: true,
      fencedCode: true,
      inlineCode: true,
      math: false,
      comments: false,
      links: false,
      tableRows: false,
    }), ...rangesInScope(existingLinkRanges(documentTextForScope(scope)), scope)],
    linkBareUrls,
  );

  return text === scope.text
    ? noChange(scope.text, { count: 0 })
    : ok(scope.text, text, { count: 1 });
}

export interface CleanupActionDescriptor {
  id: BuiltinId;
  labelKey: I18nKey;
  descKey: I18nKey;
  icon: string;
  chainable?: ChainableCapability;
  run(editor: Editor): boolean;
}

export const CLEANUP_ACTIONS: readonly CleanupActionDescriptor[] = [
  {
    id: BUILTIN_IDS.cleanupTrailingSpaces,
    labelKey: 'button.cleanupTrailingSpaces',
    descKey: 'desc.cleanupTrailingSpaces',
    icon: 'eraser',
    chainable: { params: [], defaults: {}, transform: chainTrailingSpaces },
    run: removeTrailingSpaces,
  },
  {
    id: BUILTIN_IDS.cleanupBlankLines,
    labelKey: 'button.cleanupBlankLines',
    descKey: 'desc.cleanupBlankLines',
    icon: 'fold-vertical',
    chainable: { params: [], defaults: {}, transform: chainBlankLines },
    run: collapseBlankLines,
  },
  {
    id: BUILTIN_IDS.cleanupBareUrls,
    labelKey: 'button.cleanupBareUrls',
    descKey: 'desc.cleanupBareUrls',
    icon: 'link',
    chainable: { params: [], defaults: {}, transform: chainBareUrls },
    run: convertBareUrls,
  },
  {
    id: BUILTIN_IDS.cleanupEmphasis,
    labelKey: 'button.cleanupEmphasis',
    descKey: 'desc.cleanupEmphasis',
    icon: 'bold',
    chainable: { params: [], defaults: {}, transform: chainEmphasis },
    run: normalizeEmphasis,
  },
  {
    id: BUILTIN_IDS.cleanupBullets,
    labelKey: 'button.cleanupBullets',
    descKey: 'desc.cleanupBullets',
    icon: 'list',
    chainable: { params: [], defaults: {}, transform: chainBullets },
    run: normalizeBulletStyle,
  },
  {
    id: BUILTIN_IDS.cleanupInvisible,
    labelKey: 'button.cleanupInvisible',
    descKey: 'desc.cleanupInvisible',
    icon: 'eye-off',
    chainable: { params: [], defaults: {}, transform: chainInvisible },
    run: removeInvisibleCharacters,
  },
];

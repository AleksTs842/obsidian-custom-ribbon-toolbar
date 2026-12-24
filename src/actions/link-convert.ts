import type { App } from 'obsidian';
import { normalizePath } from 'obsidian';
import { BUILTIN_IDS } from './builtin-ids';
import {
  noMatches,
  ok,
  type ProtectionOptions,
  type TransformResult,
  type TransformScope,
} from './transform';
import type { TransformActionDefinition } from './run-transform';
import type { BuiltinContext } from './builtin';
import { collectProtectedRanges, mapUnprotected } from '../utils/markdown-ranges';
import type { MarkdownPathStyle, WikiHeadingText } from '../types';

/** Параметры конвертации, которые не зависят от хранилища. */
export interface LinkConvertOptions {
  markdownPathStyle?: MarkdownPathStyle;
  headingText?: WikiHeadingText;
  /** Резолвер хранилища; без него пути берутся как написано. */
  resolver?: LinkResolver;
}

export interface ResolvedLink {
  /** Путь для вики-ссылки: кратчайший уникальный, без `.md` у заметок. */
  wikiPath: string;
  /** Путь для Markdown-назначения относительно исходной заметки. */
  markdownPath: string;
  isNote: boolean;
  /** Заголовки заметки для канонизации `#Заголовок`. */
  headings: string[];
}

export interface LinkResolver {
  resolve(path: string): ResolvedLink | null;
}

export interface ConvertLinksResult {
  text: string;
  converted: number;
  skipped: number;
}

interface ConvertContext {
  /** Полный текст области; нужен, чтобы определить строку таблицы на границе чанка. */
  source?: string;
  offset?: number;
}

interface ParsedMarkdownLink {
  start: number;
  end: number;
  image: boolean;
  label: string;
  destination: string;
  hasTitle: boolean;
}

interface ParsedWikiLink {
  start: number;
  end: number;
  image: boolean;
  content: string;
}

type Conversion = { value: string } | { skip: true } | null;

const EXTERNAL_DESTINATION = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/iu;

const LINK_PROTECTION: ProtectionOptions = {
  frontmatter: true,
  fencedCode: true,
  inlineCode: true,
  math: true,
  comments: true,
  links: false,
  tableRows: false,
};

const PURE_OPTIONS: LinkConvertOptions = {
  markdownPathStyle: 'percent',
  headingText: 'path-and-heading',
};

const DEFAULT_PATH_STYLE: MarkdownPathStyle = 'percent';
const DEFAULT_HEADING_TEXT: WikiHeadingText = 'path-and-heading';

function isEscaped(text: string, index: number): boolean {
  let count = 0;
  for (let cursor = index - 1; cursor >= 0 && text[cursor] === '\\'; cursor -= 1) {
    count += 1;
  }
  return count % 2 === 1;
}

function unescapeMarkdown(value: string): string {
  return value.replace(/\\([\\`*{}[\]()#+\-.!_>~|])/gu, '$1');
}

function decodePercent(value: string): string {
  if (!value.includes('%')) return value;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function normalizeLinkPath(value: string): string {
  return value
    .replace(/\\/gu, '/')
    .replace(/^\.\//u, '')
    .replace(/^\/+/u, '')
    .replace(/\/{2,}/gu, '/');
}

function baseName(path: string): string {
  const normalized = path.replace(/\\/gu, '/');
  const slash = normalized.lastIndexOf('/');
  return slash >= 0 ? normalized.slice(slash + 1) : normalized;
}

function extensionOf(path: string): string {
  const name = baseName(path);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

function stripNoteExtension(path: string): string {
  return /\.md$/iu.test(path) ? path.slice(0, -3) : path;
}

function looksLikeNote(path: string): boolean {
  const extension = extensionOf(path);
  return extension === '' || extension === 'md';
}

function encodeComponent(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/gu, char =>
    `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
}

function encodePath(path: string): string {
  return path.split('/').map(encodeComponent).join('/');
}

function percentCharacter(char: string): string {
  return `%${char.charCodeAt(0).toString(16).toUpperCase()}`;
}

function formatMarkdownDestination(
  path: string,
  fragment: string,
  style: MarkdownPathStyle,
  inTable: boolean,
): string {
  if (style === 'percent') {
    const fragmentPart = fragment
      ? `#${fragment.startsWith('^')
        ? fragment
        : fragment.split('#').map(encodeComponent).join('#')}`
      : '';
    return encodePath(path) + fragmentPart;
  }

  const raw = fragment ? `${path}#${fragment}` : path;
  if (!raw) return '';
  let escaped = raw.replace(/[<>]/gu, percentCharacter);
  if (inTable) escaped = escaped.replace(/\|/gu, percentCharacter);
  return /[\s()]/u.test(raw) ? `<${escaped}>` : escaped;
}

function escapeWikiTarget(value: string): string {
  return value.replace(/\|/gu, '\\|');
}

function escapeWikiAlias(value: string): string {
  return value.replace(/\|/gu, '\\|');
}

function escapeMarkdownText(value: string, inTable: boolean): string {
  let result = value
    .replace(/\\/gu, '\\\\')
    .replace(/\[/gu, '\\[')
    .replace(/\]/gu, '\\]');
  if (inTable) result = result.replace(/\|/gu, '\\|');
  return result;
}

function isInTableRow(text: string, index: number, context: ConvertContext): boolean {
  const source = context.source ?? text;
  const absolute = context.source ? index + (context.offset ?? 0) : index;
  const lineStart = source.lastIndexOf('\n', absolute - 1) + 1;
  return /^[ \t]*\|/u.test(source.slice(lineStart, absolute));
}

function wikiLinkRanges(text: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  const regex = /!?\[\[[^\]\n]+\]\]/gu;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    ranges.push([match.index, match.index + match[0].length]);
  }
  return ranges;
}

function isInsideRanges(index: number, ranges: readonly [number, number][]): boolean {
  return ranges.some(([from, to]) => index >= from && index < to);
}

function matchBracket(text: string, open: number): number {
  let depth = 0;
  for (let index = open; index < text.length; index += 1) {
    const char = text[index];
    if (char === '\\') {
      index += 1;
      continue;
    }
    if (char === '[') {
      depth += 1;
    } else if (char === ']') {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

interface ParsedDestination {
  destination: string;
  end: number;
  hasTitle: boolean;
}

function parseDestination(text: string, openParen: number): ParsedDestination | null {
  let index = openParen + 1;
  while (index < text.length && /\s/u.test(text[index])) index += 1;

  let destination = '';
  if (text[index] === '<') {
    index += 1;
    let closed = false;
    while (index < text.length) {
      const char = text[index];
      if (char === '\\' && index + 1 < text.length) {
        destination += text[index + 1];
        index += 2;
        continue;
      }
      if (char === '>') {
        index += 1;
        closed = true;
        break;
      }
      if (char === '\n') return null;
      destination += char;
      index += 1;
    }
    if (!closed) return null;
  } else {
    let depth = 0;
    while (index < text.length) {
      const char = text[index];
      if (char === '\\' && index + 1 < text.length) {
        destination += text[index + 1];
        index += 2;
        continue;
      }
      if (char === '(') {
        depth += 1;
        destination += char;
        index += 1;
        continue;
      }
      if (char === ')') {
        if (depth === 0) break;
        depth -= 1;
        destination += char;
        index += 1;
        continue;
      }
      if (/\s/u.test(char)) break;
      destination += char;
      index += 1;
    }
    if (depth !== 0) return null;
  }

  const beforeTitle = index;
  while (index < text.length && /\s/u.test(text[index])) index += 1;
  let hasTitle = false;
  if (index > beforeTitle && (text[index] === '"' || text[index] === "'" || text[index] === '(')) {
    const opener = text[index];
    const closer = opener === '(' ? ')' : opener;
    index += 1;
    let closed = false;
    while (index < text.length) {
      const char = text[index];
      if (char === '\\') {
        index += 2;
        continue;
      }
      if (char === closer) {
        index += 1;
        closed = true;
        break;
      }
      index += 1;
    }
    if (!closed) return null;
    hasTitle = true;
    while (index < text.length && /\s/u.test(text[index])) index += 1;
  }

  if (text[index] !== ')') return null;
  return { destination, end: index + 1, hasTitle };
}

function parseMarkdownLinks(
  text: string,
  wikiRanges: readonly [number, number][],
): ParsedMarkdownLink[] {
  const links: ParsedMarkdownLink[] = [];
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === '\\') {
      index += 1;
      continue;
    }
    if (text[index] !== '[') continue;
    if (isInsideRanges(index, wikiRanges)) continue;
    if (index > 0 && text[index - 1] === '!' && isEscaped(text, index - 1)) continue;

    const close = matchBracket(text, index);
    if (close < 0 || text[close + 1] !== '(') continue;
    const parsed = parseDestination(text, close + 1);
    if (!parsed) continue;

    const image = index > 0 && text[index - 1] === '!' && !isEscaped(text, index - 1);
    const start = image ? index - 1 : index;
    const label = text.slice(index + 1, close);
    if (label.includes('\n') || text.slice(start, parsed.end).includes('\n')) continue;

    links.push({
      start,
      end: parsed.end,
      image,
      label,
      destination: parsed.destination,
      hasTitle: parsed.hasTitle,
    });
    index = parsed.end - 1;
  }
  return links;
}

function parseWikiLinks(
  text: string,
  markdownRanges: readonly [number, number][],
): ParsedWikiLink[] {
  const links: ParsedWikiLink[] = [];
  const regex = /!?\[\[[^\]\n]+\]\]/gu;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const start = match.index;
    if (isEscaped(text, start)) continue;
    if (isInsideRanges(start, markdownRanges)) continue;
    const image = text[start] === '!';
    const contentStart = start + (image ? 3 : 2);
    links.push({
      start,
      end: start + match[0].length,
      image,
      content: text.slice(contentStart, start + match[0].length - 2),
    });
  }
  return links;
}

interface MarkdownDestination {
  path: string;
  fragment: string;
  sameNote: boolean;
}

function analyzeMarkdownDestination(value: string): MarkdownDestination | null {
  const trimmed = value.trim();
  if (!trimmed || EXTERNAL_DESTINATION.test(trimmed)) return null;
  const hash = trimmed.indexOf('#');
  const rawPath = hash >= 0 ? trimmed.slice(0, hash) : trimmed;
  const rawFragment = hash >= 0 ? trimmed.slice(hash + 1) : '';
  const path = normalizeLinkPath(decodePercent(rawPath));
  const fragment = decodePercent(rawFragment);
  return { path, fragment, sameNote: path === '' };
}

function wikiAlias(
  label: string,
  target: string,
  destinationPath: string,
  inTable: boolean,
): string {
  if (!label) return '';
  const candidates = new Set<string>([
    target,
    baseName(target),
    stripNoteExtension(target),
    baseName(stripNoteExtension(target)),
    destinationPath,
    baseName(destinationPath),
    stripNoteExtension(destinationPath),
    baseName(stripNoteExtension(destinationPath)),
  ]);
  if (candidates.has(label)) return '';
  return `${inTable ? '\\|' : '|'}${escapeWikiAlias(label)}`;
}

function markdownLinkToWiki(
  link: ParsedMarkdownLink,
  options: LinkConvertOptions,
  inTable: boolean,
): Conversion {
  const destination = analyzeMarkdownDestination(link.destination);
  if (!destination) return null;
  if (link.hasTitle) return { skip: true };

  const label = unescapeMarkdown(link.label);
  if (destination.sameNote) {
    if (!destination.fragment) return null;
    const alias = label && label !== destination.fragment
      ? `${inTable ? '\\|' : '|'}${escapeWikiAlias(label)}`
      : '';
    return {
      value: `[[#${escapeWikiTarget(destination.fragment)}${alias}]]`,
    };
  }

  const resolved = options.resolver?.resolve(stripNoteExtension(destination.path)) ?? null;
  const isNote = resolved ? resolved.isNote : looksLikeNote(destination.path);
  const target = resolved
    ? resolved.wikiPath
    : isNote
      ? stripNoteExtension(destination.path)
      : destination.path;
  const targetWithFragment = `${escapeWikiTarget(target)}${
    destination.fragment ? `#${escapeWikiTarget(destination.fragment)}` : ''
  }`;

  if (link.image) {
    return { value: `![[${targetWithFragment}]]` };
  }

  const alias = wikiAlias(label, target, destination.path, inTable);
  return { value: `[[${targetWithFragment}${alias}]]` };
}

function unescapeWiki(value: string): string {
  return value.replace(/\\\|/gu, '|').replace(/\\\\/gu, '\\');
}

function splitWikiContent(
  content: string,
  inTable: boolean,
): { target: string; alias: string | null } {
  let bar = -1;
  if (inTable) {
    // In a table the separator is written as `\|` so it does not split the cell.
    bar = content.indexOf('|');
  } else {
    for (let index = 0; index < content.length; index += 1) {
      if (content[index] === '\\') {
        index += 1;
        continue;
      }
      if (content[index] === '|') {
        bar = index;
        break;
      }
    }
  }
  const rawTarget = bar >= 0 ? content.slice(0, bar) : content;
  const targetRaw = inTable ? rawTarget.replace(/\\$/u, '') : rawTarget;
  const aliasRaw = bar >= 0 ? content.slice(bar + 1) : null;
  return {
    target: unescapeWiki(targetRaw),
    alias: aliasRaw === null ? null : unescapeWiki(aliasRaw),
  };
}

function canonicalHeading(fragment: string, resolved: ResolvedLink | null): string {
  if (!resolved || !fragment || fragment.startsWith('^') || resolved.headings.length === 0) {
    return fragment;
  }
  const parts = fragment.split('#');
  const first = parts[0];
  if (!first) return fragment;
  const match = resolved.headings.find(
    heading => heading.toLocaleLowerCase() === first.toLocaleLowerCase(),
  );
  return match ? [match, ...parts.slice(1)].join('#') : fragment;
}

function noteLinkPath(path: string, isNote: boolean): string {
  if (!isNote) return path;
  return /\.md$/iu.test(path) ? path : `${path}.md`;
}

function defaultLinkText(
  path: string,
  heading: string,
  setting: WikiHeadingText,
): string {
  if (!path) return heading;
  if (!heading) return path;
  if (setting === 'path') return path;
  if (setting === 'heading') return heading;
  return `${path} > ${heading}`;
}

function wikiLinkToMarkdown(
  link: ParsedWikiLink,
  options: LinkConvertOptions,
  inTable: boolean,
): Conversion {
  const { target, alias } = splitWikiContent(link.content, inTable);
  const hash = target.indexOf('#');
  const rawPath = hash >= 0 ? target.slice(0, hash) : target;
  const rawFragment = hash >= 0 ? target.slice(hash + 1) : '';
  const path = normalizeLinkPath(rawPath);

  let resolved: ResolvedLink | null = null;
  if (path && options.resolver) {
    resolved = options.resolver.resolve(stripNoteExtension(path));
    if (!resolved) return { skip: true };
  }

  const isNote = resolved ? resolved.isNote : looksLikeNote(path);
  const fragment = canonicalHeading(rawFragment, resolved);
  if (!path && !fragment) return null;

  const targetPath = path === ''
    ? ''
    : resolved
      ? resolved.markdownPath
      : noteLinkPath(path, isNote);
  const destination = formatMarkdownDestination(
    targetPath,
    fragment,
    options.markdownPathStyle ?? DEFAULT_PATH_STYLE,
    inTable,
  );
  if (!destination) return null;

  const pathDisplay = path ? stripNoteExtension(path) : '';
  const headingDisplay = fragment ? fragment.replace(/#/gu, ' > ') : '';
  const fallback = defaultLinkText(
    pathDisplay,
    headingDisplay,
    options.headingText ?? DEFAULT_HEADING_TEXT,
  );
  const display = alias !== null && alias !== '' ? alias : fallback;
  if (!display) return null;

  if (link.image) {
    if (isNote) {
      return {
        value: `[${escapeMarkdownText(display, inTable)}](${destination})`,
      };
    }
    const alt = escapeMarkdownText(baseName(path), inTable);
    return { value: `![${alt}](${destination})` };
  }

  return {
    value: `[${escapeMarkdownText(display, inTable)}](${destination})`,
  };
}

export function convertMarkdownLinks(
  text: string,
  options: LinkConvertOptions = {},
  context: ConvertContext = {},
): ConvertLinksResult {
  const links = parseMarkdownLinks(text, wikiLinkRanges(text));
  let output = '';
  let cursor = 0;
  let converted = 0;
  let skipped = 0;

  for (const link of links) {
    output += text.slice(cursor, link.start);
    const inTable = isInTableRow(text, link.start, context);
    const conversion = markdownLinkToWiki(link, options, inTable);
    if (conversion && 'value' in conversion) {
      output += conversion.value;
      converted += 1;
    } else {
      output += text.slice(link.start, link.end);
      if (conversion && 'skip' in conversion) skipped += 1;
    }
    cursor = link.end;
  }

  output += text.slice(cursor);
  return { text: output, converted, skipped };
}

export function convertWikiLinks(
  text: string,
  options: LinkConvertOptions = {},
  context: ConvertContext = {},
): ConvertLinksResult {
  const markdownRanges: Array<[number, number]> = parseMarkdownLinks(text, [])
    .map(link => [link.start, link.end]);
  const links = parseWikiLinks(text, markdownRanges);
  let output = '';
  let cursor = 0;
  let converted = 0;
  let skipped = 0;

  for (const link of links) {
    output += text.slice(cursor, link.start);
    const inTable = isInTableRow(text, link.start, context);
    const conversion = wikiLinkToMarkdown(link, options, inTable);
    if (conversion && 'value' in conversion) {
      output += conversion.value;
      converted += 1;
    } else {
      output += text.slice(link.start, link.end);
      if (conversion && 'skip' in conversion) skipped += 1;
    }
    cursor = link.end;
  }

  output += text.slice(cursor);
  return { text: output, converted, skipped };
}

function relativePathFromSource(sourcePath: string, targetPath: string): string {
  const sourceParts = sourcePath.split('/');
  sourceParts.pop();
  const targetParts = targetPath.split('/');

  let common = 0;
  while (
    common < sourceParts.length
    && common < targetParts.length - 1
    && sourceParts[common] === targetParts[common]
  ) {
    common += 1;
  }

  const up = sourceParts.length - common;
  const rest = targetParts.slice(common);
  return [...new Array<string>(up).fill('..'), ...rest].join('/');
}

/** Create a link resolver backed by Obsidian's metadata cache. */
export function createVaultLinkResolver(app: App, sourcePath: string): LinkResolver {
  const source = normalizePath(sourcePath);
  return {
    resolve(path) {
      const linkpath = path ? normalizePath(path).replace(/\.md$/iu, '') : '';
      const file = app.metadataCache.getFirstLinkpathDest(linkpath, source);
      if (!file) return null;
      const isNote = file.extension.toLowerCase() === 'md';
      return {
        wikiPath: app.metadataCache.fileToLinktext(file, source, isNote),
        markdownPath: relativePathFromSource(source, file.path),
        isNote,
        headings: isNote
          ? (app.metadataCache.getFileCache(file)?.headings ?? []).map(entry => entry.heading)
          : [],
      };
    },
  };
}

type ConvertDirection = 'md-to-wiki' | 'wiki-to-md';

function convertInScope(
  scope: TransformScope,
  options: LinkConvertOptions,
  direction: ConvertDirection,
): TransformResult {
  const ranges = collectProtectedRanges(scope, LINK_PROTECTION);
  let converted = 0;
  let skipped = 0;

  const text = mapUnprotected(scope.text, ranges, (chunk, start) => {
    const result = direction === 'md-to-wiki'
      ? convertMarkdownLinks(chunk, options, { source: scope.text, offset: start })
      : convertWikiLinks(chunk, options, { source: scope.text, offset: start });
    converted += result.converted;
    skipped += result.skipped;
    return result.text;
  });

  if (converted === 0) {
    return noMatches(scope.text, { count: 0, links: 0, skipped });
  }
  return ok(scope.text, text, { count: converted, links: converted, skipped });
}

function contextOptions(ctx: BuiltinContext): LinkConvertOptions {
  const settings = ctx.plugin.settings.links;
  const sourcePath = ctx.view.file?.path;
  return {
    markdownPathStyle: settings.markdownPathStyle,
    headingText: settings.headingText,
    ...(settings.useVault && sourcePath
      ? { resolver: createVaultLinkResolver(ctx.app, sourcePath) }
      : {}),
  };
}

export const markdownLinksToWikiAction: TransformActionDefinition = {
  builtinId: BUILTIN_IDS.markdownLinksToWiki,
  labelKey: 'button.markdownLinksToWiki',
  descriptionKey: 'desc.markdownLinksToWiki',
  icon: 'file-symlink',
  commandId: 'markdown-links-to-wiki',
  params: [],
  defaults: {},
  scope: 'selection-or-document-body',
  protection: LINK_PROTECTION,
  transform: scope => convertInScope(scope, PURE_OPTIONS, 'md-to-wiki'),
  contextTransform: (ctx, scope) => convertInScope(scope, contextOptions(ctx), 'md-to-wiki'),
  successNoticeKey: 'notice.linkConvertDone',
  emptyScopeNoticeKey: 'notice.textRequired',
};

export const wikiLinksToMarkdownAction: TransformActionDefinition = {
  builtinId: BUILTIN_IDS.wikiLinksToMarkdown,
  labelKey: 'button.wikiLinksToMarkdown',
  descriptionKey: 'desc.wikiLinksToMarkdown',
  icon: 'link-2',
  commandId: 'wiki-links-to-markdown',
  params: [],
  defaults: {},
  scope: 'selection-or-document-body',
  protection: LINK_PROTECTION,
  transform: scope => convertInScope(scope, PURE_OPTIONS, 'wiki-to-md'),
  contextTransform: (ctx, scope) => convertInScope(scope, contextOptions(ctx), 'wiki-to-md'),
  successNoticeKey: 'notice.linkConvertDone',
  emptyScopeNoticeKey: 'notice.textRequired',
};

import type { App, Vault } from 'obsidian';
import { normalizePath } from 'obsidian';
import { t, type I18nKey } from '../i18n';

export interface StandardCallout {
  type: string;
  labelKey: I18nKey;
  icon: string;
  aliases: readonly string[];
}

/** Built-in Obsidian callouts and their Lucide icons. */
export const STANDARD_CALLOUTS: readonly StandardCallout[] = [
  { type: 'note', labelKey: 'callout.note', icon: 'pencil', aliases: [] },
  { type: 'abstract', labelKey: 'callout.abstract', icon: 'clipboard-list', aliases: ['summary', 'tldr'] },
  { type: 'info', labelKey: 'callout.info', icon: 'info', aliases: [] },
  { type: 'todo', labelKey: 'callout.todo', icon: 'check-circle', aliases: [] },
  { type: 'tip', labelKey: 'callout.tip', icon: 'flame', aliases: ['hint', 'important'] },
  { type: 'success', labelKey: 'callout.success', icon: 'check', aliases: ['check', 'done'] },
  { type: 'question', labelKey: 'callout.question', icon: 'help-circle', aliases: ['help', 'faq'] },
  { type: 'warning', labelKey: 'callout.warning', icon: 'alert-triangle', aliases: ['caution', 'attention'] },
  { type: 'failure', labelKey: 'callout.failure', icon: 'x', aliases: ['fail', 'missing'] },
  { type: 'danger', labelKey: 'callout.danger', icon: 'zap', aliases: ['error'] },
  { type: 'bug', labelKey: 'callout.bug', icon: 'bug', aliases: [] },
  { type: 'example', labelKey: 'callout.example', icon: 'list', aliases: [] },
  { type: 'quote', labelKey: 'callout.quote', icon: 'quote', aliases: ['cite'] },
];

export interface CalloutChoice {
  type: string;
  label: string;
  icon: string;
  custom: boolean;
}

const STANDARD_NAMES = new Set(
  STANDARD_CALLOUTS.flatMap(item => [item.type, ...item.aliases].map(name => name.toLowerCase())),
);

const CALLOUT_TYPE_RE = /\[data-callout\s*=\s*(?:"([^"]+)"|'([^']+)'|([a-z0-9_-]+))/gi;
const CALLOUT_ICON_RE = /--callout-icon\s*:\s*([^;]+)/i;
const ICON_NAME_RE = /^[a-z0-9-]+$/i;
const CACHE_MS = 3000;

interface SnippetCache {
  app: App;
  at: number;
  choices: CalloutChoice[];
}

let cache: SnippetCache | null = null;

export function standardCalloutChoices(): CalloutChoice[] {
  return STANDARD_CALLOUTS.map(item => ({
    type: item.type,
    label: t(item.labelKey),
    icon: item.icon,
    custom: false,
  }));
}

export function isStandardCalloutType(type: string): boolean {
  return STANDARD_NAMES.has(type.trim().toLowerCase());
}

export function humanizeCalloutType(type: string): string {
  return type
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\p{L}/gu, letter => letter.toUpperCase());
}

function findBlockEnd(css: string, open: number): number {
  let depth = 0;
  for (let index = open; index < css.length; index += 1) {
    if (css[index] === '{') depth += 1;
    else if (css[index] === '}') {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return css.length;
}

function readIcon(block: string): string | undefined {
  const match = block.match(CALLOUT_ICON_RE);
  if (!match) return undefined;
  const raw = match[1].trim().replace(/^['"]|['"]$/g, '');
  const name = raw.startsWith('lucide-') ? raw.slice('lucide-'.length) : raw;
  return ICON_NAME_RE.test(name) ? name : undefined;
}

/** Extract callout types and optional icons from one CSS snippet. */
export function parseCalloutCss(css: string): Map<string, string | undefined> {
  const result = new Map<string, string | undefined>();
  const source = css.replace(/\/\*[\s\S]*?\*\//g, '');
  CALLOUT_TYPE_RE.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = CALLOUT_TYPE_RE.exec(source))) {
    const type = (match[1] ?? match[2] ?? match[3] ?? '').trim().toLowerCase();
    if (!type) continue;

    const open = source.indexOf('{', CALLOUT_TYPE_RE.lastIndex);
    if (open < 0) continue;
    const close = findBlockEnd(source, open);
    const icon = readIcon(source.slice(open + 1, close));
    if (!result.has(type) || (!result.get(type) && icon)) result.set(type, icon);
  }

  return result;
}

function enabledSnippets(app: App): Set<string> | null {
  try {
    const customCss = (app as App & {
      customCss?: { enabledSnippets?: Iterable<string> };
    }).customCss;
    const snippets = customCss?.enabledSnippets;
    if (!snippets) return null;
    return new Set(Array.from(snippets, item => String(item).toLowerCase()));
  } catch {
    return null;
  }
}

function snippetFolderCandidates(vault: Vault): string[] {
  const configDir = normalizePath(vault.configDir);
  const extended = vault as Vault & { getConfig?(key: string): unknown };
  const configured = typeof extended.getConfig === 'function'
    ? extended.getConfig('cssSnippetsFolder')
    : undefined;

  const candidates: string[] = [];
  if (typeof configured === 'string' && configured.trim()) {
    const value = normalizePath(configured.trim());
    if (!value.split('/').some(segment => segment === '..')) {
      candidates.push(value.startsWith(`${configDir}/`)
        ? value
        : normalizePath(`${configDir}/${value}`));
    }
  }
  candidates.push(normalizePath(`${configDir}/snippets`));
  return [...new Set(candidates)];
}

/** Scan enabled CSS snippets for custom callout types. */
export async function scanCustomCallouts(app: App, force = false): Promise<CalloutChoice[]> {
  if (!force && cache && cache.app === app && Date.now() - cache.at < CACHE_MS) {
    return cache.choices;
  }

  const enabled = enabledSnippets(app);
  if (!enabled || enabled.size === 0) {
    cache = { app, at: Date.now(), choices: [] };
    return [];
  }

  const adapter = app.vault?.adapter;
  if (!adapter || typeof adapter.list !== 'function' || typeof adapter.read !== 'function') {
    cache = { app, at: Date.now(), choices: [] };
    return [];
  }

  const found = new Map<string, string | undefined>();
  let files: string[] | null = null;

  for (const folder of snippetFolderCandidates(app.vault)) {
    try {
      const listing = await adapter.list(folder);
      files = listing.files;
      break;
    } catch {
      // Try the next candidate.
    }
  }

  if (files) {
    for (const file of files) {
      const path = normalizePath(file);
      const name = path.slice(path.lastIndexOf('/') + 1);
      if (!name.toLowerCase().endsWith('.css')) continue;
      const snippet = name.slice(0, -4).toLowerCase();
      if (!enabled.has(snippet)) continue;

      try {
        const css = await adapter.read(path);
        for (const [type, icon] of parseCalloutCss(css)) {
          if (isStandardCalloutType(type)) continue;
          if (!found.has(type) || (!found.get(type) && icon)) found.set(type, icon);
        }
      } catch {
        // Ignore unreadable snippets.
      }
    }
  }

  const choices = [...found.entries()]
    .map(([type, icon]) => ({
      type,
      label: humanizeCalloutType(type) || type,
      icon: icon || 'paintbrush',
      custom: true,
    }))
    .sort((a, b) => a.label.localeCompare(b.label) || a.type.localeCompare(b.type));

  cache = { app, at: Date.now(), choices };
  return choices;
}

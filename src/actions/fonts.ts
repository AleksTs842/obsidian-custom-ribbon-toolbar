import type { I18nKey } from '../i18n';
import { t } from '../i18n';
import {
  firstFontFamily,
  fontStackLabel,
  isSafeFontFamily,
  isSafeFontStack,
  normalizeFontStack,
} from '../utils/font-stack';
import { getAttr, styleValue } from './span';

export type FontGroupId = 'generic' | 'serif' | 'sans' | 'mono' | 'display' | 'cjk';

export interface FontFamilyOption {
  id: string;
  label?: string;
  labelKey?: I18nKey;
  stack: string | null;
  group: FontGroupId;
  aliases?: readonly string[];
}

export interface FontFamilyGroup {
  id: FontGroupId;
  labelKey: I18nKey;
  generic?: boolean;
  aliases?: readonly string[];
  fonts: readonly FontFamilyOption[];
}

function generic(
  id: string,
  labelKey: I18nKey,
  stack: string | null,
  aliases: readonly string[] = [],
): FontFamilyOption {
  return { id: `font.${id}`, labelKey, stack, group: 'generic', aliases };
}

function named(
  group: FontGroupId,
  id: string,
  label: string,
  stack: string,
  aliases: readonly string[] = [],
): FontFamilyOption {
  return { id: `font.${id}`, label, stack, group, aliases };
}

const GENERIC_FONTS: readonly FontFamilyOption[] = [
  generic('default', 'font.default', null, ['default', 'по умолчанию', 'сброс']),
  generic('serif', 'font.serif', 'serif', ['с засечками', 'антиква']),
  generic('sans', 'font.sansSerif', 'sans-serif', ['без засечек', 'гротеск']),
  generic('mono', 'font.monospace', 'monospace', ['моно', 'моноширинный', 'code']),
  generic('cursive', 'font.cursive', 'cursive', ['рукописный', 'script']),
  generic('fantasy', 'font.fantasy', 'fantasy', ['декоративный', 'display']),
];

const SERIF_FONTS: readonly FontFamilyOption[] = [
  named('serif', 'times-new-roman', 'Times New Roman', 'Times New Roman, Times, serif'),
  named('serif', 'georgia', 'Georgia', 'Georgia, serif'),
  named('serif', 'garamond', 'Garamond', 'Garamond, serif'),
  named('serif', 'palatino', 'Palatino', 'Palatino, Palatino Linotype, serif'),
  named('serif', 'cambria', 'Cambria', 'Cambria, Georgia, serif'),
  named('serif', 'constantia', 'Constantia', 'Constantia, Georgia, serif'),
  named('serif', 'book-antiqua', 'Book Antiqua', 'Book Antiqua, Palatino, serif'),
  named('serif', 'baskerville', 'Baskerville', 'Baskerville, Georgia, serif'),
  named('serif', 'didot', 'Didot', 'Didot, Bodoni MT, serif'),
  named('serif', 'bodoni-mt', 'Bodoni MT', 'Bodoni MT, Didot, serif'),
  named('serif', 'merriweather', 'Merriweather', 'Merriweather, Georgia, serif'),
  named('serif', 'lora', 'Lora', 'Lora, Georgia, serif'),
  named('serif', 'pt-serif', 'PT Serif', 'PT Serif, Georgia, serif'),
  named('serif', 'noto-serif', 'Noto Serif', 'Noto Serif, Georgia, serif'),
  named('serif', 'source-serif-pro', 'Source Serif Pro', 'Source Serif Pro, Georgia, serif'),
  named('serif', 'charter', 'Charter', 'Charter, Georgia, serif'),
  named('serif', 'dejavu-serif', 'DejaVu Serif', 'DejaVu Serif, serif'),
  named('serif', 'liberation-serif', 'Liberation Serif', 'Liberation Serif, Times New Roman, serif'),
];

const SANS_FONTS: readonly FontFamilyOption[] = [
  named('sans', 'arial', 'Arial', 'Arial, Helvetica, sans-serif'),
  named('sans', 'arial-black', 'Arial Black', 'Arial Black, Arial, sans-serif'),
  named('sans', 'helvetica', 'Helvetica', 'Helvetica, Arial, sans-serif'),
  named('sans', 'helvetica-neue', 'Helvetica Neue', 'Helvetica Neue, Helvetica, Arial, sans-serif'),
  named('sans', 'verdana', 'Verdana', 'Verdana, Geneva, sans-serif'),
  named('sans', 'tahoma', 'Tahoma', 'Tahoma, Verdana, sans-serif'),
  named('sans', 'trebuchet-ms', 'Trebuchet MS', 'Trebuchet MS, Tahoma, sans-serif'),
  named('sans', 'segoe-ui', 'Segoe UI', 'Segoe UI, Tahoma, sans-serif'),
  named('sans', 'calibri', 'Calibri', 'Calibri, Segoe UI, sans-serif'),
  named('sans', 'candara', 'Candara', 'Candara, Calibri, sans-serif'),
  named('sans', 'aptos', 'Aptos', 'Aptos, Calibri, sans-serif'),
  named('sans', 'inter', 'Inter', 'Inter, Segoe UI, sans-serif'),
  named('sans', 'roboto', 'Roboto', 'Roboto, Arial, sans-serif'),
  named('sans', 'open-sans', 'Open Sans', 'Open Sans, Segoe UI, sans-serif'),
  named('sans', 'lato', 'Lato', 'Lato, Segoe UI, sans-serif'),
  named('sans', 'montserrat', 'Montserrat', 'Montserrat, Arial, sans-serif'),
  named('sans', 'noto-sans', 'Noto Sans', 'Noto Sans, Arial, sans-serif'),
  named('sans', 'pt-sans', 'PT Sans', 'PT Sans, Arial, sans-serif'),
  named('sans', 'source-sans-pro', 'Source Sans Pro', 'Source Sans Pro, Segoe UI, sans-serif'),
  named('sans', 'ubuntu', 'Ubuntu', 'Ubuntu, Segoe UI, sans-serif'),
];

const MONO_FONTS: readonly FontFamilyOption[] = [
  named('mono', 'consolas', 'Consolas', 'Consolas, monospace'),
  named('mono', 'courier-new', 'Courier New', 'Courier New, Courier, monospace'),
  named('mono', 'courier', 'Courier', 'Courier, monospace'),
  named('mono', 'menlo', 'Menlo', 'Menlo, Monaco, monospace'),
  named('mono', 'monaco', 'Monaco', 'Monaco, Menlo, monospace'),
  named('mono', 'cascadia-code', 'Cascadia Code', 'Cascadia Code, Consolas, monospace'),
  named('mono', 'cascadia-mono', 'Cascadia Mono', 'Cascadia Mono, Consolas, monospace'),
  named('mono', 'jetbrains-mono', 'JetBrains Mono', 'JetBrains Mono, Consolas, monospace'),
  named('mono', 'fira-code', 'Fira Code', 'Fira Code, Consolas, monospace'),
  named('mono', 'source-code-pro', 'Source Code Pro', 'Source Code Pro, Consolas, monospace'),
  named('mono', 'ibm-plex-mono', 'IBM Plex Mono', 'IBM Plex Mono, Consolas, monospace'),
  named('mono', 'dejavu-sans-mono', 'DejaVu Sans Mono', 'DejaVu Sans Mono, monospace'),
  named('mono', 'liberation-mono', 'Liberation Mono', 'Liberation Mono, Courier New, monospace'),
  named('mono', 'ubuntu-mono', 'Ubuntu Mono', 'Ubuntu Mono, monospace'),
];

const DISPLAY_FONTS: readonly FontFamilyOption[] = [
  named('display', 'comic-sans-ms', 'Comic Sans MS', 'Comic Sans MS, Comic Neue, cursive'),
  named('display', 'comic-neue', 'Comic Neue', 'Comic Neue, Comic Sans MS, cursive'),
  named('display', 'brush-script-mt', 'Brush Script MT', 'Brush Script MT, cursive'),
  named('display', 'segoe-script', 'Segoe Script', 'Segoe Script, cursive'),
  named('display', 'lucida-handwriting', 'Lucida Handwriting', 'Lucida Handwriting, cursive'),
  named('display', 'impact', 'Impact', 'Impact, Haettenschweiler, sans-serif'),
  named('display', 'copperplate', 'Copperplate', 'Copperplate, Papyrus, fantasy'),
  named('display', 'papyrus', 'Papyrus', 'Papyrus, fantasy'),
];

const CJK_FONTS: readonly FontFamilyOption[] = [
  named('cjk', 'microsoft-yahei', 'Microsoft YaHei', 'Microsoft YaHei, PingFang SC, sans-serif'),
  named('cjk', 'pingfang-sc', 'PingFang SC', 'PingFang SC, Microsoft YaHei, sans-serif'),
  named('cjk', 'simsun', 'SimSun', 'SimSun, Songti SC, serif'),
  named('cjk', 'songti-sc', 'Songti SC', 'Songti SC, SimSun, serif'),
  named('cjk', 'microsoft-jhenghei', 'Microsoft JhengHei', 'Microsoft JhengHei, PingFang TC, sans-serif'),
  named('cjk', 'noto-sans-cjk-sc', 'Noto Sans CJK SC', 'Noto Sans CJK SC, Microsoft YaHei, sans-serif'),
];

export const FONT_FAMILY_GROUPS: readonly FontFamilyGroup[] = [
  {
    id: 'generic',
    labelKey: 'font.group.generic',
    generic: true,
    aliases: ['generic', 'основные'],
    fonts: GENERIC_FONTS,
  },
  {
    id: 'serif',
    labelKey: 'font.group.serif',
    aliases: ['с засечками', 'антиква'],
    fonts: SERIF_FONTS,
  },
  {
    id: 'sans',
    labelKey: 'font.group.sans',
    aliases: ['без засечек', 'гротеск'],
    fonts: SANS_FONTS,
  },
  {
    id: 'mono',
    labelKey: 'font.group.mono',
    aliases: ['моно', 'моноширинный', 'code'],
    fonts: MONO_FONTS,
  },
  {
    id: 'display',
    labelKey: 'font.group.display',
    aliases: ['рукописный', 'декоративный', 'script', 'display'],
    fonts: DISPLAY_FONTS,
  },
  {
    id: 'cjk',
    labelKey: 'font.group.cjk',
    aliases: ['китайский', 'японский', '中文', '日本語', 'chinese', 'japanese'],
    fonts: CJK_FONTS,
  },
];

export const FONT_FAMILY_OPTIONS: readonly FontFamilyOption[] = FONT_FAMILY_GROUPS
  .flatMap(group => group.fonts);

export function fontOptionLabel(option: FontFamilyOption): string {
  return option.labelKey ? t(option.labelKey) : option.label ?? '';
}

export function defaultFontOption(): FontFamilyOption {
  return FONT_FAMILY_OPTIONS[0];
}

/** Find the catalogue entry for a stack, matching by the first family as a fallback. */
export function findFontOption(stack: string | null | undefined): FontFamilyOption | undefined {
  if (stack === null || stack === undefined) return defaultFontOption();
  const normalized = normalizeFontStack(stack);
  if (!normalized || normalized === 'none') return defaultFontOption();

  const exact = FONT_FAMILY_OPTIONS.find(option => (
    option.stack !== null && normalizeFontStack(option.stack) === normalized
  ));
  if (exact) return exact;

  const family = firstFontFamily(stack).toLowerCase();
  if (!family) return undefined;
  return FONT_FAMILY_OPTIONS.find(option => (
    option.stack !== null && firstFontFamily(option.stack).toLowerCase() === family
  ));
}

export interface CurrentFontFamily {
  stack: string | null;
  label: string;
  option?: FontFamilyOption;
}

export function resolveFontFamily(stack: string | null | undefined): CurrentFontFamily {
  const option = findFontOption(stack);
  if (!stack || normalizeFontStack(stack) === 'none') {
    return { stack: null, label: t('font.default'), option };
  }
  if (option) {
    return { stack: option.stack, label: fontOptionLabel(option), option };
  }
  return { stack, label: fontStackLabel(stack) };
}

/** All font stacks used by inline HTML in a note, in document order. */
export function collectDocumentFontStacks(text: string): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  const tag = /<(span|font)\b([^>]*)>/gi;
  let match: RegExpExecArray | null;
  while ((match = tag.exec(text)) !== null) {
    const name = match[1].toLowerCase();
    const attrs = match[2] ?? '';
    let stack: string | undefined;
    if (name === 'span') {
      const style = getAttr(attrs, 'style');
      if (style) stack = styleValue(style, 'font-family');
    } else {
      stack = getAttr(attrs, 'face') ?? undefined;
    }
    if (!stack) continue;
    const trimmed = stack.trim();
    if (!trimmed || !isSafeFontStack(trimmed)) continue;
    const key = normalizeFontStack(trimmed);
    if (!key || key === 'none' || seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
    if (result.length >= 30) break;
  }
  return result;
}

export type LocalFonts =
  | { kind: 'idle' }
  | { kind: 'pending' }
  | { kind: 'unsupported' }
  | {
      kind: 'ready';
      installed: ReadonlySet<string>;
      extra: readonly string[];
    };

interface LocalFontFace {
  readonly family: string;
}

type QueryLocalFonts = () => Promise<readonly LocalFontFace[]>;

function queryLocalFonts(win: Window): QueryLocalFonts | undefined {
  const candidate = (win as Window & { queryLocalFonts?: QueryLocalFonts }).queryLocalFonts;
  return typeof candidate === 'function' ? candidate.bind(win) : undefined;
}

let localState: LocalFonts = { kind: 'idle' };
let localStarted = false;
const waiting = new Set<() => void>();

function settleLocalFonts(next: LocalFonts): void {
  localState = next;
  const listeners = [...waiting];
  for (const listener of listeners) listener();
}

/**
 * Start the local-font read. The picker calls this on its first open, so the
 * browser permission prompt never appears while Obsidian is starting.
 */
export function loadLocalFonts(win: Window = window): void {
  if (localStarted) return;
  localStarted = true;
  const query = queryLocalFonts(win);
  if (!query) {
    settleLocalFonts({ kind: 'unsupported' });
    return;
  }

  settleLocalFonts({ kind: 'pending' });
  try {
    query().then(
      faces => {
        const families = faces
          .map(face => face.family)
          .filter((family): family is string => typeof family === 'string');
        const { installed, extra } = splitLocalFamilies(families);
        settleLocalFonts({ kind: 'ready', installed, extra });
      },
      () => settleLocalFonts({ kind: 'unsupported' }),
    );
  } catch {
    settleLocalFonts({ kind: 'unsupported' });
  }
}

export function onLocalFonts(listener: () => void): () => void {
  waiting.add(listener);
  return () => waiting.delete(listener);
}

export function localFonts(): LocalFonts {
  return localState;
}

export function splitLocalFamilies(families: readonly string[]): {
  installed: ReadonlySet<string>;
  extra: readonly string[];
} {
  const installed = new Set<string>();
  const curated = new Set(
    FONT_FAMILY_OPTIONS
      .map(option => option.label?.toLowerCase())
      .filter((name): name is string => !!name),
  );
  const extra: string[] = [];
  for (const raw of families) {
    const name = raw.trim();
    if (!isSafeFontFamily(name)) continue;
    const key = name.toLowerCase();
    if (installed.has(key)) continue;
    installed.add(key);
    if (!curated.has(key)) extra.push(name);
  }
  extra.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  return { installed, extra };
}

/** null while the machine is unknown: uncertainty must not dim a font. */
export function isFontInstalled(fonts: LocalFonts, name: string): boolean | null {
  if (fonts.kind !== 'ready' || fonts.installed.size === 0) return null;
  return fonts.installed.has(name.toLowerCase());
}

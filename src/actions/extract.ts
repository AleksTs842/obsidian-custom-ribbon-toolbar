import { Notice } from 'obsidian';
import { BUILTIN_IDS } from './builtin-ids';
import {
  MAX_REGEX_INPUT_LENGTH,
  MAX_INPUT_LENGTH,
  MAX_OUTPUT_LENGTH,
  fail,
  noMatches,
  ok,
  type ParamValues,
  type TransformResult,
  type TransformScope,
} from './transform';
import type { BuiltinContext } from './builtin';
import type { EditorOperation } from './editor-operation';
import {
  applyTransformResult,
  insertTextAtCursor,
  type TransformActionDefinition,
} from './run-transform';
import { collectProtectedRanges, mapUnprotected } from '../utils/markdown-ranges';
import { t } from '../i18n';
import { escapeRegExp, wholeWordPattern } from '../utils/regex';
import { scanRegex } from '../regex/run';
import { MAX_REGEX_MATCHES, MAX_REGEX_PATTERN_LENGTH, regexFailure } from '../regex/protocol';

export const EXTRACT_PRESETS = ['wikilinks', 'tags', 'urls', 'tasks', 'custom'] as const;
export const EXTRACT_OUTPUTS = ['insert', 'copy', 'replace'] as const;

export type ExtractPreset = (typeof EXTRACT_PRESETS)[number];
export type ExtractOutput = (typeof EXTRACT_OUTPUTS)[number];

export interface ExtractMatchesParams {
  preset: ExtractPreset;
  pattern: string;
  regex: boolean;
  ignoreCase: boolean;
  wholeWord: boolean;
  dedupe: boolean;
  output: ExtractOutput;
}

export const DEFAULT_EXTRACT_PARAMS: ExtractMatchesParams = {
  preset: 'wikilinks',
  pattern: '',
  regex: false,
  ignoreCase: false,
  wholeWord: false,
  dedupe: true,
  output: 'insert',
};

const WIKILINK_RE = /!?\[\[[^\]\n]+\]\]/g;
const TAG_RE = /(^|[\s(])#([\p{L}\p{N}_/-]+)/gu;
const URL_RE = /https?:\/\/[^\s<>()"']+/giu;
const TASK_RE = /^[ \t]*[-*+][ \t]+\[[ xX]\][ \t]+(.+)$/gm;
const TRAILING_URL_PUNCTUATION = /[.,!?;:]+$/u;

function getString(params: ParamValues, name: string, fallback: string): string {
  const value = params[name];
  return typeof value === 'string' ? value : fallback;
}

function getBoolean(params: ParamValues, name: string, fallback: boolean): boolean {
  const value = params[name];
  return typeof value === 'boolean' ? value : fallback;
}

function isPreset(value: string): value is ExtractPreset {
  return (EXTRACT_PRESETS as readonly string[]).includes(value);
}

function isOutput(value: string): value is ExtractOutput {
  return (EXTRACT_OUTPUTS as readonly string[]).includes(value);
}

function dedupeValues(values: string[], ignoreCase: boolean): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const key = ignoreCase ? value.toLocaleLowerCase() : value;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(value);
  }
  return result;
}

function scanLiteralOrPreset(
  text: string,
  preset: ExtractPreset,
  pattern: string,
  ignoreCase: boolean,
  wholeWord: boolean,
  push: (value: string) => void,
): TransformResult | null {
  if (preset === 'custom') {
    if (pattern.length === 0) return fail('invalid-params', 'notice.invalidParams');
    let expression: RegExp;
    try {
      const escaped = escapeRegExp(pattern);
      const body = wholeWord ? wholeWordPattern(escaped) : escaped;
      expression = new RegExp(body, `gu${ignoreCase ? 'i' : ''}`);
    } catch {
      return fail('invalid-regex', 'notice.invalidRegex');
    }

    let match: RegExpExecArray | null;
    while ((match = expression.exec(text)) !== null) {
      push(match[0]);
      if (match[0].length === 0) expression.lastIndex += 1;
    }
    return null;
  }

  if (preset === 'tasks') {
    TASK_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = TASK_RE.exec(text)) !== null) {
      push(match[0].trim());
    }
    return null;
  }

  const expression = preset === 'wikilinks'
    ? WIKILINK_RE
    : preset === 'tags'
      ? TAG_RE
      : URL_RE;

  expression.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = expression.exec(text)) !== null) {
    if (preset === 'tags') {
      const tag = match[2];
      if (!/^\d+$/u.test(tag)) push(`#${tag}`);
    } else if (preset === 'urls') {
      const url = match[0].replace(TRAILING_URL_PUNCTUATION, '');
      if (url) push(url);
    } else {
      push(match[0]);
    }
    if (match[0].length === 0) expression.lastIndex += 1;
  }
  return null;
}

export async function extractMatchesText(
  scope: TransformScope,
  params: ParamValues = {},
  signal?: AbortSignal,
): Promise<TransformResult> {
  if (signal?.aborted) return regexFailure('cancelled');
  const presetValue = getString(params, 'preset', DEFAULT_EXTRACT_PARAMS.preset);
  if (!isPreset(presetValue)) return fail('invalid-params', 'notice.invalidParams');

  const outputValue = getString(params, 'output', DEFAULT_EXTRACT_PARAMS.output);
  if (!isOutput(outputValue)) return fail('invalid-params', 'notice.invalidParams');

  const pattern = getString(params, 'pattern', DEFAULT_EXTRACT_PARAMS.pattern);
  const regex = getBoolean(params, 'regex', DEFAULT_EXTRACT_PARAMS.regex);
  const ignoreCase = getBoolean(params, 'ignoreCase', DEFAULT_EXTRACT_PARAMS.ignoreCase);
  const wholeWord = getBoolean(params, 'wholeWord', DEFAULT_EXTRACT_PARAMS.wholeWord);
  const dedupe = getBoolean(params, 'dedupe', DEFAULT_EXTRACT_PARAMS.dedupe);
  if (presetValue === 'custom' && (pattern.length === 0 || pattern.length > MAX_REGEX_PATTERN_LENGTH)) {
    return fail('invalid-params', 'notice.invalidParams');
  }

  if (scope.text.length > MAX_INPUT_LENGTH || (regex && scope.text.length > MAX_REGEX_INPUT_LENGTH)) {
    return fail('input-too-large', 'notice.inputTooLarge');
  }

  const ranges = collectProtectedRanges(scope, {
    frontmatter: true,
    fencedCode: true,
    inlineCode: true,
    math: true,
    comments: true,
    links: false,
    tableRows: false,
  });

  const values: string[] = [];
  let outputLength = 0;
  let scanError: TransformResult | null = null;
  const push = (value: string): void => {
    if (scanError) return;
    outputLength += value.length + (values.length ? 1 : 0);
    if (values.length >= MAX_REGEX_MATCHES || outputLength > MAX_OUTPUT_LENGTH) {
      scanError = fail('output-too-large', 'notice.outputTooLarge');
      return;
    }
    values.push(value);
  };
  if (presetValue === 'custom' && regex) {
    const texts: string[] = [];
    mapUnprotected(scope.text, ranges, chunk => { texts.push(chunk); return chunk; });
    const scanned = await scanRegex({ pattern, flags: `g${ignoreCase ? 'i' : ''}`, texts }, signal);
    if (!scanned.ok) return regexFailure(scanned.error);
    for (const chunk of scanned.matches) {
      for (const match of chunk) push(match.captures[0] ?? '');
    }
  } else {
    mapUnprotected(scope.text, ranges, chunk => {
      if (!scanError) {
        const error = scanLiteralOrPreset(chunk, presetValue, pattern, ignoreCase, wholeWord, push);
        if (error) scanError = error;
      }
      return chunk;
    });
  }

  if (scanError) return scanError;

  const unique = dedupe ? dedupeValues(values, ignoreCase) : values;
  if (unique.length === 0) return noMatches(scope.text, { count: 0 });

  const result = ok(scope.text, unique.join('\n'), { count: unique.length });
  // Extraction is an action even when the extracted text equals the source:
  // insert/copy must still receive the result.
  return { ...result, changed: true };
}

async function copyExtractedText(text: string, doc: Document): Promise<boolean> {
  try {
    const win = doc.defaultView ?? window;
    await win.navigator.clipboard.writeText(text);
    return true;
  } catch {
    new Notice(t('notice.clipboardUnavailable'));
    return false;
  }
}

async function applyExtractResult(
  ctx: BuiltinContext,
  scope: TransformScope,
  result: TransformResult,
  params: ParamValues,
  operation: EditorOperation,
): Promise<void> {
  const editor = ctx.editor;
  if (!editor) {
    new Notice(t('notice.noEditor'));
    return;
  }

  const output = getString(params, 'output', DEFAULT_EXTRACT_PARAMS.output);
  const count = result.stats.count;

  if (output === 'copy') {
    if (await copyExtractedText(result.text, ctx.view.containerEl.ownerDocument) && !operation.signal.aborted) {
      new Notice(t('notice.extractMatchesCopied', { count }));
    }
    return;
  }

  if (output === 'insert') {
    insertTextAtCursor(editor, result.text, operation.to);
    new Notice(t('notice.extractMatchesDone', { count }));
    return;
  }

  if (scope.kind !== 'selection') {
    new Notice(t('notice.selectionRequired'));
    return;
  }

  if (applyTransformResult(editor, scope, result.text)) {
    new Notice(t('notice.extractMatchesDone', { count }));
  } else {
    new Notice(t('notice.noChanges'));
  }
}

export const extractMatchesAction: TransformActionDefinition = {
  builtinId: BUILTIN_IDS.extractMatches,
  labelKey: 'button.extractMatches',
  titleKey: 'dialog.extractMatchesTitle',
  descriptionKey: 'desc.extractMatches',
  icon: 'pickaxe',
  commandId: 'extract-matches',
  params: [
    {
      name: 'preset',
      type: 'select',
      labelKey: 'param.preset',
      defaultValue: DEFAULT_EXTRACT_PARAMS.preset,
      options: EXTRACT_PRESETS.map(value => ({
        value,
        labelKey: `param.preset.${value}` as const,
      })),
    },
    {
      name: 'pattern',
      type: 'text',
      labelKey: 'param.pattern',
      defaultValue: '',
      maxLength: 1024,
      visibleWhen: { name: 'preset', equals: 'custom' },
      requiredWhen: { name: 'preset', equals: 'custom' },
    },
    {
      name: 'regex',
      type: 'boolean',
      labelKey: 'param.regex',
      defaultValue: false,
      visibleWhen: { name: 'preset', equals: 'custom' },
    },
    {
      name: 'ignoreCase',
      type: 'boolean',
      labelKey: 'param.ignoreCase',
      defaultValue: false,
      visibleWhen: { name: 'preset', equals: 'custom' },
    },
    {
      name: 'wholeWord',
      type: 'boolean',
      labelKey: 'param.wholeWord',
      defaultValue: false,
      visibleWhen: [
        { name: 'preset', equals: 'custom' },
        { name: 'regex', equals: 'false' },
      ],
    },
    {
      name: 'dedupe',
      type: 'boolean',
      labelKey: 'param.dedupe',
      defaultValue: true,
    },
    {
      name: 'output',
      type: 'select',
      labelKey: 'param.output',
      defaultValue: DEFAULT_EXTRACT_PARAMS.output,
      options: EXTRACT_OUTPUTS.map(value => ({
        value,
        labelKey: `param.output.${value}` as const,
      })),
    },
  ],
  defaults: { ...DEFAULT_EXTRACT_PARAMS },
  scope: 'selection-or-document-body',
  protection: {
    frontmatter: true,
    fencedCode: true,
    inlineCode: true,
    math: true,
    comments: true,
    links: false,
    tableRows: false,
  },
  transform: extractMatchesText,
  emptyScopeNoticeKey: 'notice.textRequired',
  apply: applyExtractResult,
};

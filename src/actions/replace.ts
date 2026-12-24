import { BUILTIN_IDS } from './builtin-ids';
import type { Editor } from 'obsidian';
import {
  MAX_REGEX_INPUT_LENGTH,
  MAX_INPUT_LENGTH,
  MAX_OUTPUT_LENGTH,
  fail,
  noChange,
  noMatches,
  ok,
  type ParamSpec,
  type ParamValidationError,
  type ParamValues,
  type TransformResult,
  type TransformScope,
} from './transform';
import type { TransformActionDefinition } from './run-transform';
import {
  calloutAllowedRanges,
  codeAllowedRanges,
  markdownAllowedRanges,
  tableAllowedRanges,
  textAllowedRanges,
  type TextRange,
} from '../utils/replace-ranges';
import { escapeRegExp, wholeWordPattern } from '../utils/regex';
import { documentTextForScope, rangesInScope } from '../utils/markdown-ranges';
import { getTargetRange } from './format';
import { scanRegex } from '../regex/run';
import { regexFailure, type RegexMatch } from '../regex/protocol';

export type ReplaceMode = 'literal' | 'regex';
export type ReplaceTarget = 'text' | 'markdown' | 'all' | 'tables' | 'callouts' | 'code';

interface ReplaceOptions {
  target: ReplaceTarget;
  mode: ReplaceMode;
  find: string;
  replace: string;
  ignoreCase: boolean;
  preserveCase: boolean;
  wholeWord: boolean;
  multiline: boolean;
  dotAll: boolean;
}

const DEFAULT_TARGET: ReplaceTarget = 'markdown';
const MAX_FIND_LENGTH = 1024;

export const DEFAULT_REPLACE_PARAMS: ParamValues = {
  target: DEFAULT_TARGET,
  mode: 'literal',
  find: '',
  replace: '',
  ignoreCase: false,
  preserveCase: false,
  wholeWord: false,
  multiline: false,
  dotAll: false,
};

const REPLACE_PARAMS: ParamSpec[] = [
  {
    name: 'target',
    type: 'select',
    labelKey: 'param.replaceTarget',
    defaultValue: DEFAULT_TARGET,
    options: [
      { value: 'text', labelKey: 'param.replaceTarget.text' },
      { value: 'markdown', labelKey: 'param.replaceTarget.markdown' },
      { value: 'all', labelKey: 'param.replaceTarget.all' },
      { value: 'tables', labelKey: 'param.replaceTarget.tables' },
      { value: 'callouts', labelKey: 'param.replaceTarget.callouts' },
      { value: 'code', labelKey: 'param.replaceTarget.code' },
    ],
    descriptionByValue: {
      name: 'target',
      values: {
        text: 'param.replaceTargetHint.text',
        markdown: 'param.replaceTargetHint.markdown',
        all: 'param.replaceTargetHint.all',
        tables: 'param.replaceTargetHint.tables',
        callouts: 'param.replaceTargetHint.callouts',
        code: 'param.replaceTargetHint.code',
      },
    },
  },
  {
    name: 'mode',
    type: 'select',
    labelKey: 'param.replaceMode',
    defaultValue: 'literal',
    options: [
      { value: 'literal', labelKey: 'param.replaceMode.literal' },
      { value: 'regex', labelKey: 'param.replaceMode.regex' },
    ],
  },
  {
    name: 'find',
    type: 'text',
    labelKey: 'param.find',
    defaultValue: '',
    required: true,
    allowWhitespace: true,
    maxLength: MAX_FIND_LENGTH,
    forbidNewlines: true,
    placeholderKey: 'param.findPlaceholder',
  },
  {
    name: 'replace',
    type: 'textarea',
    labelKey: 'param.replaceWith',
    defaultValue: '',
    maxLength: 1024,
    descriptionKey: 'param.replaceSyntax',
    placeholderKey: 'param.replacePlaceholder',
  },
  {
    name: 'ignoreCase',
    type: 'boolean',
    labelKey: 'param.ignoreCase',
    defaultValue: false,
  },
  {
    name: 'preserveCase',
    type: 'boolean',
    labelKey: 'param.preserveCase',
    descriptionKey: 'param.preserveCaseHint',
    defaultValue: false,
    visibleWhen: { name: 'ignoreCase', equals: 'true' },
  },
  {
    name: 'wholeWord',
    type: 'boolean',
    labelKey: 'param.wholeWord',
    defaultValue: false,
    visibleWhen: { name: 'mode', equals: 'literal' },
  },
  {
    name: 'multiline',
    type: 'boolean',
    labelKey: 'param.multiline',
    defaultValue: false,
    visibleWhen: { name: 'mode', equals: 'regex' },
  },
  {
    name: 'dotAll',
    type: 'boolean',
    labelKey: 'param.dotAll',
    defaultValue: false,
    visibleWhen: { name: 'mode', equals: 'regex' },
  },
];

function getString(params: ParamValues, name: string, fallback: string): string {
  const value = params[name];
  return typeof value === 'string' ? value : fallback;
}

function getBoolean(params: ParamValues, name: string, fallback: boolean): boolean {
  const value = params[name];
  return typeof value === 'boolean' ? value : fallback;
}

function isTarget(value: unknown): value is ReplaceTarget {
  return value === 'text'
    || value === 'markdown'
    || value === 'all'
    || value === 'tables'
    || value === 'callouts'
    || value === 'code';
}

function parseOptions(params: ParamValues): ReplaceOptions {
  return {
    target: isTarget(params.target) ? params.target : DEFAULT_TARGET,
    mode: params.mode === 'regex' ? 'regex' : 'literal',
    find: getString(params, 'find', ''),
    replace: getString(params, 'replace', ''),
    ignoreCase: getBoolean(params, 'ignoreCase', false),
    preserveCase: getBoolean(params, 'preserveCase', false),
    wholeWord: getBoolean(params, 'wholeWord', false),
    multiline: getBoolean(params, 'multiline', false),
    dotAll: getBoolean(params, 'dotAll', false),
  };
}

function buildExpression(options: ReplaceOptions): RegExp {
  let flags = 'g';
  if (options.ignoreCase) flags += 'i';

  if (options.mode === 'regex') {
    if (options.multiline) flags += 'm';
    if (options.dotAll) flags += 's';
    return new RegExp(options.find, flags);
  }

  const escaped = escapeRegExp(options.find);
  if (options.wholeWord) {
    return new RegExp(
      wholeWordPattern(escaped),
      `${flags}u`,
    );
  }
  return new RegExp(escaped, flags);
}

function expandReplacement(template: string, match: RegexMatch): string | null {
  const valueFor = (key: string): string => {
    if (key === '$') return '$';
    if (key === '&' || key === '0') return match.captures[0] ?? '';
    if (key.startsWith('<')) {
      const name = key.slice(1, -1);
      return match.groups && Object.prototype.hasOwnProperty.call(match.groups, name)
        ? match.groups[name] ?? '' : '';
    }

    const index = Number(key);
    if (match.captures[index] !== undefined) return match.captures[index];
    if (key.length === 2) {
      const first = Number(key[0]);
      if (match.captures[first] !== undefined) return `${match.captures[first]}${key[1]}`;
    }
    return '';
  };
  const tokens = /\$(\$|&|0|[1-9]\d?|<[^>]+>)/g;
  let output = '';
  let last = 0;
  let token: RegExpExecArray | null;
  while ((token = tokens.exec(template)) !== null) {
    const literal = template.slice(last, token.index);
    const value = valueFor(token[1]);
    if (output.length + literal.length + value.length > MAX_OUTPUT_LENGTH) return null;
    output += literal + value;
    last = token.index + token[0].length;
  }
  const tail = template.slice(last);
  return output.length + tail.length > MAX_OUTPUT_LENGTH ? null : output + tail;
}

type MatchCase = 'lower' | 'upper' | 'title' | 'mixed' | 'none';

function isCasedLetter(char: string): boolean {
  return char.toLocaleUpperCase() !== char.toLocaleLowerCase();
}

function isUpperLetter(char: string): boolean {
  return char === char.toLocaleUpperCase() && char !== char.toLocaleLowerCase();
}

function isLowerLetter(char: string): boolean {
  return char === char.toLocaleLowerCase() && char !== char.toLocaleUpperCase();
}

function detectMatchCase(value: string): MatchCase {
  const letters = Array.from(value).filter(isCasedLetter);
  if (letters.length === 0) return 'none';
  if (letters.every(isLowerLetter)) return 'lower';
  if (letters.every(isUpperLetter)) return 'upper';
  if (isUpperLetter(letters[0]) && letters.slice(1).every(isLowerLetter)) {
    return 'title';
  }
  return 'mixed';
}

function titleCaseReplacement(value: string): string {
  return value.toLocaleLowerCase().replace(
    /^(\s*)(\p{L})/u,
    (_match, spacing: string, letter: string) =>
      `${spacing}${letter.toLocaleUpperCase()}`,
  );
}

function applyCase(
  replacement: string,
  matched: string,
  options: ReplaceOptions,
): string {
  if (!options.ignoreCase || !options.preserveCase) return replacement;

  const matchCase = detectMatchCase(matched);
  if (matchCase === 'lower') return replacement.toLocaleLowerCase();
  if (matchCase === 'upper') return replacement.toLocaleUpperCase();
  if (matchCase === 'title') return titleCaseReplacement(replacement);
  return replacement;
}

function escapeInsertedPipes(text: string): string {
  let output = '';
  let backslashes = 0;
  for (const char of text) {
    if (char === '\\') {
      backslashes += 1;
      output += char;
      continue;
    }
    if (char === '|' && backslashes % 2 === 0) output += '\\';
    output += char;
    backslashes = 0;
  }
  return output;
}

function replaceCore(
  text: string,
  matches: Iterable<RegexMatch>,
  options: ReplaceOptions,
  allowed: readonly TextRange[],
  escapePipes = false,
): { text: string; count: number } | null {
  if (allowed.length === 0) return { text, count: 0 };

  let output = '';
  let last = 0;
  let count = 0;
  const ranges = allowed.slice().sort((left, right) => left.from - right.from);
  let rangeIndex = 0;
  let allowedEnd = -1;
  const append = (value: string): boolean => {
    if (output.length + value.length > MAX_OUTPUT_LENGTH) return false;
    output += value;
    return true;
  };

  for (const match of matches) {
    const matched = match.captures[0] ?? '';
    const start = match.index;
    const end = start + matched.length;
    if (!append(text.slice(last, start))) return null;

    // Matches advance through the text; visit each allowed range only once.
    while (rangeIndex < ranges.length && ranges[rangeIndex].from <= start) {
      allowedEnd = Math.max(allowedEnd, ranges[rangeIndex++].to);
    }
    if (end > allowedEnd || (start === end && start === allowedEnd && start !== text.length)) {
      if (!append(matched)) return null;
    } else {
      const expanded = options.mode === 'regex'
        ? expandReplacement(options.replace, match)
        : options.replace;
      if (expanded === null) return null;
      const replacement = applyCase(expanded, matched, options);
      if (!append(escapePipes ? escapeInsertedPipes(replacement) : replacement)) return null;
      count += 1;
    }

    last = end;
  }

  if (!append(text.slice(last))) return null;
  return { text: output, count };
}

function* literalMatches(text: string, options: ReplaceOptions): Iterable<RegexMatch> {
  const expression = buildExpression(options);
  let match: RegExpExecArray | null;
  while ((match = expression.exec(text)) !== null) {
    yield { index: match.index, captures: [...match], groups: match.groups };
  }
}

function allowedRangesFor(text: string, target: ReplaceTarget): TextRange[] {
  if (target === 'all') return [{ from: 0, to: text.length }];
  if (target === 'text') return textAllowedRanges(text);
  if (target === 'tables') return tableAllowedRanges(text);
  if (target === 'callouts') return calloutAllowedRanges(text);
  if (target === 'code') return codeAllowedRanges(text);
  return markdownAllowedRanges(text);
}

function targetForbidsNewlines(target: ReplaceTarget): boolean {
  return target === 'tables' || target === 'callouts' || target === 'code';
}

export function replacePrefillFind(
  editor: Editor | null,
  scope: TransformScope,
): string {
  if (!editor) return '';

  let selected = '';
  try {
    selected = scope.kind === 'selection'
      ? scope.text
      : getTargetRange(editor)?.text ?? '';
  } catch {
    return '';
  }

  const value = selected.trim();

  if (!value || value.length > MAX_FIND_LENGTH || /[\r\n]/u.test(value)) {
    return '';
  }
  return value;
}

export async function replaceText(
  scope: TransformScope,
  params: ParamValues = {},
  signal?: AbortSignal,
): Promise<TransformResult> {
  const options = parseOptions(params);
  if (signal?.aborted) return regexFailure('cancelled');
  if (options.find.length === 0) return fail('invalid-params', 'notice.invalidParams');
  if (options.find.length > MAX_FIND_LENGTH || options.replace.length > 1024) {
    return fail('invalid-params', 'notice.invalidParams');
  }
  if (scope.text.length > MAX_INPUT_LENGTH || (options.mode === 'regex' && scope.text.length > MAX_REGEX_INPUT_LENGTH)) {
    return fail('input-too-large', 'notice.inputTooLarge');
  }
  if (targetForbidsNewlines(options.target) && /[\r\n]/u.test(options.replace)) {
    return fail('invalid-params', 'param.error.targetNewline');
  }

  let matches: Iterable<RegexMatch>;
  if (options.mode === 'regex') {
    const scanned = await scanRegex({
      pattern: options.find,
      flags: `g${options.ignoreCase ? 'i' : ''}${options.multiline ? 'm' : ''}${options.dotAll ? 's' : ''}`,
      texts: [scope.text],
    }, signal);
    if (!scanned.ok) return regexFailure(scanned.error);
    matches = scanned.matches[0];
  } else {
    matches = literalMatches(scope.text, options);
  }

  const result = replaceCore(
    scope.text,
    matches,
    options,
    rangesInScope(allowedRangesFor(documentTextForScope(scope), options.target), scope),
    options.target === 'tables',
  );
  if (!result) return fail('output-too-large', 'notice.outputTooLarge');
  if (result.count === 0) return noMatches(scope.text, { count: 0 });
  if (result.text === scope.text) return noChange(scope.text, { count: result.count });
  return ok(scope.text, result.text, { count: result.count });
}

function validateReplace(params: ParamValues): ParamValidationError[] {
  const options = parseOptions(params);
  if (options.find.length === 0) return [];
  if (options.find.length > MAX_FIND_LENGTH) return [{ name: 'find', messageKey: 'param.error.tooLong' }];

  try {
    buildExpression(options);
  } catch {
    return [{ name: 'find', messageKey: 'notice.invalidRegex' }];
  }

  if (targetForbidsNewlines(options.target) && /[\r\n]/u.test(options.replace)) {
    return [{ name: 'replace', messageKey: 'param.error.targetNewline' }];
  }
  return [];
}

export const replaceTextAction: TransformActionDefinition = {
  builtinId: BUILTIN_IDS.replaceText,
  labelKey: 'button.replaceText',
  titleKey: 'dialog.replaceTextTitle',
  descriptionKey: 'desc.replaceText',
  icon: 'replace-all',
  commandId: BUILTIN_IDS.replaceText,
  params: REPLACE_PARAMS,
  defaults: DEFAULT_REPLACE_PARAMS,
  scope: 'selection-or-document-body',
  protection: {},
  transform: replaceText,
  successNoticeKey: 'notice.replaceDone',
  validate: validateReplace,
  prefill: (ctx, scope): ParamValues => {
    const find = replacePrefillFind(ctx.editor, scope);
    return find ? { find } : {};
  },
};

import { BUILTIN_IDS } from './builtin-ids';
import {
  noChange,
  ok,
  type ParamSpec,
  type ParamValues,
  type TransformResult,
  type TransformScope,
} from './transform';
import type { TransformActionDefinition } from './run-transform';
import {
  convertQuotesText,
  DEFAULT_QUOTE_PROFILE_ID,
  QUOTE_PROFILES,
  STRAIGHT_QUOTE_SOURCE,
} from './quotes';
import { isAllowedRange, markdownAllowedRanges, type TextRange } from '../utils/replace-ranges';
import { documentTextForScope, rangesInScope } from '../utils/markdown-ranges';

export interface TypographyTextResult {
  text: string;
  count: number;
}

export type DashSpacing = 'spaces' | 'none';

const NEXT_TO_PUNCTUATION_BLOCKED = /[\s.,;:!?…)\]}"'»”’*_~=`|\\\-–—]/u;
const CLOSING_AFTER_DASH = /[\r\n»”’)\]}"']/u;
const OPENING_BEFORE_DASH = /[«„““‘([{]/u;

function isDigit(char: string): boolean {
  return char !== '' && /\p{N}/u.test(char);
}

function isLatin(char: string): boolean {
  return /^[A-Za-z]$/.test(char);
}

function protectedLatinPeriod(text: string, offset: number): boolean {
  const left = /[A-Za-z]+$/.exec(text.slice(Math.max(0, offset - 128), offset))?.[0] ?? '';
  const right = /^[A-Za-z]+/.exec(text.slice(offset + 1, offset + 129))?.[0] ?? '';
  // Lowercase continuations are ambiguous (domains, filenames, identifiers).
  // Only split before a capitalized word, excluding initials and known suffixes.
  return /^[a-z]/.test(right)
    || left.length === 1
    || /^(?:mr|mrs|ms|dr|prof|sr|jr|st|vs|etc)$/i.test(left)
    || /^(?:com|org|net|edu|gov|io|dev|app|co|uk|ru|de|fr|pdf|txt|md|js|ts|css|html|json|png|jpg|svg|zip)$/i.test(right);
}

function transformTypography(
  scope: TransformScope,
  transform: (text: string, ranges: readonly TextRange[]) => TypographyTextResult,
): TransformResult {
  const source = documentTextForScope(scope);
  const ranges = rangesInScope(markdownAllowedRanges(source), scope)
    .map(range => ({ from: range.from + scope.from, to: range.to + scope.from }));
  const result = transform(source, ranges);
  const suffixLength = source.length - scope.from - scope.text.length;
  return finish(scope, { text: result.text.slice(scope.from, result.text.length - suffixLength), count: result.count });
}

function replaceAllowed(
  text: string,
  expression: RegExp,
  replace: (match: RegExpExecArray, source: string) => string,
  allow: (
    match: RegExpExecArray,
    source: string,
    ranges: readonly TextRange[],
  ) => boolean,
  ranges: readonly TextRange[] = markdownAllowedRanges(text),
): TypographyTextResult {
  if (ranges.length === 0) return { text, count: 0 };

  expression.lastIndex = 0;
  let output = '';
  let last = 0;
  let count = 0;
  let match: RegExpExecArray | null;

  while ((match = expression.exec(text)) !== null) {
    if (match[0].length === 0) {
      expression.lastIndex += 1;
      continue;
    }
    if (!allow(match, text, ranges)) continue;

    const start = match.index;
    const end = start + match[0].length;
    const replacement = replace(match, text);
    if (replacement === match[0]) continue;

    output += text.slice(last, start) + replacement;
    last = end;
    count += 1;
  }

  if (count === 0) return { text, count: 0 };
  output += text.slice(last);
  return { text: output, count };
}

export function tabsToSpacesText(text: string, ranges: readonly TextRange[] = markdownAllowedRanges(text)): TypographyTextResult {
  return replaceAllowed(
    text,
    /\t+/g,
    () => ' ',
    (match, source, ranges) => {
      const start = match.index;
      const end = start + match[0].length;
      if (!isAllowedRange(ranges, start, end)) return false;
      const lineStart = source.lastIndexOf('\n', start - 1) + 1;
      // Keep indentation at the beginning of a line intact.
      return !/^[ \t]*$/.test(source.slice(lineStart, start));
    },
    ranges,
  );
}

export function spaceAfterPunctuationText(
  text: string,
  period = true,
  ranges: readonly TextRange[] = markdownAllowedRanges(text),
): TypographyTextResult {
  return replaceAllowed(
    text,
    /[!,;:?…]|\./g,
    match => `${match[0]} `,
    (match, source, ranges) => {
      const char = match[0];
      const start = match.index;
      const end = start + 1;
      if (!isAllowedRange(ranges, start, end)) return false;
      if (char === '.' && !period) return false;

      const prev = source[start - 1] ?? '';
      const next = source[end] ?? '';
      if (next === '' || NEXT_TO_PUNCTUATION_BLOCKED.test(next)) return false;
      if (isDigit(prev) && isDigit(next)) return false;

      if (char === '.') {
        if (prev === '.' || next === '.') return false;
        if (isLatin(prev) && isLatin(next) && protectedLatinPeriod(source, start)) return false;
      }
      return true;
    },
    ranges,
  );
}

export function spaceBeforePunctuationText(text: string, ranges: readonly TextRange[] = markdownAllowedRanges(text)): TypographyTextResult {
  return replaceAllowed(
    text,
    /(?<=\S)[ \t]+(?=[.,;:!?…»”’)\]])/g,
    () => '',
    (match, _source, ranges) => {
      const start = match.index;
      const end = start + match[0].length;
      return isAllowedRange(ranges, start, end + 1);
    },
    ranges,
  );
}

export function hyphenToEmDashText(text: string, ranges: readonly TextRange[] = markdownAllowedRanges(text)): TypographyTextResult {
  return replaceAllowed(
    text,
    /(?<=[ \t])-(?=[ \t])/g,
    () => '—',
    (match, source, allowed) => {
      if (!isAllowedRange(allowed, match.index, match.index + 1)) return false;
      const before = source.slice(0, match.index);
      const after = source.slice(match.index + 1);
      return !(/\p{N}[ \t]*$/u.test(before) && /^[ \t]*[+-]?\p{N}/u.test(after));
    },
    ranges,
  );
}

export function normalizeEmDashText(
  text: string,
  spacing: DashSpacing = 'spaces',
  ranges: readonly TextRange[] = markdownAllowedRanges(text),
): TypographyTextResult {
  if (ranges.length === 0) return { text, count: 0 };

  const expression = /[ \t]*—[ \t]*/g;
  let output = '';
  let last = 0;
  let count = 0;
  let match: RegExpExecArray | null;

  while ((match = expression.exec(text)) !== null) {
    let start = match.index;
    let end = start + match[0].length;
    const dashOffset = start + match[0].indexOf('—');
    const allowed = ranges.find(range => dashOffset >= range.from && dashOffset < range.to);
    if (!allowed) continue;
    start = Math.max(start, allowed.from);
    end = Math.min(end, allowed.to);

    let replacement = '—';
    if (spacing === 'spaces') {
      const lineStart = text.lastIndexOf('\n', dashOffset - 1) + 1;
      let beforeIndex = dashOffset - 1;
      while (beforeIndex >= lineStart && (text[beforeIndex] === ' ' || text[beforeIndex] === '\t')) {
        beforeIndex -= 1;
      }
      const onlyIndentBefore = beforeIndex < lineStart;
      const prevNonSpace = onlyIndentBefore ? '' : text[beforeIndex];
      const needBefore = !onlyIndentBefore && start === match.index && !OPENING_BEFORE_DASH.test(prevNonSpace);
      if (onlyIndentBefore) {
        replacement = `${text.slice(start, dashOffset)}—`;
      } else {
        replacement = `${needBefore ? ' ' : ''}—`;
      }
      const afterChar = text[end] ?? '';
      const needAfter = afterChar !== '' && !CLOSING_AFTER_DASH.test(afterChar);
      if (needAfter) replacement += ' ';
    }

    if (replacement === text.slice(start, end)) continue;
    output += text.slice(last, start) + replacement;
    last = end;
    count += 1;
  }

  if (count === 0) return { text, count: 0 };
  output += text.slice(last);
  return { text: output, count };
}

export function collapseSpacesText(text: string, ranges: readonly TextRange[] = markdownAllowedRanges(text)): TypographyTextResult {
  return replaceAllowed(
    text,
    /(?<=\S) {2,}(?=\S)/g,
    () => ' ',
    (match, _source, ranges) =>
      isAllowedRange(ranges, match.index, match.index + match[0].length),
    ranges,
  );
}

function asBoolean(params: ParamValues, name: string, fallback: boolean): boolean {
  const value = params[name];
  return typeof value === 'boolean' ? value : fallback;
}

function asDashSpacing(params: ParamValues, name: string, fallback: DashSpacing): DashSpacing {
  const value = params[name];
  return value === 'spaces' || value === 'none' ? value : fallback;
}

function finish(scope: TransformScope, result: TypographyTextResult): TransformResult {
  if (result.count === 0) return noChange(scope.text, { count: 0 });
  return ok(scope.text, result.text, { count: result.count });
}

const PERIOD_PARAM: ParamSpec = {
  name: 'period',
  type: 'boolean',
  labelKey: 'param.typography.period',
  descriptionKey: 'param.typography.periodHint',
  defaultValue: true,
};

const DASH_SPACING_PARAM: ParamSpec = {
  name: 'spacing',
  type: 'select',
  labelKey: 'param.typography.dashSpacing',
  descriptionKey: 'param.typography.dashSpacingHint',
  defaultValue: 'spaces',
  options: [
    { value: 'spaces', labelKey: 'param.typography.dashSpacing.spaces' },
    { value: 'none', labelKey: 'param.typography.dashSpacing.none' },
  ],
};

function quoteProfileOptions(): NonNullable<ParamSpec['options']> {
  return QUOTE_PROFILES.map(profile => ({
    value: profile.id,
    labelKey: profile.labelKey,
  }));
}

const QUOTE_FROM_PARAM: ParamSpec = {
  name: 'from',
  type: 'select',
  labelKey: 'param.typography.quoteFrom',
  descriptionKey: 'param.typography.quoteFromHint',
  defaultValue: STRAIGHT_QUOTE_SOURCE,
  options: [
    { value: STRAIGHT_QUOTE_SOURCE, labelKey: 'quoteProfile.straight' },
    ...quoteProfileOptions(),
  ],
};

const QUOTE_TO_PARAM: ParamSpec = {
  name: 'to',
  type: 'select',
  labelKey: 'param.typography.quoteTo',
  descriptionKey: 'param.typography.quoteToHint',
  defaultValue: DEFAULT_QUOTE_PROFILE_ID,
  options: quoteProfileOptions(),
};

function asQuoteSource(params: ParamValues, name: string): string {
  const value = params[name];
  return typeof value === 'string' && value !== '' ? value : STRAIGHT_QUOTE_SOURCE;
}

function asQuoteTarget(params: ParamValues, name: string): string {
  const value = params[name];
  return typeof value === 'string' && value !== '' ? value : DEFAULT_QUOTE_PROFILE_ID;
}

export const typographyTabsToSpacesAction: TransformActionDefinition = {
  builtinId: BUILTIN_IDS.typographyTabsToSpaces,
  labelKey: 'button.typographyTabsToSpaces',
  descriptionKey: 'desc.typographyTabsToSpaces',
  icon: 'indent-increase',
  commandId: BUILTIN_IDS.typographyTabsToSpaces,
  params: [],
  defaults: {},
  scope: 'selection-or-document-body',
  protection: {},
  transform: scope => transformTypography(scope, tabsToSpacesText),
};

export const typographySpaceAfterPunctuationAction: TransformActionDefinition = {
  builtinId: BUILTIN_IDS.typographySpaceAfterPunctuation,
  labelKey: 'button.typographySpaceAfterPunctuation',
  titleKey: 'dialog.typographySpaceAfterPunctuationTitle',
  descriptionKey: 'desc.typographySpaceAfterPunctuation',
  icon: 'redo-dot',
  commandId: BUILTIN_IDS.typographySpaceAfterPunctuation,
  params: [PERIOD_PARAM],
  defaults: { period: true },
  scope: 'selection-or-document-body',
  protection: {},
  transform: (scope, params) => transformTypography(scope,
    (text, ranges) => spaceAfterPunctuationText(text, asBoolean(params, 'period', true), ranges)),
};

export const typographySpaceBeforePunctuationAction: TransformActionDefinition = {
  builtinId: BUILTIN_IDS.typographySpaceBeforePunctuation,
  labelKey: 'button.typographySpaceBeforePunctuation',
  descriptionKey: 'desc.typographySpaceBeforePunctuation',
  icon: 'square-x',
  commandId: BUILTIN_IDS.typographySpaceBeforePunctuation,
  params: [],
  defaults: {},
  scope: 'selection-or-document-body',
  protection: {},
  transform: scope => transformTypography(scope, spaceBeforePunctuationText),
};

export const typographyHyphenToEmDashAction: TransformActionDefinition = {
  builtinId: BUILTIN_IDS.typographyHyphenToEmDash,
  labelKey: 'button.typographyHyphenToEmDash',
  descriptionKey: 'desc.typographyHyphenToEmDash',
  icon: 'minus',
  commandId: BUILTIN_IDS.typographyHyphenToEmDash,
  params: [],
  defaults: {},
  scope: 'selection-or-document-body',
  protection: {},
  transform: scope => transformTypography(scope, hyphenToEmDashText),
};

export const typographyNormalizeEmDashAction: TransformActionDefinition = {
  builtinId: BUILTIN_IDS.typographyNormalizeEmDash,
  labelKey: 'button.typographyNormalizeEmDash',
  titleKey: 'dialog.typographyNormalizeEmDashTitle',
  descriptionKey: 'desc.typographyNormalizeEmDash',
  icon: 'minus',
  commandId: BUILTIN_IDS.typographyNormalizeEmDash,
  params: [DASH_SPACING_PARAM],
  defaults: { spacing: 'spaces' },
  scope: 'selection-or-document-body',
  protection: {},
  transform: (scope, params) => transformTypography(scope,
    (text, ranges) => normalizeEmDashText(text, asDashSpacing(params, 'spacing', 'spaces'), ranges)),
};

export const typographyCollapseSpacesAction: TransformActionDefinition = {
  builtinId: BUILTIN_IDS.typographyCollapseSpaces,
  labelKey: 'button.typographyCollapseSpaces',
  descriptionKey: 'desc.typographyCollapseSpaces',
  icon: 'combine',
  commandId: BUILTIN_IDS.typographyCollapseSpaces,
  params: [],
  defaults: {},
  scope: 'selection-or-document-body',
  protection: {},
  transform: scope => transformTypography(scope, collapseSpacesText),
};

export const typographyQuotesAction: TransformActionDefinition = {
  builtinId: BUILTIN_IDS.typographyQuotes,
  labelKey: 'button.typographyQuotes',
  titleKey: 'dialog.typographyQuotesTitle',
  descriptionKey: 'desc.typographyQuotes',
  icon: 'quote',
  commandId: BUILTIN_IDS.typographyQuotes,
  params: [QUOTE_FROM_PARAM, QUOTE_TO_PARAM],
  defaults: {
    from: STRAIGHT_QUOTE_SOURCE,
    to: DEFAULT_QUOTE_PROFILE_ID,
  },
  scope: 'selection-or-document-body',
  protection: {},
  transform: (scope, params) => transformTypography(scope,
    (text, ranges) => convertQuotesText(text, asQuoteSource(params, 'from'), asQuoteTarget(params, 'to'), ranges)),
};

export const TYPOGRAPHY_ACTIONS: readonly TransformActionDefinition[] = [
  typographyTabsToSpacesAction,
  typographySpaceAfterPunctuationAction,
  typographySpaceBeforePunctuationAction,
  typographyHyphenToEmDashAction,
  typographyNormalizeEmDashAction,
  typographyCollapseSpacesAction,
  typographyQuotesAction,
];

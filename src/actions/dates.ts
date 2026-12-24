import { BUILTIN_IDS } from './builtin-ids';
import {
  DEFAULT_PROTECTION,
  fail,
  noChange,
  noMatches,
  ok,
  type ParamValues,
  type ProtectionOptions,
  type TransformResult,
  type TransformScope,
} from './transform';
import type { TransformActionDefinition } from './run-transform';
import { collectProtectedRanges, documentTextForScope, mapUnprotected, rangesInScope } from '../utils/markdown-ranges';
import { calloutAllowedRanges, isAllowedRange, tableAllowedRanges } from '../utils/replace-ranges';

export const DATE_FORMATS = [
  'yyyy-MM-dd',
  'yyyy.MM.dd',
  'yyyy/MM/dd',
  'dd.MM.yyyy',
  'dd-MM-yyyy',
  'dd/MM/yyyy',
] as const;

export type DateFormat = (typeof DATE_FORMATS)[number];
export type DatesTarget = 'all' | 'tables' | 'callouts';

export interface NormalizeDatesParams {
  target: DatesTarget;
  format: DateFormat;
}

const DATE_TOKEN = /\b(\d{1,4})([-./])(\d{1,4})\2(\d{1,4})\b/g;
const DATE_PARTS = /^(\d{1,4})([-./])(\d{1,4})\2(\d{1,4})$/;
const DEFAULT_FORMAT: DateFormat = 'yyyy-MM-dd';
const DEFAULT_TARGET: DatesTarget = 'all';

const ALL_PROTECTION: ProtectionOptions = {
  ...DEFAULT_PROTECTION,
  tableRows: false,
};

function isDateFormat(value: unknown): value is DateFormat {
  return typeof value === 'string' && (DATE_FORMATS as readonly string[]).includes(value);
}

function isDatesTarget(value: unknown): value is DatesTarget {
  return value === 'all' || value === 'tables' || value === 'callouts';
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function validDate(year: number, month: number, day: number): boolean {
  if (year < 1000 || year > 9999) return false;
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

function formatDate(year: number, month: number, day: number, format: DateFormat): string {
  const y = String(year).padStart(4, '0');
  const m = pad2(month);
  const d = pad2(day);
  if (format === 'yyyy-MM-dd') return `${y}-${m}-${d}`;
  if (format === 'yyyy.MM.dd') return `${y}.${m}.${d}`;
  if (format === 'yyyy/MM/dd') return `${y}/${m}/${d}`;
  if (format === 'dd.MM.yyyy') return `${d}.${m}.${y}`;
  if (format === 'dd-MM-yyyy') return `${d}-${m}-${y}`;
  return `${d}/${m}/${y}`;
}

function formatDateToken(match: string, format: DateFormat): string {
  const parts = DATE_PARTS.exec(match);
  if (!parts) return match;

  let year: number;
  let month: number;
  let day: number;

  if (parts[1].length === 4) {
    year = Number(parts[1]);
    month = Number(parts[3]);
    day = Number(parts[4]);
  } else if (parts[4].length === 4) {
    day = Number(parts[1]);
    month = Number(parts[3]);
    year = Number(parts[4]);
  } else {
    return match;
  }

  if (!validDate(year, month, day)) return match;
  return formatDate(year, month, day, format);
}

export function normalizeDatesText(
  scope: TransformScope,
  params: ParamValues,
): TransformResult {
  const format = isDateFormat(params.format) ? params.format : DEFAULT_FORMAT;
  if (params.format !== undefined && !isDateFormat(params.format)) {
    return fail('invalid-params', 'notice.invalidParams');
  }

  const target = isDatesTarget(params.target) ? params.target : DEFAULT_TARGET;
  if (scope.text.length === 0) return noMatches(scope.text);

  const fullText = documentTextForScope(scope);
  const allowed = target === 'all'
    ? [{ from: 0, to: scope.text.length }]
    : rangesInScope(target === 'tables' ? tableAllowedRanges(fullText) : calloutAllowedRanges(fullText), scope);
  let matches = 0;
  let replacements = 0;
  const text = mapUnprotected(scope.text, collectProtectedRanges(scope, ALL_PROTECTION), (chunk, start) =>
    chunk.replace(DATE_TOKEN, (match: string, _first: string, _separator: string, _second: string, _third: string, offset: number) => {
      if (!isAllowedRange(allowed, start + offset, start + offset + match.length)) return match;
      matches += 1;
      const formatted = formatDateToken(match, format);
      if (formatted !== match) replacements += 1;
      return formatted;
    }));
  if (matches === 0) return noMatches(scope.text, { count: 0 });
  if (replacements === 0) return noChange(scope.text, { count: 0 });
  return ok(scope.text, text, { count: replacements });
}

export const normalizeDatesAction: TransformActionDefinition = {
  builtinId: BUILTIN_IDS.normalizeDates,
  labelKey: 'button.normalizeDates',
  titleKey: 'dialog.normalizeDatesTitle',
  descriptionKey: 'desc.normalizeDates',
  icon: 'calendar-clock',
  commandId: 'normalize-dates',
  params: [
    {
      name: 'target',
      type: 'select',
      labelKey: 'param.dateTarget',
      defaultValue: DEFAULT_TARGET,
      options: [
        { value: 'all', labelKey: 'param.dateTarget.all' },
        { value: 'tables', labelKey: 'param.dateTarget.tables' },
        { value: 'callouts', labelKey: 'param.dateTarget.callouts' },
      ],
    },
    {
      name: 'format',
      type: 'select',
      labelKey: 'param.format',
      descriptionKey: 'param.formatHint',
      defaultValue: DEFAULT_FORMAT,
      options: DATE_FORMATS.map(value => ({ value, label: value })),
    },
  ],
  defaults: { target: DEFAULT_TARGET, format: DEFAULT_FORMAT },
  scope: 'selection-or-document-body',
  protection: ALL_PROTECTION,
  transform: normalizeDatesText,
  successNoticeKey: 'notice.normalizeDatesDone',
  emptyScopeNoticeKey: 'notice.textRequired',
};

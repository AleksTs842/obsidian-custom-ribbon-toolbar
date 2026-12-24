import type { I18nKey } from '../i18n';

export type TransformErrorCode =
  | 'operation-failed'
  | 'invalid-params'
  | 'invalid-regex'
  | 'regex-timeout'
  | 'worker-unavailable'
  | 'cancelled'
  | 'output-too-large'
  | 'input-too-large'
  | 'selection-required'
  | 'unsupported-content'
  | 'empty-result';

export type EmptyReason = 'no-matches' | 'no-changes';

export interface TransformError {
  code: TransformErrorCode;
  messageKey: I18nKey;
  stepId?: string;
}

export interface TransformStats {
  count: number;
  removedLines?: number;
  addedLines?: number;
  links?: number;
  skipped?: number;
  tags?: number;
}

export interface TransformResult {
  ok: boolean;
  text: string;
  changed: boolean;
  stats: TransformStats;
  emptyReason?: EmptyReason;
  error?: TransformError;
}

export interface TransformScope {
  kind: 'selection' | 'block' | 'document-body';
  fullText: string;
  from: number;
  to: number;
  text: string;
}

export type ScopePolicy =
  | 'selection'
  | 'selection-or-block'
  | 'selection-or-document-body';

export type ParamValues = Record<string, string | number | boolean>;

export type ParamType = 'text' | 'textarea' | 'integer' | 'boolean' | 'select';

export interface ParamOption {
  value: string;
  label?: string;
  labelKey?: I18nKey;
}

export interface ParamSpec {
  name: string;
  type: ParamType;
  labelKey: I18nKey;
  descriptionKey?: I18nKey;
  /** Dynamic hint that depends on the value of another parameter. */
  descriptionByValue?: {
    name: string;
    values: Record<string, I18nKey>;
  };
  defaultValue: string | number | boolean;
  required?: boolean;
  min?: number;
  max?: number;
  maxLength?: number;
  options?: ParamOption[];
  placeholderKey?: I18nKey;
  /** Disallow \n and \r in the value. */
  forbidNewlines?: boolean;
  /** Do not treat a whitespace-only value as empty. */
  allowWhitespace?: boolean;
  /** Show the field when every specified parameter condition matches. */
  visibleWhen?: { name: string; equals: string } | Array<{ name: string; equals: string }>;
  /** Treat the field as required only when the select `name` has value `equals`. */
  requiredWhen?: { name: string; equals: string };
}

export interface ParamValidationError {
  name: string;
  messageKey: I18nKey;
}

export type TransformFn = (
  scope: TransformScope,
  params: ParamValues,
  signal?: AbortSignal,
) => TransformResult | Promise<TransformResult>;

export const MAX_INPUT_LENGTH = 500_000;
export const MAX_REGEX_INPUT_LENGTH = 200_000;
export const MAX_OUTPUT_LENGTH = 500_000;

export interface ProtectionOptions {
  frontmatter?: boolean;
  /** Protect block code, including fenced and indented blocks. */
  fencedCode?: boolean;
  inlineCode?: boolean;
  math?: boolean;
  comments?: boolean;
  links?: boolean;
  tableRows?: boolean;
}

export const DEFAULT_PROTECTION: Required<ProtectionOptions> = {
  frontmatter: true,
  fencedCode: true,
  inlineCode: true,
  math: true,
  comments: true,
  links: true,
  tableRows: true,
};

function normalizeStats(stats?: Partial<TransformStats>): TransformStats {
  return {
    ...stats,
    count: stats?.count ?? 0,
  };
}

export function ok(
  input: string,
  text: string,
  stats?: Partial<TransformStats>,
): TransformResult {
  return {
    ok: true,
    text,
    changed: text !== input,
    stats: normalizeStats(stats),
  };
}

export function noChange(
  input: string,
  stats?: Partial<TransformStats>,
  emptyReason: EmptyReason = 'no-changes',
): TransformResult {
  return {
    ok: true,
    text: input,
    changed: false,
    stats: normalizeStats(stats),
    emptyReason,
  };
}

export function noMatches(
  input: string,
  stats?: Partial<TransformStats>,
): TransformResult {
  return noChange(input, stats, 'no-matches');
}

export function fail(
  code: TransformErrorCode,
  messageKey: I18nKey,
  stepId?: string,
): TransformResult {
  return {
    ok: false,
    text: '',
    changed: false,
    stats: { count: 0 },
    error: stepId ? { code, messageKey, stepId } : { code, messageKey },
  };
}

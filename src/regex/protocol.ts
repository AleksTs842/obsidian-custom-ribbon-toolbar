import { fail, type TransformResult } from '../actions/transform';

export const REGEX_TIMEOUT_MS = 2000;
export const MAX_REGEX_PATTERN_LENGTH = 1024;
export const MAX_REGEX_MATCHES = 50_000;
export const MAX_REGEX_CAPTURE_LENGTH = 2_000_000;

export interface RegexRequest {
  pattern: string;
  flags: string;
  texts: string[];
}

/** Omit RegExpExecArray.input: repeating the source per match can exhaust memory. */
export interface RegexMatch {
  index: number;
  captures: (string | undefined)[];
  groups?: Record<string, string | undefined>;
}

export type RegexFailure =
  | 'invalid-regex'
  | 'input-too-large'
  | 'output-too-large'
  | 'regex-timeout'
  | 'worker-unavailable'
  | 'cancelled';

export type RegexResponse =
  | { ok: true; matches: RegexMatch[][] }
  | { ok: false; error: RegexFailure };

export function regexFailure(error: RegexFailure): TransformResult {
  switch (error) {
    case 'invalid-regex': return fail(error, 'notice.invalidRegex');
    case 'input-too-large': return fail(error, 'notice.inputTooLarge');
    case 'output-too-large': return fail(error, 'notice.outputTooLarge');
    case 'regex-timeout': return fail(error, 'notice.regexTimeout');
    case 'worker-unavailable': return fail(error, 'notice.regexUnavailable');
    case 'cancelled': return fail(error, 'notice.editCancelled');
  }
}

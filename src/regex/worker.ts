import { MAX_REGEX_INPUT_LENGTH } from '../actions/transform';
import {
  MAX_REGEX_CAPTURE_LENGTH,
  MAX_REGEX_MATCHES,
  MAX_REGEX_PATTERN_LENGTH,
  type RegexMatch,
  type RegexRequest,
  type RegexResponse,
} from './protocol';

function scan(request: RegexRequest): RegexResponse {
  if (
    request.pattern.length > MAX_REGEX_PATTERN_LENGTH
    || request.texts.reduce((sum, text) => sum + text.length, 0) > MAX_REGEX_INPUT_LENGTH
  ) return { ok: false, error: 'input-too-large' };

  let expression: RegExp;
  try {
    expression = new RegExp(request.pattern, request.flags);
  } catch {
    return { ok: false, error: 'invalid-regex' };
  }
  if (!expression.global) return { ok: false, error: 'invalid-regex' };

  const matches: RegexMatch[][] = [];
  let count = 0;
  let captureLength = 0;
  for (const text of request.texts) {
    expression.lastIndex = 0;
    const chunk: RegexMatch[] = [];
    let match: RegExpExecArray | null;
    while ((match = expression.exec(text)) !== null) {
      count += 1;
      captureLength += 32;
      for (const capture of match) captureLength += 16 + (capture?.length ?? 0);
      for (const [name, capture] of Object.entries(match.groups ?? {})) {
        captureLength += 16 + name.length + (capture?.length ?? 0);
      }
      if (count > MAX_REGEX_MATCHES || captureLength > MAX_REGEX_CAPTURE_LENGTH) {
        return { ok: false, error: 'output-too-large' };
      }
      chunk.push({ index: match.index, captures: [...match], groups: match.groups });
      if (match[0].length === 0) {
        if (expression.lastIndex >= text.length) break;
        expression.lastIndex += expression.unicode
          && (text.codePointAt(expression.lastIndex) ?? 0) > 0xFFFF ? 2 : 1;
      }
    }
    matches.push(chunk);
  }
  return { ok: true, matches };
}

self.onmessage = (event: MessageEvent<RegexRequest>): void => {
  self.postMessage(scan(event.data));
};

import { codeLineFlags } from './markdown';
import { stripBlockquotePrefix } from './blockquote';

export interface CalloutRange {
  startLine: number;
  endLine: number;
}

const CALLOUT_START = /^[ \t]*(?:>[ \t]*)+\[![^\]]+\]/i;
const BLOCKQUOTE_LINE = /^[ \t]*(?:>[ \t]*)+/;

/** Find contiguous blockquote ranges that start with a callout marker. */
export function findCalloutRanges(lines: readonly string[]): CalloutRange[] {
  const ranges: CalloutRange[] = [];
  const inCode = codeLineFlags(lines.map(stripBlockquotePrefix));
  let index = 0;

  while (index < lines.length) {
    if (inCode[index] || !CALLOUT_START.test(lines[index])) {
      index += 1;
      continue;
    }

    const startLine = index;
    let endLine = index;
    while (endLine + 1 < lines.length && BLOCKQUOTE_LINE.test(lines[endLine + 1])) {
      endLine += 1;
    }

    ranges.push({ startLine, endLine });
    index = endLine + 1;
  }

  return ranges;
}

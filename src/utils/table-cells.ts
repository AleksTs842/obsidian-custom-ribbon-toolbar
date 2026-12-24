export interface LineRange {
  from: number;
  to: number;
}

function isEscaped(text: string, index: number): boolean {
  let count = 0;
  for (let cursor = index - 1; cursor >= 0 && text[cursor] === '\\'; cursor -= 1) {
    count += 1;
  }
  return count % 2 === 1;
}

/** Ranges of table cell contents, excluding structural pipes and empty padding. */
export function tableCellRanges(line: string): LineRange[] {
  const ranges: LineRange[] = [];
  let start = 0;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];

    if (char === '\\') {
      index += 1;
      continue;
    }

    if (char === '[' && line[index + 1] === '[') {
      const end = line.indexOf(']]', index + 2);
      if (end >= 0) {
        index = end + 1;
        continue;
      }
    }

    if (char === '`') {
      const fenceMatch = /^`+/.exec(line.slice(index));
      const fence = fenceMatch?.[0] ?? '`';
      const end = line.indexOf(fence, index + fence.length);
      if (end >= 0) {
        index = end + fence.length - 1;
        continue;
      }
    }

    if (char === '|' && !isEscaped(line, index)) {
      ranges.push({ from: start, to: index });
      start = index + 1;
    }
  }

  ranges.push({ from: start, to: line.length });
  return ranges.filter(range =>
    range.to > range.from && line.slice(range.from, range.to).trim() !== '');
}

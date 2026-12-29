export interface MarkdownLinkRange {
  from: number;
  to: number;
  labelFrom: number;
  labelTo: number;
  image: boolean;
}

/** Locate complete link syntax, including nested brackets, destinations and titles. */
export function markdownLinkRanges(text: string, mode: 'all' | 'inline' = 'all'): MarkdownLinkRange[] {
  const ranges: MarkdownLinkRange[] = [];
  const references = new Set<string>();
  const normalize = (label: string): string => label.trim().replace(/\s+/g, ' ').toLowerCase();
  if (mode === 'all') {
    for (const match of text.matchAll(/^[ \t]{0,3}\[([^\]\n]+)\]:[^\n]*/gm)) {
      references.add(normalize(match[1]));
      ranges.push({ from: match.index, to: match.index + match[0].length, labelFrom: match.index, labelTo: match.index, image: false });
    }
  }
  const stack: number[] = [];
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '\\') { index += 1; continue; }
    if (char === '[') { stack.push(index); continue; }
    if (char !== ']' || !stack.length) continue;
    const open = stack.pop()!;
    // Wiki links are handled separately; don't interpret their inner brackets.
    if (text[open - 1] === '[' || text[index + 1] === ']') continue;
    let end = index + 1;
    if (text[end] === '(') {
      let depth = 1;
      let quote = '';
      let angle = false;
      let cursor = end + 1;
      for (; cursor < text.length; cursor += 1) {
        const current = text[cursor];
        if (current === '\\') { cursor += 1; continue; }
        if (quote) { if (current === quote) quote = ''; continue; }
        if (angle) { if (current === '>') angle = false; continue; }
        if (current === '<') { angle = true; continue; }
        if ((current === '"' || current === "'") && /\s/.test(text[cursor - 1])) { quote = current; continue; }
        if (current === '(') depth += 1;
        if (current === ')' && --depth === 0) break;
      }
      if (depth !== 0) continue;
      end = cursor + 1;
    } else if (mode === 'inline') {
      continue;
    } else if (text[end] === '[') {
      const close = text.indexOf(']', end + 1);
      if (close < 0 || text.slice(end + 1, close).includes('\n')) continue;
      end = close + 1;
    } else if (!references.has(normalize(text.slice(open + 1, index)))) {
      continue;
    }
    const image = open > 0 && text[open - 1] === '!' && text[open - 2] !== '\\';
    ranges.push({ from: image ? open - 1 : open, to: end, labelFrom: open + 1, labelTo: index, image });
    index = end - 1;
  }
  return ranges.sort((left, right) => left.from - right.from);
}

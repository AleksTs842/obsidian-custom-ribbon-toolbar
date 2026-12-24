export interface HeadingLine {
  line: number;
  level: number;
  text: string;
}

const ATX_HEADING = /^\s{0,3}(#{1,6})[ \t]+(.*)$/;
const BLOCKQUOTE_LINE = /^\s{0,3}>/;

function headingText(raw: string): string {
  return raw.replace(/[ \t]+#+[ \t]*$/, '').trim();
}

/** Collect ATX headings outside fenced code blocks and blockquotes. */
export function headingLines(lines: readonly string[]): HeadingLine[] {
  const inCode = codeLineFlags(lines);
  const headings: HeadingLine[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    if (inCode[index]) continue;
    const line = lines[index];
    if (BLOCKQUOTE_LINE.test(line)) continue;
    const match = line.match(ATX_HEADING);
    if (!match) continue;
    const text = headingText(match[2]);
    if (!text) continue;
    headings.push({ line: index, level: match[1].length, text });
  }
  return headings;
}

/** Mark every line that belongs to a fenced code block, including its fences. */
export function codeLineFlags(lines: readonly string[]): boolean[] {
  const flags: boolean[] = [];
  let marker: string | null = null;
  let markerLength = 0;
  for (const line of lines) {
    const open = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (!marker) {
      if (open) {
        marker = open[1][0];
        markerLength = open[1].length;
        flags.push(true);
      } else {
        flags.push(false);
      }
      continue;
    }
    const close = line.match(/^\s{0,3}(`{3,}|~{3,})\s*$/);
    if (close && close[1][0] === marker && close[1].length >= markerLength) {
      marker = null;
      markerLength = 0;
    }
    flags.push(true);
  }
  return flags;
}

export interface BlockquoteParts {
  prefix: string;
  content: string;
}

/**
 * Split a line into a leading blockquote prefix and its content.
 * `> > text` becomes prefix `> > ` and content `text`.
 */
export function splitBlockquotePrefix(line: string): BlockquoteParts {
  let index = 0;
  while (index < line.length && (line[index] === ' ' || line[index] === '\t')) {
    index += 1;
  }

  let hasQuote = false;
  while (index < line.length && line[index] === '>') {
    hasQuote = true;
    index += 1;
    while (index < line.length && (line[index] === ' ' || line[index] === '\t')) {
      index += 1;
    }
  }

  if (!hasQuote) return { prefix: '', content: line };
  return { prefix: line.slice(0, index), content: line.slice(index) };
}

export function stripBlockquotePrefix(line: string): string {
  return splitBlockquotePrefix(line).content;
}

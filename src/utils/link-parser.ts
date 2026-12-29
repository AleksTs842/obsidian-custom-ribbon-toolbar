export const EXTERNAL_DESTINATION = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/iu;

export interface ParsedDestination {
  destination: string;
  end: number;
  hasTitle: boolean;
  destinationFrom: number;
  destinationTo: number;
  titleRaw: string;
  angleWrapped: boolean;
}

export function isEscaped(text: string, index: number): boolean {
  let count = 0;
  for (let cursor = index - 1; cursor >= 0 && text[cursor] === '\\'; cursor -= 1) {
    count += 1;
  }
  return count % 2 === 1;
}

export function decodePercent(value: string): string {
  if (!value.includes('%')) return value;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function parseDestination(text: string, openParen: number): ParsedDestination | null {
  let index = openParen + 1;
  while (index < text.length && /\s/u.test(text[index])) index += 1;

  let destinationFrom = index;
  let destinationTo = index;
  let destination = '';
  let angleWrapped = false;
  if (text[index] === '<') {
    angleWrapped = true;
    index += 1;
    destinationFrom = index;
    destinationTo = index;
    let closed = false;
    while (index < text.length) {
      const char = text[index];
      if (char === '\\' && index + 1 < text.length) {
        destination += text[index + 1];
        index += 2;
        continue;
      }
      if (char === '>') {
        destinationTo = index;
        index += 1;
        closed = true;
        break;
      }
      if (char === '\n') return null;
      destination += char;
      index += 1;
    }
    if (!closed) return null;
  } else {
    let depth = 0;
    while (index < text.length) {
      const char = text[index];
      if (char === '\\' && index + 1 < text.length) {
        destination += text[index + 1];
        index += 2;
        continue;
      }
      if (char === '(') {
        depth += 1;
        destination += char;
        index += 1;
        continue;
      }
      if (char === ')') {
        if (depth === 0) break;
        depth -= 1;
        destination += char;
        index += 1;
        continue;
      }
      if (/\s/u.test(char)) break;
      destination += char;
      index += 1;
    }
    if (depth !== 0) return null;
    destinationTo = index;
  }

  const beforeTitle = index;
  while (index < text.length && /\s/u.test(text[index])) index += 1;
  let hasTitle = false;
  let titleRaw = '';
  if (index > beforeTitle && (text[index] === '"' || text[index] === "'" || text[index] === '(')) {
    const opener = text[index];
    const closer = opener === '(' ? ')' : opener;
    index += 1;
    let closed = false;
    while (index < text.length) {
      const char = text[index];
      if (char === '\\') {
        index += 2;
        continue;
      }
      if (char === closer) {
        index += 1;
        closed = true;
        break;
      }
      index += 1;
    }
    if (!closed) return null;
    hasTitle = true;
    while (index < text.length && /\s/u.test(text[index])) index += 1;
    titleRaw = text.slice(beforeTitle, index);
  }

  if (text[index] !== ')') return null;
  return {
    destination,
    end: index + 1,
    hasTitle,
    destinationFrom,
    destinationTo,
    titleRaw,
    angleWrapped,
  };
}

export function replaceMarkdownLabel(
  raw: string,
  labelFrom: number,
  labelTo: number,
  text: string,
): string {
  return raw.slice(0, labelFrom) + text + raw.slice(labelTo);
}

export function replaceMarkdownDestination(
  raw: string,
  destinationFrom: number,
  destinationTo: number,
  destination: string,
): string {
  return raw.slice(0, destinationFrom) + destination + raw.slice(destinationTo);
}

function unescapeWiki(value: string): string {
  return value.replace(/\\\|/gu, '|').replace(/\\\\/gu, '\\');
}

export function splitWikiContent(
  content: string,
  inTable: boolean,
): { target: string; alias: string | null } {
  let bar = -1;
  if (inTable) {
    // In a table the separator is written as `\|` so it does not split the cell.
    bar = content.indexOf('|');
  } else {
    for (let index = 0; index < content.length; index += 1) {
      if (content[index] === '\\') {
        index += 1;
        continue;
      }
      if (content[index] === '|') {
        bar = index;
        break;
      }
    }
  }
  const rawTarget = bar >= 0 ? content.slice(0, bar) : content;
  const targetRaw = inTable ? rawTarget.replace(/\\$/u, '') : rawTarget;
  const aliasRaw = bar >= 0 ? content.slice(bar + 1) : null;
  return {
    target: unescapeWiki(targetRaw),
    alias: aliasRaw === null ? null : unescapeWiki(aliasRaw),
  };
}

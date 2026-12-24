import type { I18nKey } from '../i18n';
import { markdownAllowedRanges, type TextRange } from '../utils/replace-ranges';

export interface QuoteLevel {
  open: string;
  close: string;
  innerSpace?: string;
}

export interface QuoteProfile {
  id: string;
  labelKey: I18nKey;
  levels: readonly QuoteLevel[];
  apostrophe: string;
}

export interface QuoteConversionResult {
  text: string;
  count: number;
}

export const STRAIGHT_QUOTE_SOURCE = 'straight';
export const DEFAULT_QUOTE_PROFILE_ID = 'guillemets';

const NBSP = '\u00A0';
const NNBSP = '\u202F';

/**
 * Six base quote styles plus locale variants that only differ in spacing or
 * the order of nesting levels.
 */
export const QUOTE_PROFILES: readonly QuoteProfile[] = [
  {
    id: 'guillemets',
    labelKey: 'quoteProfile.guillemets',
    levels: [
      { open: '«', close: '»' },
      { open: '„', close: '“' },
    ],
    apostrophe: '’',
  },
  {
    id: 'fr-FR',
    labelKey: 'quoteProfile.frFR',
    levels: [
      { open: '«', close: '»', innerSpace: NBSP },
      { open: '“', close: '”' },
    ],
    apostrophe: '’',
  },
  {
    id: 'fr-CH',
    labelKey: 'quoteProfile.frCH',
    levels: [
      { open: '«', close: '»', innerSpace: NNBSP },
      { open: '“', close: '”' },
    ],
    apostrophe: '’',
  },
  {
    id: 'de-DE',
    labelKey: 'quoteProfile.deDE',
    levels: [
      { open: '„', close: '“' },
      { open: '‚', close: '‘' },
    ],
    apostrophe: '’',
  },
  {
    id: 'de-CH',
    labelKey: 'quoteProfile.deCH',
    levels: [
      { open: '«', close: '»' },
      { open: '‹', close: '›' },
    ],
    apostrophe: '’',
  },
  {
    id: 'guillemets-in',
    labelKey: 'quoteProfile.guillemetsIn',
    levels: [
      { open: '»', close: '«' },
      { open: '›', close: '‹' },
    ],
    apostrophe: '’',
  },
  {
    id: 'central',
    labelKey: 'quoteProfile.central',
    levels: [
      { open: '„', close: '”' },
      { open: '«', close: '»' },
    ],
    apostrophe: '’',
  },
  {
    id: 'en-US',
    labelKey: 'quoteProfile.enUS',
    levels: [
      { open: '“', close: '”' },
      { open: '‘', close: '’' },
    ],
    apostrophe: '’',
  },
  {
    id: 'en-GB',
    labelKey: 'quoteProfile.enGB',
    levels: [
      { open: '‘', close: '’' },
      { open: '“', close: '”' },
    ],
    apostrophe: '’',
  },
  {
    id: 'scandinavian',
    labelKey: 'quoteProfile.scandinavian',
    levels: [
      { open: '”', close: '”' },
      { open: '’', close: '’' },
    ],
    apostrophe: '’',
  },
];

const PROFILE_MAP = new Map<string, QuoteProfile>(
  QUOTE_PROFILES.map(profile => [profile.id, profile]),
);

export function getQuoteProfile(id: string): QuoteProfile | undefined {
  return PROFILE_MAP.get(id);
}

function isWordChar(char: string): boolean {
  return char !== '' && /[\p{L}\p{N}]/u.test(char);
}

function isLetter(char: string): boolean {
  return char !== '' && /\p{L}/u.test(char);
}

function isDigit(char: string): boolean {
  return char !== '' && /\p{N}/u.test(char);
}

function isHorizontalSpace(char: string): boolean {
  return char === ' ' || char === '\t' || char === '\u00A0' || char === '\u202F';
}

function isBlankLineAfter(text: string, newlineIndex: number): boolean {
  let index = newlineIndex + 1;
  while (
    index < text.length
    && (text[index] === ' ' || text[index] === '\t' || text[index] === '\r')
  ) {
    index += 1;
  }
  return index >= text.length || text[index] === '\n';
}

function allowedAt(ranges: readonly TextRange[], offset: number): boolean {
  return ranges.some(range => offset >= range.from && offset < range.to);
}

function looksOpeningBefore(prev: string): boolean {
  return prev === ''
    || /\s/u.test(prev)
    || /[([{<«„“‘—–\-:;,]/u.test(prev);
}

function looksClosingAfter(next: string): boolean {
  return next === ''
    || /\s/u.test(next)
    || /[.,;:!?…)\]}"'»”’*_~=\-–—]/u.test(next);
}

function isParagraphEnd(text: string, newlineIndex: number): boolean {
  let next = newlineIndex + 1;
  while (
    next < text.length
    && (text[next] === ' ' || text[next] === '\t' || text[next] === '\r')
  ) {
    next += 1;
  }
  return next >= text.length || text[next] === '\n';
}

const ELISION_WORDS = new Set([
  'tis',
  'twas',
  'em',
  'cause',
  'cos',
  'bout',
  'round',
  'til',
  'till',
  'n',
]);

/** Leading elisions such as 'Tis, 'em, 'cause, rock 'n' roll, and '90s. */
function isElisionApostropheAt(
  text: string,
  index: number,
  glyph = text[index],
): boolean {
  if (text[index] !== glyph) return false;
  const prev = text[index - 1] ?? '';
  const next = text[index + 1] ?? '';

  if (!isWordChar(prev) && isDigit(next)) return true;

  if (!isWordChar(prev)) {
    let end = index + 1;
    while (end < text.length && /[A-Za-z]/u.test(text[end])) end += 1;
    const word = text.slice(index + 1, end).toLowerCase();
    if (word !== '' && ELISION_WORDS.has(word) && !isLetter(text[end] ?? '')) {
      return true;
    }
  }

  if (
    isWordChar(prev)
    && !isWordChar(next)
    && index >= 2
    && text[index - 2] === glyph
    && (text[index - 1] ?? '').toLowerCase() === 'n'
  ) {
    return true;
  }
  return false;
}

function findNextStraightSingle(
  text: string,
  ranges: readonly TextRange[],
  from: number,
): number | null {
  for (let index = from + 1; index < text.length; index += 1) {
    const char = text[index];
    if (char === '\n' && isParagraphEnd(text, index)) return null;
    if (char !== "'" || !allowedAt(ranges, index)) continue;
    if (numericPrimeKind(text, index) === 'single') continue;
    if (isElisionApostropheAt(text, index, "'")) continue;
    return index;
  }
  return null;
}

function hasClosingSingleAhead(
  text: string,
  ranges: readonly TextRange[],
  from: number,
): boolean {
  return findNextStraightSingle(text, ranges, from) !== null;
}

interface QuoteToken {
  start: number;
  kind: 'open' | 'close' | 'apostrophe' | 'prime';
  matched: boolean;
  sourceGlyph: string;
  pair?: QuoteLevel;
  prime?: 'single' | 'double';
}

type FrameKind = 'double' | 'single' | 'profile';

interface Frame {
  kind: FrameKind;
  openToken: QuoteToken;
  closeGlyph?: string;
  symmetric?: boolean;
  sourceLevel?: number;
}

interface ProfileRole {
  type: 'open' | 'close' | 'sym';
  level: number;
  closeGlyph?: string;
}

function pushOpen(
  tokens: QuoteToken[],
  stack: Frame[],
  start: number,
  glyph: string,
  profile: QuoteProfile,
  kind: FrameKind,
  extra: Pick<Frame, 'closeGlyph' | 'symmetric' | 'sourceLevel'> = {},
): void {
  const pair = profile.levels[Math.min(stack.length, profile.levels.length - 1)];
  const openToken: QuoteToken = {
    start,
    kind: 'open',
    matched: false,
    sourceGlyph: glyph,
    pair,
  };
  tokens.push(openToken);
  stack.push({ kind, openToken, ...extra });
}

function pushClose(
  tokens: QuoteToken[],
  stack: Frame[],
  start: number,
  glyph: string,
): void {
  const frame = stack.pop();
  if (!frame) return;
  frame.openToken.matched = true;
  tokens.push({
    start,
    kind: 'close',
    matched: true,
    sourceGlyph: glyph,
    pair: frame.openToken.pair,
  });
}

function pushApostrophe(tokens: QuoteToken[], start: number, glyph: string): void {
  tokens.push({
    start,
    kind: 'apostrophe',
    matched: true,
    sourceGlyph: glyph,
  });
}

function pushPrime(
  tokens: QuoteToken[],
  start: number,
  glyph: string,
  prime: 'single' | 'double',
): void {
  tokens.push({
    start,
    kind: 'prime',
    matched: true,
    sourceGlyph: glyph,
    prime,
  });
}

/** Detect straight quote marks used as feet/inches or arcminute/arcsecond signs. */
function numericPrimeKind(text: string, index: number): 'single' | 'double' | null {
  const char = text[index];
  if (char !== "'" && char !== '"') return null;
  const prev = text[index - 1] ?? '';
  if (!isDigit(prev)) return null;

  const next = text[index + 1] ?? '';
  if (
    char === "'"
    && /^\p{Ll}$/u.test(next)
    && !(next === 'x' && isDigit(text[index + 2] ?? ''))
  ) {
    return null;
  }
  return char === '"' ? 'double' : 'single';
}

function nextStraightQuoteLooksClosing(
  text: string,
  ranges: readonly TextRange[],
  from: number,
  glyph: string,
): boolean {
  for (let index = from + 1; index < text.length; index += 1) {
    const char = text[index];
    if (char === '\n' && isParagraphEnd(text, index)) return false;
    if (char !== glyph || !allowedAt(ranges, index)) continue;
    const prime = numericPrimeKind(text, index);
    if (prime === 'single' || prime === 'double') continue;
    if (isElisionApostropheAt(text, index, glyph)) continue;
    const next = text[index + 1] ?? '';
    const prev = text[index - 1] ?? '';
    return !(isLetter(next) && looksOpeningBefore(prev));
  }
  return false;
}

function detectStraightPrime(
  text: string,
  index: number,
  ranges: readonly TextRange[],
  stack: readonly Frame[],
): 'single' | 'double' | null {
  const prime = numericPrimeKind(text, index);
  if (!prime) return null;

  const char = prime === 'double' ? '"' : "'";
  const next = text[index + 1] ?? '';
  const top = stack[stack.length - 1];
  const matchingFrame = prime === 'double' ? 'double' : 'single';
  if (
    top?.kind === matchingFrame
    && looksClosingAfter(next)
    && next !== char
    && !nextStraightQuoteLooksClosing(text, ranges, index, char)
  ) {
    return null;
  }
  return prime;
}

function tokenizeStraight(
  text: string,
  ranges: readonly TextRange[],
  target: QuoteProfile,
  tokens: QuoteToken[],
): void {
  const stack: Frame[] = [];
  let rangeIndex = 0;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '\n' && isBlankLineAfter(text, index)) stack.length = 0;

    while (rangeIndex < ranges.length && ranges[rangeIndex].to <= index) rangeIndex += 1;
    const allowed = rangeIndex < ranges.length
      && index >= ranges[rangeIndex].from
      && index < ranges[rangeIndex].to;
    if (!allowed) continue;

    if (char !== '"' && char !== "'") continue;

    const prime = detectStraightPrime(text, index, ranges, stack);
    if (prime) {
      pushPrime(tokens, index, char, prime);
      continue;
    }

    const prev = text[index - 1] ?? '';
    const next = text[index + 1] ?? '';
    const canClose = looksClosingAfter(next);
    const canOpen = looksOpeningBefore(prev);
    const top = stack[stack.length - 1];

    if (char === "'") {
      if (isElisionApostropheAt(text, index, char)) {
        pushApostrophe(tokens, index, char);
        continue;
      }
      if (isWordChar(prev) && isWordChar(next)) {
        pushApostrophe(tokens, index, char);
        continue;
      }
      if (isWordChar(prev)) {
        if (top?.kind === 'single' && canClose) {
          const nextQuote = findNextStraightSingle(text, ranges, index);
          const nextLooksOpening = nextQuote !== null
            && isLetter(text[nextQuote + 1] ?? '')
            && looksOpeningBefore(text[nextQuote - 1] ?? '');
          if (nextLooksOpening) {
            pushClose(tokens, stack, index, char);
          } else if (nextQuote === null) {
            pushClose(tokens, stack, index, char);
          } else {
            pushApostrophe(tokens, index, char);
          }
        } else {
          pushApostrophe(tokens, index, char);
        }
        continue;
      }
      if (isDigit(next)) {
        pushApostrophe(tokens, index, char);
        continue;
      }
      if (isLetter(next) && canOpen) {
        if (hasClosingSingleAhead(text, ranges, index)) {
          pushOpen(tokens, stack, index, char, target, 'single');
        } else {
          pushApostrophe(tokens, index, char);
        }
        continue;
      }
      if (top?.kind === 'single' && canClose && prev !== '' && !canOpen) {
        pushClose(tokens, stack, index, char);
      }
      continue;
    }

    if (top?.kind === 'double') {
      if (canClose && !canOpen) {
        pushClose(tokens, stack, index, char);
      } else if (canOpen && !canClose) {
        pushOpen(tokens, stack, index, char, target, 'double');
      } else if (canClose) {
        pushClose(tokens, stack, index, char);
      } else {
        pushClose(tokens, stack, index, char);
      }
      continue;
    }

    if (canClose && !canOpen) {
      // Stray closing quote without an opening pair: leave it as typed.
      continue;
    }
    pushOpen(tokens, stack, index, char, target, 'double');
  }
}

function hasFollowingSameClosingGlyph(
  text: string,
  ranges: readonly TextRange[],
  from: number,
  glyph: string,
  roles: ReadonlyMap<string, ProfileRole[]>,
): boolean {
  for (let index = from + 1; index < text.length; index += 1) {
    const char = text[index];
    if (char === '\n' && isParagraphEnd(text, index)) return false;
    if (!allowedAt(ranges, index)) continue;
    const glyphRoles = roles.get(char);
    if (!glyphRoles) continue;
    if (char === glyph && glyphRoles.some(role => role.type === 'close')) return true;
    if (glyphRoles.some(role => role.type === 'open')) return false;
  }
  return false;
}

function tokenizeProfile(
  text: string,
  ranges: readonly TextRange[],
  source: QuoteProfile,
  target: QuoteProfile,
  tokens: QuoteToken[],
): void {
  const roles = new Map<string, ProfileRole[]>();
  const addRole = (glyph: string, role: ProfileRole): void => {
    const list = roles.get(glyph) ?? [];
    list.push(role);
    roles.set(glyph, list);
  };

  source.levels.forEach((level, levelIndex) => {
    if (level.open === level.close) {
      addRole(level.open, { type: 'sym', level: levelIndex });
      return;
    }
    addRole(level.open, { type: 'open', level: levelIndex, closeGlyph: level.close });
    addRole(level.close, { type: 'close', level: levelIndex });
  });

  const stack: Frame[] = [];
  let rangeIndex = 0;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '\n' && isBlankLineAfter(text, index)) stack.length = 0;

    while (rangeIndex < ranges.length && ranges[rangeIndex].to <= index) rangeIndex += 1;
    const allowed = rangeIndex < ranges.length
      && index >= ranges[rangeIndex].from
      && index < ranges[rangeIndex].to;
    if (!allowed) continue;

    const prime = numericPrimeKind(text, index);
    if (prime) {
      pushPrime(tokens, index, char, prime);
      continue;
    }

    const glyphRoles = roles.get(char);
    if (!glyphRoles) continue;

    const prev = text[index - 1] ?? '';
    const next = text[index + 1] ?? '';
    const top = stack[stack.length - 1];
    const strongOpen = looksOpeningBefore(prev);
    const strongClose = looksClosingAfter(next);

    const topMatchesClose = !!top
      && top.kind === 'profile'
      && top.closeGlyph === char
      && (!top.symmetric || !(strongOpen && !strongClose));

    if (char === source.apostrophe) {
      if (isElisionApostropheAt(text, index, char)) continue;
      if (isWordChar(prev) && isWordChar(next)) continue;
      if (!isWordChar(prev) && isDigit(next)) continue;
      if (isWordChar(prev) && !isWordChar(next)) {
        if (!topMatchesClose) continue;
        if (
          glyphRoles.every(role => role.type !== 'sym')
          && hasFollowingSameClosingGlyph(text, ranges, index, char, roles)
        ) {
          continue;
        }
      }
      const hasHigherSym = glyphRoles.some(role => role.type === 'sym' && role.level > 0);
      if (hasHigherSym && !top && isLetter(next) && !isWordChar(prev)) continue;
    }

    if (topMatchesClose) {
      pushClose(tokens, stack, index, char);
      continue;
    }

    const openRole = glyphRoles.find(role => role.type === 'open' || role.type === 'sym');
    if (!openRole) continue;

    if (top && top.kind === 'profile' && top.closeGlyph === char && top.symmetric) {
      // Same glyph as an open symmetric quote: the context decided to open a nested one.
      pushOpen(tokens, stack, index, char, target, 'profile', {
        closeGlyph: char,
        symmetric: true,
        sourceLevel: openRole.level,
      });
      continue;
    }

    pushOpen(tokens, stack, index, char, target, 'profile', {
      closeGlyph: openRole.type === 'open' ? openRole.closeGlyph : char,
      symmetric: openRole.type === 'sym',
      sourceLevel: openRole.level,
    });
  }
}

export function convertQuotesText(
  text: string,
  fromId: string,
  toId: string,
  ranges: readonly TextRange[] = markdownAllowedRanges(text),
): QuoteConversionResult {
  const target = getQuoteProfile(toId);
  if (!target) return { text, count: 0 };
  const isStraight = fromId === STRAIGHT_QUOTE_SOURCE;
  const source = isStraight ? undefined : getQuoteProfile(fromId);
  if (!isStraight && !source) return { text, count: 0 };
  if (!isStraight && fromId === toId) return { text, count: 0 };

  if (ranges.length === 0) return { text, count: 0 };

  const tokens: QuoteToken[] = [];
  if (isStraight) tokenizeStraight(text, ranges, target, tokens);
  else if (source) tokenizeProfile(text, ranges, source, target, tokens);
  if (tokens.length === 0) return { text, count: 0 };

  const tokenByStart = new Map<number, QuoteToken>();
  for (const token of tokens) tokenByStart.set(token.start, token);

  let output = '';
  let count = 0;
  let index = 0;

  while (index < text.length) {
    const token = tokenByStart.get(index);
    if (token?.matched) {
      if (token.kind === 'apostrophe') {
        output += target.apostrophe;
        if (target.apostrophe !== token.sourceGlyph) count += 1;
        index += 1;
        continue;
      }
      if (token.kind === 'prime') {
        const primeGlyph = token.prime === 'double' ? '″' : '′';
        output += primeGlyph;
        if (primeGlyph !== token.sourceGlyph) count += 1;
        index += 1;
        continue;
      }
      if (token.kind === 'open' && token.pair) {
        output += token.pair.open;
        if (token.pair.innerSpace) output += token.pair.innerSpace;
        count += 1;
        index += 1;
        while (index < text.length && isHorizontalSpace(text[index])
          && ranges.some(range => index >= range.from && index < range.to)) index += 1;
        continue;
      }
      if (token.kind === 'close' && token.pair) {
        if (token.pair.innerSpace && !output.endsWith(token.pair.innerSpace)) {
          output += token.pair.innerSpace;
        }
        output += token.pair.close;
        count += 1;
        index += 1;
        continue;
      }
    }

    if (isHorizontalSpace(text[index])) {
      let next = index;
      while (next < text.length && isHorizontalSpace(text[next])) next += 1;
      const nextToken = tokenByStart.get(next);
      if (nextToken?.matched && nextToken.kind === 'close'
        && ranges.some(range => index >= range.from && next <= range.to)) {
        index = next;
        continue;
      }
    }

    output += text[index];
    index += 1;
  }

  if (output === text) return { text, count: 0 };
  return { text: output, count: Math.max(count, 1) };
}

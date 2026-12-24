import type { Editor } from 'obsidian';
import { getTargetRange } from './format';

export type CaseTransform =
  | 'uppercase'
  | 'lowercase'
  | 'sentence'
  | 'capitalize'
  | 'toggle'
  | 'camel'
  | 'pascal'
  | 'snake'
  | 'kebab';

const LETTER = /\p{L}/u;
const WORD_CHAR = /[\p{L}\p{N}\p{M}]/u;
const SENTENCE_END = /[.!?。！？…]/;
const APOSTROPHE = /['’]/;

const LOWER_UPPER_BOUNDARY = /(\p{Ll})(\p{Lu})/gu;
const ACRONYM_BOUNDARY = /(\p{Lu})(\p{Lu}\p{Ll})/gu;
const NON_WORD = /[^\p{L}\p{N}'’]+/gu;
const EDGE_APOSTROPHE = /^['’]+|['’]+$/g;

export function uppercase(text: string): string {
  return text.toLocaleUpperCase();
}

export function lowercase(text: string): string {
  return text.toLocaleLowerCase();
}

/** Capitalize the first letter of every sentence; leave the rest untouched. */
export function sentenceCase(text: string): string {
  let result = '';
  let capitalizeNext = true;
  for (const char of text) {
    if (capitalizeNext && LETTER.test(char)) {
      result += char.toLocaleUpperCase();
      capitalizeNext = false;
    } else {
      result += char;
    }
    if (SENTENCE_END.test(char) || char === '\n' || char === '\r') {
      capitalizeNext = true;
    }
  }
  return result;
}

/** Capitalize the first letter of every word; leave the rest untouched. */
export function capitalizeWords(text: string): string {
  let result = '';
  let wordStart = true;
  for (const char of text) {
    if (wordStart && LETTER.test(char)) {
      result += char.toLocaleUpperCase();
      wordStart = false;
      continue;
    }
    result += char;
    if (APOSTROPHE.test(char)) continue;
    wordStart = !WORD_CHAR.test(char);
  }
  return result;
}

/** Swap the case of every letter. */
export function toggleCase(text: string): string {
  let result = '';
  for (const char of text) {
    const upper = char.toLocaleUpperCase();
    const lower = char.toLocaleLowerCase();
    if (upper === lower) {
      result += char;
      continue;
    }
    result += char === upper ? lower : upper;
  }
  return result;
}

/**
 * Split text into identifier words: camelCase and acronym boundaries become
 * separators, as do spaces, underscores, hyphens, and punctuation.
 */
function identifierWords(text: string): string[] {
  return text
    .replace(LOWER_UPPER_BOUNDARY, '$1 $2')
    .replace(ACRONYM_BOUNDARY, '$1 $2')
    .replace(NON_WORD, ' ')
    .trim()
    .split(/\s+/)
    .map(word => word.replace(EDGE_APOSTROPHE, '').toLocaleLowerCase())
    .filter(Boolean);
}

function capitalizeFirst(word: string): string {
  const [first = '', ...rest] = Array.from(word);
  return first.toLocaleUpperCase() + rest.join('');
}

export function camelCase(text: string): string {
  const words = identifierWords(text);
  if (!words.length) return text;
  return words
    .map((word, index) => (index === 0 ? word : capitalizeFirst(word)))
    .join('');
}

export function pascalCase(text: string): string {
  const words = identifierWords(text);
  if (!words.length) return text;
  return words.map(capitalizeFirst).join('');
}

export function snakeCase(text: string): string {
  const words = identifierWords(text);
  return words.length ? words.join('_') : text;
}

export function kebabCase(text: string): string {
  const words = identifierWords(text);
  return words.length ? words.join('-') : text;
}

export function transformCase(text: string, mode: CaseTransform): string {
  if (mode === 'uppercase') return uppercase(text);
  if (mode === 'lowercase') return lowercase(text);
  if (mode === 'sentence') return sentenceCase(text);
  if (mode === 'capitalize') return capitalizeWords(text);
  if (mode === 'camel') return camelCase(text);
  if (mode === 'pascal') return pascalCase(text);
  if (mode === 'snake') return snakeCase(text);
  if (mode === 'kebab') return kebabCase(text);
  return toggleCase(text);
}

/** Apply a case transform to the selection or the word under the cursor. */
export function applyCase(editor: Editor, mode: CaseTransform): boolean {
  const target = getTargetRange(editor);
  if (!target) return false;
  const transformed = transformCase(target.text, mode);
  if (transformed === target.text) {
    editor.focus();
    return false;
  }

  const hadSelection = editor.somethingSelected();
  const fromOffset = editor.posToOffset(target.from);
  const cursor = editor.getCursor();
  const cursorOffset = editor.posToOffset(cursor);
  editor.replaceRange(transformed, target.from, target.to);

  if (hadSelection) {
    editor.setSelection(
      editor.offsetToPos(fromOffset),
      editor.offsetToPos(fromOffset + transformed.length),
    );
  } else {
    const relative = Math.max(0, Math.min(cursorOffset - fromOffset, transformed.length));
    editor.setCursor(editor.offsetToPos(fromOffset + relative));
  }
  editor.focus();
  return true;
}

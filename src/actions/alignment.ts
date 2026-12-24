import type { Editor } from 'obsidian';

export type TextAlignment = 'left' | 'center' | 'right' | 'justify';

const ALIGN_VALUES = 'left|center|right|justify';
const ALIGN_ATTR = new RegExp(
  `\\balign\\s*=\\s*(?:"(${ALIGN_VALUES})"|'(${ALIGN_VALUES})'|(${ALIGN_VALUES})(?=\\s|/?>))`,
  'i',
);
const OPEN_TAG_AT_END = /<p\b(?=[^>]*\balign\s*=)[^>]*>$/i;
const CLOSE_TAG_AT_START = /^<\/p\s*>/i;
const OPEN_TAG_AT_START = /^<p\b[^>]*>/i;
const P_TAG = /<p\b[^>]*>|<\/p\s*>/gi;
const ALIGN_WRAPPER = new RegExp(
  `<p\\b(?=[^>]*\\balign\\s*=)[^>]*>([\\s\\S]*?)<\\/p\\s*>`,
  'gi',
);

interface WholeWrapper {
  openStart: number;
  openEnd: number;
  contentStart: number;
  contentEnd: number;
  closeEnd: number;
  align: TextAlignment;
}

function openTag(align: TextAlignment): string {
  return `<p align="${align}">`;
}

function readAlignment(tag: string): TextAlignment | null {
  const match = tag.match(ALIGN_ATTR);
  if (!match) return null;
  const value = (match[1] ?? match[2] ?? match[3] ?? '').toLowerCase();
  return value === 'left' || value === 'center' || value === 'right' || value === 'justify'
    ? value
    : null;
}

/** Remove nested alignment wrappers, e.g. left inside center. */
function stripAlignmentWrappers(text: string): string {
  let value = text;
  for (let pass = 0; pass < 8; pass += 1) {
    const next = value.replace(ALIGN_WRAPPER, '$1');
    if (next === value) break;
    value = next;
  }
  return value;
}

/**
 * Find a complete `<p align="...">…</p>` wrapper when the selection includes
 * its tags. Leading/trailing whitespace around the wrapper is left untouched.
 */
function findWholeWrapper(full: string, from: number, to: number): WholeWrapper | null {
  const selected = full.slice(from, to);
  const leading = selected.match(/^\s*/)?.[0].length ?? 0;
  const trailing = selected.match(/\s*$/)?.[0].length ?? 0;
  if (leading + trailing >= selected.length) return null;

  const coreStart = from + leading;
  const coreEnd = to - trailing;
  const core = full.slice(coreStart, coreEnd);
  const open = core.match(OPEN_TAG_AT_START);
  if (!open) return null;
  const align = readAlignment(open[0]);
  if (!align) return null;

  const openEnd = coreStart + open[0].length;
  const rest = full.slice(openEnd, coreEnd);
  let depth = 1;
  let match: RegExpExecArray | null = null;
  P_TAG.lastIndex = 0;
  while ((match = P_TAG.exec(rest))) {
    if (OPEN_TAG_AT_START.test(match[0])) depth += 1;
    else depth -= 1;
    if (depth === 0) break;
  }
  if (!match || depth !== 0) return null;

  const closeStart = openEnd + match.index;
  const closeEnd = closeStart + match[0].length;
  if (closeEnd !== coreEnd) return null;

  return {
    openStart: coreStart,
    openEnd,
    contentStart: openEnd,
    contentEnd: closeStart,
    closeEnd,
    align,
  };
}

export function applyAlignment(editor: Editor, align: TextAlignment): void {
  const from = editor.getCursor('from');
  const to = editor.getCursor('to');
  const selected = editor.getSelection();
  const prefix = openTag(align);
  const suffix = '</p>';
  const text = editor.getValue();
  const startOffset = editor.posToOffset(from);
  const endOffset = editor.posToOffset(to);

  const whole = findWholeWrapper(text, startOffset, endOffset);
  if (whole) {
    const content = stripAlignmentWrappers(text.slice(whole.contentStart, whole.contentEnd));
    if (whole.align === align) {
      editor.replaceRange(
        content,
        editor.offsetToPos(whole.openStart),
        editor.offsetToPos(whole.closeEnd),
      );
      editor.setSelection(
        editor.offsetToPos(whole.openStart),
        editor.offsetToPos(whole.openStart + content.length),
      );
    } else {
      const replacement = `${prefix}${content}${suffix}`;
      editor.replaceRange(
        replacement,
        editor.offsetToPos(whole.openStart),
        editor.offsetToPos(whole.closeEnd),
      );
      const contentStart = whole.openStart + prefix.length;
      editor.setSelection(
        editor.offsetToPos(contentStart),
        editor.offsetToPos(contentStart + content.length),
      );
    }
    editor.focus();
    return;
  }

  const before = text.slice(0, startOffset);
  const open = before.match(OPEN_TAG_AT_END);
  const after = text.slice(endOffset);
  const close = after.match(CLOSE_TAG_AT_START);
  const existingAlign = open ? readAlignment(open[0]) : null;

  if (open && close && existingAlign) {
    const wrapperStartOffset = startOffset - open[0].length;
    const wrapperStart = editor.offsetToPos(wrapperStartOffset);
    const wrapperEnd = editor.offsetToPos(endOffset + close[0].length);

    if (existingAlign === align) {
      const content = stripAlignmentWrappers(selected);
      editor.replaceRange(content, wrapperStart, wrapperEnd);
      const selectionStart = editor.offsetToPos(wrapperStartOffset);
      editor.setSelection(selectionStart, editor.offsetToPos(wrapperStartOffset + content.length));
    } else {
      editor.replaceRange(prefix, wrapperStart, from);
      const selectionStartOffset = wrapperStartOffset + prefix.length;
      editor.setSelection(
        editor.offsetToPos(selectionStartOffset),
        editor.offsetToPos(selectionStartOffset + selected.length),
      );
    }
    editor.focus();
    return;
  }

  if (!selected) {
    editor.replaceSelection(`${prefix}${suffix}`);
    editor.setCursor(editor.offsetToPos(startOffset + prefix.length));
    editor.focus();
    return;
  }

  const content = stripAlignmentWrappers(selected);
  editor.replaceSelection(`${prefix}${content}${suffix}`);
  const selectionStart = editor.offsetToPos(startOffset + prefix.length);
  const selectionEnd = editor.offsetToPos(startOffset + prefix.length + content.length);
  editor.setSelection(selectionStart, selectionEnd);
  editor.focus();
}

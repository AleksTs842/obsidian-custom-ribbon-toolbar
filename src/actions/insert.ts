import { Menu } from 'obsidian';
import type { App, Editor } from 'obsidian';
import { t, type I18nKey } from '../i18n';
import { STANDARD_CALLOUTS } from '../utils/callouts';
import { showMenuAt } from '../utils/menu';
import { headingLines } from '../utils/markdown';
import { CalloutPickerModal } from '../pickers/callout';

interface LanguageOption {
  id: string;
  label: string;
  labelKey?: I18nKey;
}

const CODE_LANGUAGES: LanguageOption[] = [
  { id: '', label: '', labelKey: 'common.none' },
  { id: 'javascript', label: 'JavaScript' },
  { id: 'typescript', label: 'TypeScript' },
  { id: 'python', label: 'Python' },
  { id: 'html', label: 'HTML' },
  { id: 'css', label: 'CSS' },
  { id: 'json', label: 'JSON' },
  { id: 'bash', label: 'Bash' },
  { id: 'markdown', label: 'Markdown' },
  { id: 'yaml', label: 'YAML' },
  { id: 'sql', label: 'SQL' },
  { id: 'text', label: '', labelKey: 'common.plainText' },
];

function stripHeading(line: string): string {
  return line.replace(/^#{1,6}\s+/, '');
}

export function applyHeading(editor: Editor, level: number): void {
  const from = editor.getCursor('from');
  const to = editor.getCursor('to');
  const first = from.line;
  const last = to.ch === 0 && to.line > from.line ? to.line - 1 : to.line;
  for (let line = first; line <= last; line += 1) {
    const old = editor.getLine(line);
    const body = stripHeading(old);
    const next = level > 0 ? `${'#'.repeat(level)} ${body}` : body;
    editor.setLine(line, next);
  }
  const lineText = editor.getLine(first);
  const targetCh = Math.min(lineText.length, from.ch + (level > 0 ? level + 1 : 0));
  editor.setCursor({ line: first, ch: Math.max(0, targetCh) });
  editor.focus();
}

export function showHeadingMenu(editor: Editor, anchor: HTMLElement): void {
  const menu = new Menu();
  menu.addItem(item => item
    .setTitle(t('common.body'))
    .onClick(() => applyHeading(editor, 0)));
  for (let level = 1; level <= 6; level += 1) {
    menu.addItem(item => item
      .setTitle(t(`heading.${level}` as 'heading.1' | 'heading.2' | 'heading.3' | 'heading.4' | 'heading.5' | 'heading.6'))
      .onClick(() => applyHeading(editor, level)));
  }
  showMenuAt(menu, anchor);
}

export function insertEquation(editor: Editor): void {
  const selected = editor.getSelection();
  if (selected) {
    if (selected.includes('\n')) {
      editor.replaceSelection(`$$\n${selected}\n$$`);
    } else {
      editor.replaceSelection(`$${selected}$`);
    }
    editor.focus();
    return;
  }

  const cursor = editor.getCursor();
  editor.replaceSelection('$x^2$');
  editor.setSelection(
    { line: cursor.line, ch: cursor.ch + 1 },
    { line: cursor.line, ch: cursor.ch + 4 },
  );
  editor.focus();
}

export function insertCodeBlock(editor: Editor, language: string): void {
  const selected = editor.getSelection();
  const fence = '```';
  const header = `${fence}${language}`;

  if (selected) {
    const from = editor.getCursor('from');
    editor.replaceSelection(`${header}\n${selected}\n${fence}`);
    editor.setCursor({ line: from.line + 1, ch: 0 });
    editor.focus();
    return;
  }

  const cursor = editor.getCursor();
  editor.replaceSelection(`${header}\n\n${fence}`);
  editor.setCursor({ line: cursor.line + 1, ch: 0 });
  editor.focus();
}

export function showCodeBlockMenu(editor: Editor, anchor: HTMLElement): void {
  const menu = new Menu();
  for (const language of CODE_LANGUAGES) {
    const label = language.labelKey ? t(language.labelKey) : language.label;
    menu.addItem(item => item
      .setTitle(label)
      .onClick(() => insertCodeBlock(editor, language.id)));
  }
  showMenuAt(menu, anchor);
}

export interface HeadingEntry {
  level: number;
  text: string;
}

/** Collect ATX headings outside fenced code blocks and blockquotes. */
export function collectHeadings(markdown: string): HeadingEntry[] {
  return headingLines(markdown.split('\n')).map(({ level, text }) => ({ level, text }));
}

function escapeLinkAlias(text: string): string {
  return text.replace(/\|/g, '\\|');
}

/** Build a linked table of contents for the note. */
export function tableOfContents(markdown: string): string {
  return collectHeadings(markdown)
    .map(heading => {
      const text = escapeLinkAlias(heading.text);
      return `- [[#${text}|${text}]]`;
    })
    .join('\n');
}

interface BlockInsertion {
  text: string;
  blockStart: number;
  blockEnd: number;
}

function blockInsertion(editor: Editor, block: string): BlockInsertion {
  if (editor.somethingSelected()) {
    return { text: block, blockStart: 0, blockEnd: block.length };
  }

  const cursor = editor.getCursor();
  const line = editor.getLine(cursor.line);
  const atStart = cursor.ch === 0;
  const atEnd = cursor.ch >= line.length;

  let prefix = '';
  let suffix = '';
  if (atStart && atEnd) {
    suffix = '\n';
  } else if (atStart) {
    suffix = '\n\n';
  } else if (atEnd) {
    prefix = '\n\n';
    suffix = '\n';
  } else {
    prefix = '\n\n';
    suffix = '\n\n';
  }

  return {
    text: prefix + block + suffix,
    blockStart: prefix.length,
    blockEnd: prefix.length + block.length,
  };
}

export function insertBlock(
  editor: Editor,
  block: string,
  cursorInBlock: boolean,
  cursorOffset?: number,
): void {
  const from = editor.getCursor('from');
  const fromOffset = editor.posToOffset(from);
  const insertion = blockInsertion(editor, block);
  editor.replaceSelection(insertion.text);
  if (cursorOffset !== undefined) {
    const offset = Math.max(0, Math.min(cursorOffset, block.length));
    editor.setCursor(editor.offsetToPos(fromOffset + insertion.blockStart + offset));
  } else if (cursorInBlock) {
    editor.setCursor(editor.offsetToPos(fromOffset + insertion.blockEnd));
  }
  editor.focus();
}

/**
 * Insert a block at the cursor without replacing the current selection.
 * Keeps the surrounding blank lines consistent with {@link insertBlock}.
 */
export function insertBlockAtCursor(editor: Editor, block: string): void {
  const cursor = editor.getCursor('to');
  const line = editor.getLine(cursor.line);
  const atStart = cursor.ch === 0;
  const atEnd = cursor.ch >= line.length;

  let prefix = '';
  let suffix = '';
  if (atStart && atEnd) {
    suffix = '\n';
  } else if (atStart) {
    suffix = '\n\n';
  } else if (atEnd) {
    prefix = '\n\n';
    suffix = '\n';
  } else {
    prefix = '\n\n';
    suffix = '\n\n';
  }

  editor.replaceRange(prefix + block + suffix, cursor, cursor);
  editor.focus();
}

export function insertTableOfContents(editor: Editor): boolean {
  const toc = tableOfContents(editor.getValue());
  if (!toc) return false;
  insertBlock(editor, toc, false);
  return true;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** Current local date and time in a compact, note-friendly format. */
export function formatDateTime(date: Date): string {
  return [
    `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`,
    `${pad2(date.getHours())}:${pad2(date.getMinutes())}`,
  ].join(' ');
}

export function insertDateTime(editor: Editor, date = new Date()): boolean {
  editor.replaceSelection(formatDateTime(date));
  editor.focus();
  return true;
}

export interface CalloutType {
  id: string;
  labelKey: I18nKey;
  icon: string;
}

export const CALLOUT_TYPES: readonly CalloutType[] = STANDARD_CALLOUTS.map(item => ({
  id: item.type,
  labelKey: item.labelKey,
  icon: item.icon,
}));

export function calloutBlock(type: string, title: string, body?: string): string {
  const header = title.trim() ? `> [!${type}] ${title.trim()}` : `> [!${type}]`;
  if (!body) return `${header}\n> `;
  const content = body.split('\n').map(line => `> ${line}`).join('\n');
  return `${header}\n${content}`;
}

export function insertCallout(editor: Editor, type: string, title: string): boolean {
  const selected = editor.getSelection();
  const body = selected.trim() ? selected : undefined;
  insertBlock(editor, calloutBlock(type, title, body), true);
  return true;
}

export function showCalloutMenu(app: App, editor: Editor, anchor: HTMLElement): void {
  const menu = new Menu();
  for (const type of CALLOUT_TYPES) {
    const label = t(type.labelKey);
    menu.addItem(item => item
      .setTitle(label)
      .setIcon(type.icon)
      .onClick(() => insertCallout(editor, type.id, label)));
  }

  menu.addSeparator();
  menu.addItem(item => item
    .setTitle(t('callout.more'))
    .setIcon('ellipsis')
    .onClick(() => {
      new CalloutPickerModal(app, {
        onSelect: choice => insertCallout(editor, choice.type, choice.label),
      }).open();
    }));

  showMenuAt(menu, anchor);
}

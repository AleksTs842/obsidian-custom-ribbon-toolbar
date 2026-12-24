import type { Editor, EditorPosition } from 'obsidian';
import { codeLineFlags, headingLines } from '../utils/markdown';
import { collectProtectedRanges, protectedLineFlags } from '../utils/markdown-ranges';
import { escapeRegExp } from '../utils/regex';

export type LineDirection = 'up' | 'down';

export interface ListItemInfo {
  indent: string;
  marker: string;
  ordered: boolean;
  delimiter: string;
  spacing: string;
  text: string;
  contentStart: number;
}

const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])([ \t]+)(.*)$/;
const NON_EMPTY_INDENT = /^\s+/;

export function parseListItem(line: string): ListItemInfo | null {
  const match = LIST_ITEM.exec(line);
  if (!match) return null;
  const marker = match[2];
  const ordered = /^\d+[.)]$/.test(marker);
  return {
    indent: match[1],
    marker,
    ordered,
    delimiter: ordered ? marker.slice(-1) : '',
    spacing: match[3],
    text: match[4],
    contentStart: match[1].length + marker.length + match[3].length,
  };
}

interface LineRun {
  start: number;
  end: number;
}

interface EditorLines {
  text: string;
  lines: string[];
  fromLine: number;
  toLine: number;
  hadSelection: boolean;
  cursor: EditorPosition;
}

function readEditorLines(editor: Editor): EditorLines {
  const text = editor.getValue();
  const lines = text.split('\n');
  const from = editor.getCursor('from');
  const to = editor.getCursor('to');
  const hadSelection = editor.somethingSelected();
  let toLine = to.line;
  if (hadSelection && to.ch === 0 && to.line > from.line) toLine -= 1;
  return {
    text,
    lines,
    fromLine: Math.min(from.line, toLine),
    toLine: Math.max(from.line, toLine),
    hadSelection,
    cursor: editor.getCursor(),
  };
}

function lineStartOffset(lines: readonly string[], line: number): number {
  let offset = 0;
  for (let index = 0; index < line; index += 1) offset += lines[index].length + 1;
  return offset;
}

function findLineRuns(state: EditorLines, inCode: readonly boolean[]): LineRun[] {
  if (state.hadSelection) {
    const runs: LineRun[] = [];
    let start = -1;
    for (let line = state.fromLine; line <= state.toLine; line += 1) {
      const usable = !inCode[line] && state.lines[line].trim() !== '';
      if (usable) {
        if (start < 0) start = line;
      } else if (start >= 0) {
        runs.push({ start, end: line - 1 });
        start = -1;
      }
    }
    if (start >= 0) runs.push({ start, end: state.toLine });
    return runs;
  }

  const current = state.cursor.line;
  if (inCode[current] || state.lines[current]?.trim() === '') return [];
  let start = current;
  while (start > 0 && !inCode[start - 1] && state.lines[start - 1].trim() !== '') start -= 1;
  let end = current;
  while (end + 1 < state.lines.length && !inCode[end + 1] && state.lines[end + 1].trim() !== '') end += 1;
  return [{ start, end }];
}

function applyRunTransform(
  editor: Editor,
  transform: (lines: string[]) => string[],
): boolean {
  const state = readEditorLines(editor);
  const protectedFlags = protectedLineFlags(state.text, collectProtectedRanges({
    kind: 'document-body',
    fullText: state.text,
    text: state.text,
    from: 0,
    to: state.text.length,
  }, {
    frontmatter: true,
    fencedCode: true,
    tableRows: true,
    inlineCode: false,
    math: false,
    comments: false,
    links: false,
  }));
  const runs = findLineRuns(state, protectedFlags);
  if (!runs.length) return false;

  const spanStart = runs[0].start;
  const spanEnd = runs[runs.length - 1].end;
  const output: string[] = [];
  let line = spanStart;
  let runIndex = 0;
  let changed = false;

  while (line <= spanEnd) {
    const run = runs[runIndex];
    if (run && line === run.start) {
      const original = state.lines.slice(run.start, run.end + 1);
      const next = transform(original);
      if (next.length !== original.length || next.some((value, index) => value !== original[index])) {
        changed = true;
      }
      output.push(...next);
      line = run.end + 1;
      runIndex += 1;
    } else {
      output.push(state.lines[line]);
      line += 1;
    }
  }

  if (!changed) return false;
  const originalText = state.lines.slice(spanStart, spanEnd + 1).join('\n');
  const newText = output.join('\n');
  if (newText === originalText) return false;

  const startOffset = lineStartOffset(state.lines, spanStart);
  const endOffset = startOffset + originalText.length;
  editor.replaceRange(
    newText,
    editor.offsetToPos(startOffset),
    editor.offsetToPos(endOffset),
  );

  if (state.hadSelection) {
    editor.setSelection(
      editor.offsetToPos(startOffset),
      editor.offsetToPos(startOffset + newText.length),
    );
  } else {
    const cursorOffset = editor.posToOffset(state.cursor);
    const relative = Math.max(0, Math.min(cursorOffset - startOffset, newText.length));
    editor.setCursor(editor.offsetToPos(startOffset + relative));
  }
  editor.focus();
  return true;
}

export function listUnits(lines: readonly string[]): string[][] | null {
  const items: Array<{ index: number; indent: number }> = [];
  let hasItem = false;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line.trim()) continue;
    const item = parseListItem(line);
    if (item) {
      hasItem = true;
      items.push({ index, indent: item.indent.length });
      continue;
    }
    if (!NON_EMPTY_INDENT.test(line)) return null;
  }
  if (!hasItem || !items.length) return null;

  const minIndent = Math.min(...items.map(entry => entry.indent));
  const starts = items
    .filter(entry => entry.indent === minIndent)
    .map(entry => entry.index);
  const units: string[][] = [];
  for (let index = 0; index < starts.length; index += 1) {
    const start = index === 0 ? 0 : starts[index];
    const end = index + 1 < starts.length ? starts[index + 1] : lines.length;
    units.push(lines.slice(start, end));
  }
  return units;
}

function flattenUnits(units: string[][]): string[] {
  const result: string[] = [];
  for (const unit of units) result.push(...unit);
  return result;
}

export function unitKey(unit: string[]): string {
  const first = unit.find(line => parseListItem(line)) ?? unit[0] ?? '';
  return (parseListItem(first)?.text ?? first).trim();
}

export interface EditableRun {
  startLine: number;
  endLine: number;
  lines: string[];
}

export interface ScopeLines {
  lines: string[];
  trailingNewline: boolean;
}

export function splitScopeLines(text: string): ScopeLines {
  const trailingNewline = text.endsWith('\n');
  const lines = text.split('\n');
  if (trailingNewline) lines.pop();
  return { lines, trailingNewline };
}

export function joinScopeLines(lines: readonly string[], trailingNewline: boolean): string {
  const text = lines.join('\n');
  return trailingNewline ? `${text}\n` : text;
}

export function splitEditableRuns(
  lines: readonly string[],
  protectedFlags: readonly boolean[],
): EditableRun[] {
  const runs: EditableRun[] = [];
  let start = -1;

  for (let index = 0; index < lines.length; index += 1) {
    const editable = protectedFlags[index] !== true && lines[index].trim() !== '';
    if (editable) {
      if (start < 0) start = index;
      continue;
    }
    if (start >= 0) {
      runs.push({
        startLine: start,
        endLine: index - 1,
        lines: lines.slice(start, index),
      });
      start = -1;
    }
  }

  if (start >= 0) {
    runs.push({
      startLine: start,
      endLine: lines.length - 1,
      lines: lines.slice(start),
    });
  }

  return runs;
}

export function listContentStart(line: string): number {
  const item = parseListItem(line);
  if (!item) return 0;

  let offset = item.contentStart;
  const task = /^\[[ xX]\][ \t]+/.exec(line.slice(offset));
  if (task) offset += task[0].length;
  return offset;
}

export function renumberListLines(
  lines: string[],
  protectedFlags?: readonly boolean[],
): string[] {
  const counters = new Map<number, number>();
  return lines.map((line, index) => {
    if (protectedFlags?.[index] === true) return line;
    const item = parseListItem(line);
    if (!item) return line;
    const level = item.indent.length;
    for (const key of Array.from(counters.keys())) {
      if (key > level) counters.delete(key);
    }
    if (!item.ordered) {
      counters.delete(level);
      return line;
    }
    const next = (counters.get(level) ?? 0) + 1;
    counters.set(level, next);
    return `${item.indent}${next}${item.delimiter}${item.spacing}${item.text}`;
  });
}

export type SortDirection = 'asc' | 'desc';

function compareLines(left: string, right: string, direction: SortDirection): number {
  const result = left.localeCompare(
    right,
    undefined,
    { numeric: true, sensitivity: 'base' },
  );
  return direction === 'desc' ? -result : result;
}

export function sortBlockLinesBy(lines: string[], direction: SortDirection): string[] {
  if (lines.length < 2) return lines.slice();
  const units = listUnits(lines);
  if (units) {
    if (units.length < 2) return lines.slice();
    units.sort((left, right) => compareLines(unitKey(left), unitKey(right), direction));
    return renumberListLines(flattenUnits(units));
  }
  return lines.slice().sort((left, right) =>
    compareLines(left.trim(), right.trim(), direction));
}

export function sortBlockLines(lines: string[]): string[] {
  return sortBlockLinesBy(lines, 'asc');
}

export function sortBlockLinesDesc(lines: string[]): string[] {
  return sortBlockLinesBy(lines, 'desc');
}

export function reverseBlockLines(lines: string[]): string[] {
  if (lines.length < 2) return lines.slice();
  const units = listUnits(lines);
  if (units) {
    if (units.length < 2) return lines.slice();
    units.reverse();
    return renumberListLines(flattenUnits(units));
  }
  return lines.slice().reverse();
}

export function mergeBlockLines(lines: string[]): string[] {
  if (lines.length < 2) return lines.slice();
  const result: string[] = [];
  let current: string | null = null;
  for (const line of lines) {
    if (!line.trim()) continue;
    if (parseListItem(line)) {
      if (current !== null) result.push(current);
      current = line;
    } else if (current === null) {
      current = line.trim();
    } else {
      current = `${current.replace(/\s+$/, '')} ${line.trim()}`;
    }
  }
  if (current !== null) result.push(current);
  return result.length ? result : lines.slice();
}

function punctuationChoice(text: string): string | null {
  let best: string | null = null;
  let bestCount = 0;
  for (const punctuation of ['.', '!', '?', ';']) {
    const matches = text.match(new RegExp(`${escapeRegExp(punctuation)}(?=\\s|$)`, 'g'));
    const count = matches?.length ?? 0;
    if (count > bestCount) {
      best = punctuation;
      bestCount = count;
    }
  }
  return bestCount > 0 ? best : null;
}

function splitTextAt(text: string, punctuation: string): string[] {
  const regex = new RegExp(`(${escapeRegExp(punctuation)})\\s+`, 'g');
  const parts: string[] = [];
  let last = 0;
  for (const match of text.matchAll(regex)) {
    const end = (match.index ?? 0) + match[0].length;
    const part = text.slice(last, end).trim();
    if (part) parts.push(part);
    last = end;
  }
  const tail = text.slice(last).trim();
  if (tail) parts.push(tail);
  return parts;
}

function splitLine(line: string, punctuation: string): string[] {
  const item = parseListItem(line);
  const content = item ? item.text : line;
  const parts = splitTextAt(content, punctuation);
  if (parts.length < 2) return [line];
  if (!item) return parts;
  const prefix = line.slice(0, item.contentStart);
  const continuation = `${item.indent}  `;
  return [prefix + parts[0], ...parts.slice(1).map(part => continuation + part)];
}

export function splitBlockLines(lines: string[]): string[] {
  if (!lines.length) return lines.slice();
  const punctuation = punctuationChoice(lines.join(' '));
  if (!punctuation) return lines.slice();
  const merged = mergeBlockLines(lines);
  const result: string[] = [];
  for (const line of merged) result.push(...splitLine(line, punctuation));
  if (result.length === lines.length && result.every((line, index) => line === lines[index])) {
    return lines.slice();
  }
  return result;
}

export function sortSelectedLines(editor: Editor): boolean {
  return applyRunTransform(editor, sortBlockLines);
}

export function sortSelectedLinesDesc(editor: Editor): boolean {
  return applyRunTransform(editor, sortBlockLinesDesc);
}

export function reverseSelectedLines(editor: Editor): boolean {
  return applyRunTransform(editor, reverseBlockLines);
}

export function mergeSelectedLines(editor: Editor): boolean {
  return applyRunTransform(editor, mergeBlockLines);
}

export function splitSelectedLines(editor: Editor): boolean {
  return applyRunTransform(editor, splitBlockLines);
}

export function renumberLists(editor: Editor): boolean {
  return applyRunTransform(editor, renumberListLines);
}

export function duplicateLineOrSelection(editor: Editor): boolean {
  const selected = editor.getSelection();
  if (selected) {
    const from = editor.getCursor('from');
    const to = editor.getCursor('to');
    const fromOffset = editor.posToOffset(from);
    editor.replaceRange(selected, to, to);
    editor.setSelection(
      editor.offsetToPos(fromOffset + selected.length),
      editor.offsetToPos(fromOffset + selected.length * 2),
    );
    editor.focus();
    return true;
  }

  const cursor = editor.getCursor();
  const line = editor.getLine(cursor.line);
  const insert = { line: cursor.line, ch: line.length };
  editor.replaceRange(`\n${line}`, insert, insert);
  editor.setCursor({ line: cursor.line + 1, ch: Math.min(cursor.ch, line.length) });
  editor.focus();
  return true;
}

export function moveSelectedLines(editor: Editor, direction: LineDirection): boolean {
  const state = readEditorLines(editor);
  const lines = state.lines.slice();
  const startLine = state.fromLine;
  const endLine = state.toLine;
  if (startLine < 0 || endLine >= lines.length) return false;

  let spanStart: number;
  let spanEnd: number;
  let targetLine: number;

  if (direction === 'up') {
    if (startLine <= 0) return false;
    targetLine = startLine - 1;
    const moved = lines.splice(targetLine, 1)[0];
    lines.splice(endLine, 0, moved);
    spanStart = targetLine;
    spanEnd = endLine;
  } else {
    // A trailing newline produces a final empty element that is not a real line.
    const lastLine = state.text.endsWith('\n') ? lines.length - 2 : lines.length - 1;
    if (endLine >= lastLine) return false;
    targetLine = startLine + 1;
    const moved = lines.splice(endLine + 1, 1)[0];
    lines.splice(startLine, 0, moved);
    spanStart = startLine;
    spanEnd = endLine + 1;
  }

  const newText = lines.slice(spanStart, spanEnd + 1).join('\n');
  const originalText = state.lines.slice(spanStart, spanEnd + 1).join('\n');
  if (newText === originalText) return false;

  editor.replaceRange(
    newText,
    { line: spanStart, ch: 0 },
    { line: spanEnd, ch: state.lines[spanEnd].length },
  );

  if (state.hadSelection) {
    const blockText = state.lines.slice(startLine, endLine + 1).join('\n');
    const newStartOffset = lineStartOffset(lines, targetLine);
    editor.setSelection(
      editor.offsetToPos(newStartOffset),
      editor.offsetToPos(newStartOffset + blockText.length),
    );
  } else {
    const newLine = state.cursor.line + (direction === 'up' ? -1 : 1);
    editor.setCursor({
      line: newLine,
      ch: Math.min(state.cursor.ch, lines[newLine].length),
    });
  }
  editor.focus();
  return true;
}

function nonEmptyBlockBounds(
  lines: readonly string[],
  inCode: readonly boolean[],
  line: number,
): LineRun | null {
  if (line < 0 || line >= lines.length) return null;
  if (inCode[line] || lines[line].trim() === '') return null;
  let start = line;
  while (start > 0 && !inCode[start - 1] && lines[start - 1].trim() !== '') start -= 1;
  let end = line;
  while (end + 1 < lines.length && !inCode[end + 1] && lines[end + 1].trim() !== '') end += 1;
  return { start, end };
}

export function moveListItem(editor: Editor, direction: LineDirection): boolean {
  const text = editor.getValue();
  const lines = text.split('\n');
  const inCode = codeLineFlags(lines);
  const cursorLine = editor.getCursor('from').line;
  const bounds = nonEmptyBlockBounds(lines, inCode, cursorLine);
  if (!bounds) return false;

  let itemLine = -1;
  for (let line = cursorLine; line >= bounds.start; line -= 1) {
    if (parseListItem(lines[line])) {
      itemLine = line;
      break;
    }
  }
  if (itemLine < 0) return false;
  const item = parseListItem(lines[itemLine])!;

  let itemEnd = itemLine;
  for (let line = itemLine + 1; line <= bounds.end; line += 1) {
    const next = parseListItem(lines[line]);
    if (next && next.indent.length <= item.indent.length) break;
    itemEnd = line;
  }

  let replacement: string[];
  let cursorAfter: number;
  let startLine: number;
  let endLine: number;

  if (direction === 'up') {
    let previousLine = -1;
    for (let line = itemLine - 1; line >= bounds.start; line -= 1) {
      const candidate = parseListItem(lines[line]);
      if (!candidate) continue;
      if (candidate.indent.length === item.indent.length) {
        previousLine = line;
        break;
      }
      if (candidate.indent.length < item.indent.length) break;
    }
    if (previousLine < 0) return false;

    const previousBlock = lines.slice(previousLine, itemLine);
    const currentBlock = lines.slice(itemLine, itemEnd + 1);
    replacement = [
      ...lines.slice(bounds.start, previousLine),
      ...currentBlock,
      ...previousBlock,
      ...lines.slice(itemEnd + 1, bounds.end + 1),
    ];
    startLine = bounds.start;
    endLine = bounds.end;
    cursorAfter = previousLine;
  } else {
    let nextLine = -1;
    for (let line = itemEnd + 1; line <= bounds.end; line += 1) {
      const candidate = parseListItem(lines[line]);
      if (!candidate) continue;
      if (candidate.indent.length === item.indent.length) {
        nextLine = line;
        break;
      }
      if (candidate.indent.length < item.indent.length) break;
    }
    if (nextLine < 0) return false;

    let nextEnd = nextLine;
    for (let line = nextLine + 1; line <= bounds.end; line += 1) {
      const candidate = parseListItem(lines[line]);
      if (candidate && candidate.indent.length <= item.indent.length) break;
      nextEnd = line;
    }

    const currentBlock = lines.slice(itemLine, itemEnd + 1);
    const nextBlock = lines.slice(nextLine, nextEnd + 1);
    replacement = [
      ...lines.slice(bounds.start, itemLine),
      ...nextBlock,
      ...currentBlock,
      ...lines.slice(nextEnd + 1, bounds.end + 1),
    ];
    startLine = bounds.start;
    endLine = bounds.end;
    cursorAfter = itemLine + nextBlock.length;
  }

  const newText = replacement.join('\n');
  const originalText = lines.slice(startLine, endLine + 1).join('\n');
  if (newText === originalText) return false;
  editor.replaceRange(
    newText,
    { line: startLine, ch: 0 },
    { line: endLine, ch: lines[endLine].length },
  );
  editor.setCursor({ line: cursorAfter, ch: item.contentStart });
  editor.focus();
  return true;
}

function trimTrailingBlankLines(lines: string[]): { core: string[]; trailing: string[] } {
  let end = lines.length;
  while (end > 0 && lines[end - 1].trim() === '') end -= 1;
  return { core: lines.slice(0, end), trailing: lines.slice(end) };
}

export function moveSection(editor: Editor, direction: LineDirection): boolean {
  const text = editor.getValue();
  const lines = text.split('\n');
  const headings = headingLines(lines);
  if (!headings.length) return false;

  const cursorLine = editor.getCursor('from').line;
  let currentIndex = -1;
  for (let index = 0; index < headings.length; index += 1) {
    if (headings[index].line <= cursorLine) currentIndex = index;
    else break;
  }
  if (currentIndex < 0) return false;
  const current = headings[currentIndex];

  let currentEnd = lines.length - 1;
  for (let index = currentIndex + 1; index < headings.length; index += 1) {
    if (headings[index].level <= current.level) {
      currentEnd = headings[index].line - 1;
      break;
    }
  }

  if (direction === 'up') {
    let previousIndex = -1;
    for (let index = currentIndex - 1; index >= 0; index -= 1) {
      if (headings[index].level < current.level) break;
      if (headings[index].level === current.level) {
        previousIndex = index;
        break;
      }
    }
    if (previousIndex < 0) return false;

    const startLine = headings[previousIndex].line;
    const previousParts = trimTrailingBlankLines(lines.slice(startLine, current.line));
    const currentParts = trimTrailingBlankLines(lines.slice(current.line, currentEnd + 1));
    const separator = previousParts.trailing.length ? previousParts.trailing : [''];
    const newLines = [
      ...currentParts.core,
      ...separator,
      ...previousParts.core,
      ...currentParts.trailing,
    ];
    const newText = newLines.join('\n');
    if (newText === lines.slice(startLine, currentEnd + 1).join('\n')) return false;
    editor.replaceRange(
      newText,
      { line: startLine, ch: 0 },
      { line: currentEnd, ch: lines[currentEnd].length },
    );
    editor.setCursor({ line: startLine, ch: 0 });
    editor.focus();
    return true;
  }

  let nextIndex = -1;
  for (let index = currentIndex + 1; index < headings.length; index += 1) {
    if (headings[index].level < current.level) break;
    if (headings[index].level === current.level) {
      nextIndex = index;
      break;
    }
  }
  if (nextIndex < 0) return false;

  const nextStart = headings[nextIndex].line;
  let nextEnd = lines.length - 1;
  for (let index = nextIndex + 1; index < headings.length; index += 1) {
    if (headings[index].level <= current.level) {
      nextEnd = headings[index].line - 1;
      break;
    }
  }

  const currentParts = trimTrailingBlankLines(lines.slice(current.line, currentEnd + 1));
  const nextParts = trimTrailingBlankLines(lines.slice(nextStart, nextEnd + 1));
  const separator = currentParts.trailing.length ? currentParts.trailing : [''];
  const newLines = [
    ...nextParts.core,
    ...separator,
    ...currentParts.core,
    ...nextParts.trailing,
  ];
  const newText = newLines.join('\n');
  if (newText === lines.slice(current.line, nextEnd + 1).join('\n')) return false;
  editor.replaceRange(
    newText,
    { line: current.line, ch: 0 },
    { line: nextEnd, ch: lines[nextEnd].length },
  );
  editor.setCursor({ line: current.line + nextParts.core.length + separator.length, ch: 0 });
  editor.focus();
  return true;
}

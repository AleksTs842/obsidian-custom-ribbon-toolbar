import { Notice } from 'obsidian';
import type { Editor } from 'obsidian';
import { t, type I18nKey } from '../i18n';
import { BUILTIN_IDS, type BuiltinId } from './builtin-ids';
import { insertBlock } from './insert';
import { codeLineFlags } from '../utils/markdown';

export type TableAlignment = 'default' | 'left' | 'center' | 'right';

export interface NativeTableCommand {
  commandId: string;
  labelKey: I18nKey;
  icon: string;
}

export const NATIVE_TABLE_COMMANDS = {
  rowBefore: { commandId: 'editor:table-row-before', labelKey: 'tableMenu.rowBefore', icon: 'rows-2-plus-top' },
  rowAfter: { commandId: 'editor:table-row-after', labelKey: 'tableMenu.rowAfter', icon: 'rows-2-plus-bottom' },
  rowUp: { commandId: 'editor:table-row-up', labelKey: 'tableMenu.rowUp', icon: 'arrow-up' },
  rowDown: { commandId: 'editor:table-row-down', labelKey: 'tableMenu.rowDown', icon: 'arrow-down' },
  rowCopy: { commandId: 'editor:table-row-copy', labelKey: 'tableMenu.rowCopy', icon: 'copy' },
  rowDelete: { commandId: 'editor:table-row-delete', labelKey: 'tableMenu.rowDelete', icon: 'trash-2' },
  colBefore: { commandId: 'editor:table-col-before', labelKey: 'tableMenu.colBefore', icon: 'columns-2-plus-left' },
  colAfter: { commandId: 'editor:table-col-after', labelKey: 'tableMenu.colAfter', icon: 'columns-2-plus-right' },
  colLeft: { commandId: 'editor:table-col-left', labelKey: 'tableMenu.colLeft', icon: 'arrow-left' },
  colRight: { commandId: 'editor:table-col-right', labelKey: 'tableMenu.colRight', icon: 'arrow-right' },
  colCopy: { commandId: 'editor:table-col-copy', labelKey: 'tableMenu.colCopy', icon: 'copy' },
  colDelete: { commandId: 'editor:table-col-delete', labelKey: 'tableMenu.colDelete', icon: 'trash-2' },
  alignLeft: { commandId: 'editor:table-col-align-left', labelKey: 'tableMenu.alignLeft', icon: 'align-left' },
  alignCenter: { commandId: 'editor:table-col-align-center', labelKey: 'tableMenu.alignCenter', icon: 'align-center' },
  alignRight: { commandId: 'editor:table-col-align-right', labelKey: 'tableMenu.alignRight', icon: 'align-right' },
} as const;

export type NativeTableCommandKey = keyof typeof NATIVE_TABLE_COMMANDS;

const NATIVE_TABLE_COMMAND_MAP = new Map<string, NativeTableCommand>(
  Object.values(NATIVE_TABLE_COMMANDS).map(command => [command.commandId, command]),
);

export function nativeTableCommand(commandId: string | undefined): NativeTableCommand | undefined {
  return commandId ? NATIVE_TABLE_COMMAND_MAP.get(commandId) : undefined;
}

export interface ParsedTable {
  startLine: number;
  endLine: number;
  header: string[];
  alignments: TableAlignment[];
  rows: string[][];
  columnCount: number;
}

interface TableData {
  header: string[];
  alignments: TableAlignment[];
  rows: string[][];
  columnCount: number;
}

function isEscaped(text: string, index: number): boolean {
  let count = 0;
  for (let cursor = index - 1; cursor >= 0 && text[cursor] === '\\'; cursor -= 1) {
    count += 1;
  }
  return count % 2 === 1;
}

/** Split a Markdown table row on unescaped pipes and trim each cell. */
export function splitTableRow(line: string): string[] {
  let text = line.trim();
  if (text.startsWith('|')) text = text.slice(1);
  if (text.endsWith('|') && !isEscaped(text, text.length - 1)) text = text.slice(0, -1);

  const cells: string[] = [];
  let current = '';
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '|' && !isEscaped(text, index)) {
      cells.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  cells.push(current.trim());
  return cells;
}

function parseAlignments(line: string): TableAlignment[] | null {
  if (!line.includes('|')) return null;
  const cells = splitTableRow(line);
  if (!cells.length) return null;
  const alignments: TableAlignment[] = [];
  for (const cell of cells) {
    const value = cell.trim();
    if (!/^:?-{3,}:?$/.test(value)) return null;
    if (value.startsWith(':') && value.endsWith(':')) alignments.push('center');
    else if (value.startsWith(':')) alignments.push('left');
    else if (value.endsWith(':')) alignments.push('right');
    else alignments.push('default');
  }
  return alignments;
}

function normalizeCells(cells: readonly string[], count: number): string[] {
  const result = cells.slice(0, count).map(cell => cell.trim());
  while (result.length < count) result.push('');
  return result;
}

function normalizeAlignments(
  alignments: readonly TableAlignment[],
  count: number,
): TableAlignment[] {
  const result = alignments.slice(0, count);
  while (result.length < count) result.push('default');
  return result;
}

const WIKI_LINK = /!?\[\[[^\]]*\]\]/g;

/** Cheap table-line probe used as a fast pre-filter before parsing. */
export function isTableLine(line: string): boolean {
  return line.replace(WIKI_LINK, '').trim().includes('|');
}

/** Parse every Markdown table in the document, ignoring fenced code. */
export function findTablesInLines(lines: readonly string[]): ParsedTable[] {
  const inCode = codeLineFlags(lines);
  const tables: ParsedTable[] = [];
  let start = 0;

  while (start + 1 < lines.length) {
    if (inCode[start] || !isTableLine(lines[start])) {
      start += 1;
      continue;
    }
    const alignments = parseAlignments(lines[start + 1]);
    if (!alignments) {
      start += 1;
      continue;
    }

    let end = start + 1;
    while (end + 1 < lines.length && !inCode[end + 1] && isTableLine(lines[end + 1])) {
      end += 1;
    }

    const header = splitTableRow(lines[start]);
    const rows: string[][] = [];
    for (let rowLine = start + 2; rowLine <= end; rowLine += 1) {
      rows.push(splitTableRow(lines[rowLine]));
    }
    const columnCount = Math.max(
      header.length,
      alignments.length,
      ...rows.map(row => row.length),
    );
    if (columnCount >= 1) {
      tables.push({
        startLine: start,
        endLine: end,
        header: normalizeCells(header, columnCount),
        alignments: normalizeAlignments(alignments, columnCount),
        rows: rows.map(row => normalizeCells(row, columnCount)),
        columnCount,
      });
    }
    start = end + 1;
  }

  return tables;
}

/** Find a Markdown table that contains the given zero-based line. */
export function findTableInLines(lines: readonly string[], lineNumber: number): ParsedTable | null {
  return findTablesInLines(lines).find(
    table => lineNumber >= table.startLine && lineNumber <= table.endLine,
  ) ?? null;
}

const EDITOR_TABLES = new WeakMap<Editor, { text: string; tables: ParsedTable[] }>();

function tablesForEditor(editor: Editor): ParsedTable[] {
  const text = editor.getValue();
  const cached = EDITOR_TABLES.get(editor);
  if (cached?.text === text) return cached.tables;
  const tables = findTablesInLines(text.split('\n'));
  EDITOR_TABLES.set(editor, { text, tables });
  return tables;
}

export function findTable(editor: Editor): ParsedTable | null {
  const lineNumber = editor.getCursor().line;
  return tablesForEditor(editor).find(
    table => lineNumber >= table.startLine && lineNumber <= table.endLine,
  ) ?? null;
}

export function isEditorInTable(editor: Editor): boolean {
  return findTable(editor) !== null;
}

const ALIGNMENT_MARKERS: Record<TableAlignment, string> = {
  default: '---',
  left: ':---',
  center: ':---:',
  right: '---:',
};

function formatRow(cells: readonly string[]): string {
  return `| ${cells.map(cell => escapeCell(cell.trim())).join(' | ')} |`;
}

/** GFM keeps a row on one line, so pipes are escaped and breaks become `<br>`. */
function escapeCell(text: string): string {
  let result = '';
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '\r') continue;
    if (char === '\n') {
      result += '<br>';
      continue;
    }
    if (char === '|' && !isEscaped(text, index)) {
      result += '\\|';
      continue;
    }
    result += char;
  }
  return result;
}

function formatSeparator(alignments: readonly TableAlignment[]): string {
  return `| ${alignments.map(alignment => ALIGNMENT_MARKERS[alignment]).join(' | ')} |`;
}

function buildTableLines(data: TableData): string[] {
  const lines = [
    formatRow(normalizeCells(data.header, data.columnCount)),
    formatSeparator(normalizeAlignments(data.alignments, data.columnCount)),
  ];
  for (const row of data.rows) {
    lines.push(formatRow(normalizeCells(row, data.columnCount)));
  }
  return lines;
}

export function insertTable(editor: Editor, columns: number, rows: number): boolean {
  const columnCount = Math.max(1, Math.min(Math.floor(columns), 20));
  const rowCount = Math.max(2, Math.min(Math.floor(rows), 100));
  const emptyCells = (): string[] => new Array<string>(columnCount).fill('');
  const data: TableData = {
    header: emptyCells(),
    alignments: new Array<TableAlignment>(columnCount).fill('default'),
    rows: [],
    columnCount,
  };
  for (let row = 1; row < rowCount; row += 1) data.rows.push(emptyCells());
  insertBlock(editor, buildTableLines(data).join('\n'), false, 2);
  return true;
}

function replaceTable(
  editor: Editor,
  table: ParsedTable,
  data: TableData,
  cursor?: { line: number; ch: number },
): boolean {
  const newLines = buildTableLines(data);
  const oldLines = editor.getValue().split('\n').slice(table.startLine, table.endLine + 1);
  const oldText = oldLines.join('\n');
  const newText = newLines.join('\n');
  if (newText === oldText) return false;

  const originalCursor = editor.getCursor();
  const relativeLine = Math.max(
    0,
    Math.min(originalCursor.line - table.startLine, newLines.length - 1),
  );

  editor.replaceRange(
    newText,
    { line: table.startLine, ch: 0 },
    { line: table.endLine, ch: editor.getLine(table.endLine).length },
  );

  const targetLine = cursor
    ? Math.max(table.startLine, Math.min(cursor.line, table.startLine + newLines.length - 1))
    : table.startLine + relativeLine;
  const targetOffset = targetLine - table.startLine;
  const targetText = newLines[targetOffset] ?? '';
  const targetCh = cursor
    ? Math.max(0, Math.min(cursor.ch, targetText.length))
    : Math.min(originalCursor.ch, targetText.length);
  editor.setCursor({ line: targetLine, ch: targetCh });
  editor.focus();
  return true;
}

function columnIndexAt(line: string, ch: number, columnCount: number): number {
  let pipes = 0;
  const limit = Math.min(ch, line.length);
  for (let index = 0; index < limit; index += 1) {
    if (line[index] === '|' && !isEscaped(line, index)) pipes += 1;
  }
  const firstNonSpace = line.search(/\S/);
  const hasLeadingPipe = firstNonSpace >= 0 && line[firstNonSpace] === '|';
  const column = hasLeadingPipe ? pipes - 1 : pipes;
  return Math.max(0, Math.min(column, columnCount - 1));
}

function cursorColumn(editor: Editor, table: ParsedTable): number {
  const cursor = editor.getCursor();
  return columnIndexAt(editor.getLine(cursor.line), cursor.ch, table.columnCount);
}

function cloneData(table: ParsedTable): TableData {
  return {
    header: table.header.slice(),
    alignments: table.alignments.slice(),
    rows: table.rows.map(row => row.slice()),
    columnCount: table.columnCount,
  };
}

export function alignTableColumn(editor: Editor, alignment: TableAlignment): boolean {
  const table = findTable(editor);
  if (!table) return false;
  const column = cursorColumn(editor, table);
  if (table.alignments[column] === alignment) return false;
  const data = cloneData(table);
  data.alignments[column] = alignment;
  const cursor = editor.getCursor();
  return replaceTable(editor, table, data, { line: cursor.line, ch: cursor.ch });
}

export function sortTableRows(editor: Editor, direction: 'asc' | 'desc'): boolean {
  const table = findTable(editor);
  if (!table || table.rows.length < 2) return false;
  const column = cursorColumn(editor, table);
  const sorted = table.rows.slice().sort((left, right) => {
    const leftValue = (left[column] ?? '').trim();
    const rightValue = (right[column] ?? '').trim();
    const result = leftValue.localeCompare(
      rightValue,
      undefined,
      { numeric: true, sensitivity: 'base' },
    );
    return direction === 'asc' ? result : -result;
  });
  if (sorted.every((row, index) => row === table.rows[index])) return false;
  const data = cloneData(table);
  data.rows = sorted;
  return replaceTable(editor, table, data, {
    line: table.startLine + 2,
    ch: 2,
  });
}

export function removeDuplicateRows(editor: Editor): boolean {
  const table = findTable(editor);
  if (!table || table.rows.length < 2) return false;
  const seen = new Set<string>();
  const rows = table.rows.filter(row => {
    const key = row.map(cell => cell.trim().toLocaleLowerCase()).join('\u0001');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (rows.length === table.rows.length) return false;
  const data = cloneData(table);
  data.rows = rows;
  return replaceTable(editor, table, data, {
    line: table.startLine + 2,
    ch: 2,
  });
}

export function transposeTable(editor: Editor): boolean {
  const table = findTable(editor);
  if (!table) return false;
  const matrix = [table.header, ...table.rows.map(row => normalizeCells(row, table.columnCount))]
    .map(row => normalizeCells(row, table.columnCount));
  const transposed: string[][] = [];
  for (let column = 0; column < table.columnCount; column += 1) {
    transposed.push(matrix.map(row => row[column] ?? ''));
  }
  const data: TableData = {
    header: transposed[0] ?? new Array<string>(matrix.length).fill(''),
    alignments: new Array<TableAlignment>(matrix.length).fill('default'),
    rows: transposed.slice(1),
    columnCount: matrix.length,
  };
  return replaceTable(editor, table, data, {
    line: table.startLine,
    ch: 2,
  });
}

export function formatTable(editor: Editor): boolean {
  const table = findTable(editor);
  if (!table) return false;
  return replaceTable(editor, table, cloneData(table));
}

/** Tabs win; commas only when they look like real CSV columns. */
function detectDelimiter(text: string): string | null {
  if (text.includes('\t')) return '\t';
  if (text.includes(';') && !/;\s|\s;/u.test(text)) return ';';
  if (!text.includes(',')) return null;
  if (text.includes('"')) return ',';
  return /,\s|\s,/u.test(text) ? null : ',';
}

/** Quote-aware split; returns null when a quoted field is still open at the end. */
function parseDelimitedRows(text: string, delimiter: string | null): string[][] | null {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char !== '"') {
        cell += char;
        continue;
      }
      if (text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else {
        quoted = false;
      }
      continue;
    }
    if (char === '"' && cell === '') {
      quoted = true;
      continue;
    }
    if (delimiter && char === delimiter) {
      row.push(cell);
      cell = '';
      continue;
    }
    if (char === '\r') continue;
    if (char === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      continue;
    }
    cell += char;
  }
  if (quoted) return null;
  row.push(cell);
  rows.push(row);
  return rows;
}

function parseDelimitedText(text: string): TableData | null {
  const body = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '');
  if (!body.trim()) return null;

  const delimiter = detectDelimiter(body);
  const parsedRows = delimiter === null
    ? body.split('\n').map(line => [line])
    : parseDelimitedRows(body, delimiter);
  if (!parsedRows) return null;
  const rows = parsedRows.map(row => row.map(cell => cell.trim()));
  while (rows.length > 1 && rows[rows.length - 1].every(cell => cell === '')) {
    rows.pop();
  }
  if (rows.length < 2) return null;

  const columnCount = Math.max(...rows.map(row => row.length));
  return {
    header: normalizeCells(rows[0], columnCount),
    alignments: new Array<TableAlignment>(columnCount).fill('default'),
    rows: rows.slice(1).map(row => normalizeCells(row, columnCount)),
    columnCount,
  };
}

export function textToTable(editor: Editor): boolean {
  const selected = editor.getSelection();
  if (!selected.trim()) {
    new Notice(t('notice.selectionRequired'));
    return false;
  }
  const data = parseDelimitedText(selected);
  if (!data) {
    new Notice(t('notice.tableTextFormat'));
    return false;
  }
  const from = editor.getCursor('from');
  const fromOffset = editor.posToOffset(from);
  const trailingNewlines = selected.match(/(?:\r?\n)+$/)?.[0] ?? '';
  editor.replaceSelection(buildTableLines(data).join('\n') + trailingNewlines);
  editor.setCursor(editor.offsetToPos(fromOffset + 2));
  editor.focus();
  return true;
}

export function tableToText(editor: Editor): boolean {
  const table = findTable(editor);
  if (!table) return false;
  const lines = [table.header, ...table.rows]
    .map(row => normalizeCells(row, table.columnCount).join('\t'));
  const text = lines.join('\n');
  const original = editor.getValue().split('\n').slice(table.startLine, table.endLine + 1).join('\n');
  if (text === original) return false;
  editor.replaceRange(
    text,
    { line: table.startLine, ch: 0 },
    { line: table.endLine, ch: editor.getLine(table.endLine).length },
  );
  editor.setCursor({ line: table.startLine, ch: 0 });
  editor.focus();
  return true;
}

export interface TableActionDescriptor {
  id: BuiltinId;
  labelKey: I18nKey;
  descKey: I18nKey;
  /** Localized Obsidian command name; defaults to labelKey. */
  commandNameKey?: I18nKey;
  icon: string;
  requiresTable?: boolean;
  requiresSelection?: boolean;
  run(editor: Editor): boolean;
}

const ALIGN_DEFAULT_ACTION: TableActionDescriptor = {
  id: BUILTIN_IDS.tableAlignDefault,
  labelKey: 'tableMenu.alignDefault',
  descKey: 'desc.tableAlignDefault',
  icon: 'align-justify',
  run: editor => alignTableColumn(editor, 'default'),
};

const SORT_ACTIONS: TableActionDescriptor[] = [
  {
    id: BUILTIN_IDS.tableSortAsc,
    labelKey: 'tableMenu.sortAsc',
    descKey: 'desc.tableSortAsc',
    icon: 'sort-asc',
    run: editor => sortTableRows(editor, 'asc'),
  },
  {
    id: BUILTIN_IDS.tableSortDesc,
    labelKey: 'tableMenu.sortDesc',
    descKey: 'desc.tableSortDesc',
    icon: 'sort-desc',
    run: editor => sortTableRows(editor, 'desc'),
  },
];

const TRANSFORM_ACTIONS: TableActionDescriptor[] = [
  {
    id: BUILTIN_IDS.tableRemoveDuplicates,
    labelKey: 'tableMenu.removeDuplicates',
    descKey: 'desc.tableRemoveDuplicates',
    commandNameKey: 'command.removeDuplicateTableRows',
    icon: 'trash-2',
    run: removeDuplicateRows,
  },
  {
    id: BUILTIN_IDS.tableTranspose,
    labelKey: 'tableMenu.transpose',
    descKey: 'desc.tableTranspose',
    icon: 'move-3d',
    run: transposeTable,
  },
  {
    id: BUILTIN_IDS.tableFormat,
    labelKey: 'tableMenu.format',
    descKey: 'desc.tableFormat',
    icon: 'table',
    run: formatTable,
  },
];

const CONVERT_ACTIONS: TableActionDescriptor[] = [
  {
    id: BUILTIN_IDS.tableTextToTable,
    labelKey: 'tableMenu.textToTable',
    descKey: 'desc.tableTextToTable',
    icon: 'combine',
    requiresTable: false,
    requiresSelection: true,
    run: textToTable,
  },
  {
    id: BUILTIN_IDS.tableTableToText,
    labelKey: 'tableMenu.tableToText',
    descKey: 'desc.tableTableToText',
    icon: 'git-compare-arrows',
    run: tableToText,
  },
];

export const TABLE_ACTIONS: readonly TableActionDescriptor[] = [
  ALIGN_DEFAULT_ACTION,
  ...SORT_ACTIONS,
  ...TRANSFORM_ACTIONS,
  ...CONVERT_ACTIONS,
];

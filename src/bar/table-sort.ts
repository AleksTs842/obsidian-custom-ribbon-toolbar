import { setIcon } from 'obsidian';

type SortDirection = 'asc' | 'desc';

export type TableKeyResolver = (table: HTMLTableElement) => string | null;

interface SortState {
  index: number;
  direction: SortDirection;
}

interface SortMemory {
  headers: string[];
  states: SortState[];
}

interface TableState extends SortMemory {
  originalRows: HTMLTableRowElement[];
  renderedRows: HTMLTableRowElement[];
  headerElements: HTMLTableCellElement[];
}

const TABLE_STATE = new WeakMap<HTMLTableElement, TableState>();
const HEADER_STATE = new WeakMap<HTMLTableCellElement, { sort: string | null; tabindex: string | null }>();
/** Sort state survives table element replacement for the same note. */
const SAVED_SORTS = new Map<string, SortMemory>();

const INDICATOR_CLASS = 'crt-sort-indicator';
const ASC_CLASS = 'crt-sort-asc';
const DESC_CLASS = 'crt-sort-desc';
const MAX_SAVED_SORTS = 500;

function defaultTableKey(): string {
  return '';
}

function headersOf(table: HTMLTableElement): HTMLTableCellElement[] {
  return Array.from(table.tHead?.rows[0]?.cells ?? []);
}

function headerText(cell: HTMLTableCellElement): string {
  let text = '';
  for (const node of Array.from(cell.childNodes)) {
    if (node.nodeType === 1 && (node as Element).classList.contains(INDICATOR_CLASS)) continue;
    text += node.textContent ?? '';
  }
  return text.trim();
}

function readingContainer(table: HTMLTableElement): Element | null {
  return table.closest('.markdown-reading-view, .markdown-preview-view');
}

function savedKey(table: HTMLTableElement, resolveKey: TableKeyResolver): string | null {
  const container = readingContainer(table);
  if (!container) return null;
  const file = resolveKey(table);
  if (file === null) return null;
  const index = Array.from(container.querySelectorAll('table')).indexOf(table);
  if (index < 0) return null;
  return JSON.stringify([file, index]);
}

function loadMemory(table: HTMLTableElement, resolveKey: TableKeyResolver): SortMemory | undefined {
  const key = savedKey(table, resolveKey);
  return key === null ? undefined : SAVED_SORTS.get(key);
}

function saveMemory(table: HTMLTableElement, resolveKey: TableKeyResolver): void {
  const key = savedKey(table, resolveKey);
  const state = TABLE_STATE.get(table);
  if (key === null || !state) return;

  SAVED_SORTS.set(key, {
    headers: headersOf(table).map(headerText),
    states: state.states.map(item => ({ ...item })),
  });
  if (SAVED_SORTS.size > MAX_SAVED_SORTS) {
    const oldest = SAVED_SORTS.keys().next().value;
    if (oldest !== undefined) SAVED_SORTS.delete(oldest);
  }
}

function compareRows(
  left: HTMLTableRowElement,
  right: HTMLTableRowElement,
  states: readonly SortState[],
): number {
  for (const state of states) {
    const leftValue = (left.cells[state.index]?.textContent ?? '').trim();
    const rightValue = (right.cells[state.index]?.textContent ?? '').trim();
    const result = leftValue.localeCompare(rightValue, undefined, {
      numeric: true,
      sensitivity: 'base',
    });
    if (result !== 0) return state.direction === 'asc' ? result : -result;
  }
  return 0;
}

function createIndicator(doc: Document, direction: SortDirection, priority: number | null): HTMLElement {
  const indicator = doc.createElement('span');
  indicator.className = INDICATOR_CLASS;
  indicator.setAttribute('aria-hidden', 'true');

  const icon = doc.createElement('span');
  icon.className = 'crt-sort-icon';
  setIcon(icon, direction === 'asc' ? 'chevron-up' : 'chevron-down');
  indicator.appendChild(icon);

  if (priority !== null) {
    const badge = doc.createElement('span');
    badge.className = 'crt-sort-index';
    badge.textContent = String(priority);
    indicator.appendChild(badge);
  }

  return indicator;
}

function renderSort(
  table: HTMLTableElement,
  headers: readonly HTMLTableCellElement[],
  states: readonly SortState[],
): void {
  for (const header of headers) {
    if (!HEADER_STATE.has(header)) {
      HEADER_STATE.set(header, { sort: header.getAttribute('aria-sort'), tabindex: header.getAttribute('tabindex') });
    }
    header.classList.add('crt-sortable-header');
    header.classList.remove(ASC_CLASS, DESC_CLASS);
    header.setAttribute('aria-sort', 'none');
    header.tabIndex = 0;
    header.querySelectorAll(`.${INDICATOR_CLASS}`).forEach(indicator => indicator.remove());
  }

  const showPriority = states.length > 1;
  states.forEach((state, order) => {
    const header = headers[state.index];
    if (!header) return;
    header.classList.add(state.direction === 'asc' ? ASC_CLASS : DESC_CLASS);
    header.setAttribute(
      'aria-sort',
      state.direction === 'asc' ? 'ascending' : 'descending',
    );
    header.appendChild(createIndicator(header.ownerDocument, state.direction, showPriority ? order + 1 : null));
  });

  const body = table.tBodies[0];
  const state = TABLE_STATE.get(table);
  if (!body || !state) return;

  const rows = state.originalRows.slice();
  if (states.length > 0) rows.sort((left, right) => compareRows(left, right, states));
  reorderRows(body, rows);
  state.renderedRows = rows;
}

function reorderRows(body: HTMLTableSectionElement, rows: readonly HTMLTableRowElement[]): void {
  const active = body.ownerDocument.activeElement as HTMLElement | null;
  const restoreFocus = active && body.contains(active);
  for (let index = 0; index < rows.length; index += 1) {
    const current = body.rows[index];
    if (current !== rows[index]) body.insertBefore(rows[index], current ?? null);
  }
  if (restoreFocus && active.isConnected && body.ownerDocument.activeElement !== active) {
    active.focus?.({ preventScroll: true });
  }
}

function restoreHeader(header: HTMLTableCellElement): void {
  const saved = HEADER_STATE.get(header);
  if (!saved) return;
  header.classList.remove('crt-sortable-header', ASC_CLASS, DESC_CLASS);
  if (saved.sort === null) header.removeAttribute('aria-sort');
  else header.setAttribute('aria-sort', saved.sort);
  if (saved.tabindex === null) header.removeAttribute('tabindex');
  else header.setAttribute('tabindex', saved.tabindex);
  header.querySelectorAll(`.${INDICATOR_CLASS}`).forEach(indicator => indicator.remove());
  HEADER_STATE.delete(header);
}

function currentOriginalRows(table: HTMLTableElement, state?: TableState): HTMLTableRowElement[] {
  const rows = Array.from(table.tBodies[0]?.rows ?? []);
  if (!state) return rows;
  const live = new Set(rows);
  const surviving = state.renderedRows.filter(row => live.has(row));
  if (surviving.length === rows.length && surviving.every((row, index) => row === rows[index])) {
    // Cell updates and row deletions do not change the original order of surviving nodes.
    return state.originalRows.filter(row => live.has(row));
  }
  // Obsidian supplied new rows or a new document order; never reinsert stale nodes.
  return rows;
}

/** Keeps active sorts on the same columns when columns are added, removed or moved. */
function remapStates(memory: SortMemory, headers: readonly string[]): SortState[] {
  const used = new Set<number>();
  const states: SortState[] = [];

  for (const state of memory.states) {
    const label = memory.headers[state.index];
    if (label === undefined) continue;
    let index = -1;
    for (let candidate = 0; candidate < headers.length; candidate += 1) {
      if (headers[candidate] === label && !used.has(candidate)) {
        index = candidate;
        break;
      }
    }
    if (index < 0) continue;
    used.add(index);
    states.push({ index, direction: state.direction });
  }

  return states;
}

function initializeTable(
  table: HTMLTableElement,
  memory: SortMemory | undefined,
  resolveKey: TableKeyResolver,
): void {
  const body = table.tBodies[0];
  if (!body) return;

  const headers = headersOf(table);
  const labels = headers.map(headerText);
  const states = memory ? remapStates(memory, labels) : [];
  const previous = TABLE_STATE.get(table);
  const originalRows = currentOriginalRows(table, previous);
  for (const header of previous?.headerElements ?? []) {
    if (!headers.includes(header)) restoreHeader(header);
  }

  TABLE_STATE.set(table, {
    originalRows,
    renderedRows: Array.from(body.rows),
    headerElements: headers,
    states,
    headers: labels,
  });
  renderSort(table, headers, states);
  saveMemory(table, resolveKey);
}

function headerAt(
  table: HTMLTableElement,
  event: Event,
): { index: number; header: HTMLTableCellElement } | null {
  const target = event.target;
  if (!(target instanceof (table.ownerDocument.defaultView ?? window).Element)) return null;
  const header = target.closest('th');
  if (!header) return null;
  const row = header.parentElement;
  if (!row || row.parentElement !== table.tHead) return null;
  const index = headersOf(table).indexOf(header);
  return index >= 0 ? { index, header } : null;
}

function sortByColumn(
  table: HTMLTableElement,
  index: number,
  event: MouseEvent | KeyboardEvent,
  resolveKey: TableKeyResolver,
): void {
  const win = table.ownerDocument.defaultView ?? window;
  if (event instanceof win.MouseEvent) {
    const target = event.target;
    if (target instanceof win.Element && target.closest('a')) return;

    // Selecting the header text should not re-sort the table.
    const selection = table.ownerDocument.getSelection();
    const header = headersOf(table)[index];
    if (header && selection && !selection.isCollapsed && header.contains(selection.anchorNode)) {
      return;
    }
  }

  let state = TABLE_STATE.get(table);
  if (!state) return;
  initializeTable(table, state, resolveKey);
  state = TABLE_STATE.get(table);
  if (!state) return;

  const existing = state.states.find(item => item.index === index);
  let next: SortDirection | null = 'asc';
  if (existing) next = existing.direction === 'asc' ? 'desc' : null;

  let nextStates: SortState[];
  if (event.shiftKey) {
    nextStates = state.states.filter(item => item.index !== index);
    if (next) nextStates.push({ index, direction: next });
  } else {
    nextStates = next ? [{ index, direction: next }] : [];
  }

  state.states = nextStates;
  renderSort(table, headersOf(table), nextStates);
  saveMemory(table, resolveKey);
}

function applyTableSort(table: HTMLTableElement, resolveKey: TableKeyResolver): void {
  if (!table.tHead || !table.tBodies[0]) return;
  const headers = headersOf(table);
  if (!headers.length) return;

  table.classList.add('crt-sortable-table');

  const state = TABLE_STATE.get(table);
  if (!state) {
    initializeTable(table, loadMemory(table, resolveKey), resolveKey);
    return;
  }

  initializeTable(table, state, resolveKey);
}

/** Handles header clicks and keyboard activation in reading view. */
export function handleReadingTableSortEvent(
  event: MouseEvent | KeyboardEvent,
  resolveKey: TableKeyResolver = defaultTableKey,
): void {
  const target = event.target as Node | null;
  const win = target?.ownerDocument?.defaultView ?? window;
  if (event instanceof win.KeyboardEvent && event.key !== 'Enter' && event.key !== ' ') return;

  if (!(target instanceof win.Element)) return;
  if (target.closest('a, button, input, select, textarea')) return;
  const header = target.closest('th');
  if (!header) return;

  const table = header.closest('table');
  if (!table || !table.closest('.markdown-reading-view, .markdown-preview-view')) return;
  if (!TABLE_STATE.has(table)) {
    applyTableSort(table, resolveKey);
    const restored = TABLE_STATE.get(table);
    // The click only restores a sort that was active before the table was
    // re-rendered; the next click changes its direction.
    if (restored && restored.states.length > 0) {
      if (event instanceof win.KeyboardEvent) event.preventDefault();
      return;
    }
  }

  const hit = headerAt(table, event);
  if (!hit) return;
  if (event instanceof win.KeyboardEvent) event.preventDefault();
  sortByColumn(table, hit.index, event, resolveKey);
}

/** Sorts Markdown tables in reading view without touching the note itself. */
export function applyReadingTableSort(
  root: HTMLElement,
  resolveKey: TableKeyResolver = defaultTableKey,
): void {
  if (!root.closest('.markdown-reading-view, .markdown-preview-view')) return;
  if (root.tagName === 'TABLE') applyTableSort(root as HTMLTableElement, resolveKey);
  root.querySelectorAll<HTMLTableElement>('table').forEach(table => applyTableSort(table, resolveKey));
}

/** Removes sort controls and restores the document row order. */
export function resetReadingTableSort(root: ParentNode, forgetSavedSorts = true): void {
  const tables: HTMLTableElement[] = [];
  if ('tagName' in root && root.tagName === 'TABLE') {
    tables.push(root as HTMLTableElement);
  }
  root.querySelectorAll<HTMLTableElement>('table').forEach(table => tables.push(table));

  for (const table of tables) {
    const state = TABLE_STATE.get(table);
    if (!state && !table.classList.contains('crt-sortable-table')) continue;

    table.classList.remove('crt-sortable-table');

    for (const header of new Set([...headersOf(table), ...(state?.headerElements ?? [])])) restoreHeader(header);

    if (!state) continue;
    const body = table.tBodies[0];
    if (body) {
      reorderRows(body, currentOriginalRows(table, state));
    }
    TABLE_STATE.delete(table);
  }

  if (forgetSavedSorts) SAVED_SORTS.clear();
}

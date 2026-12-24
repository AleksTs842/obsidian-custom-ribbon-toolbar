import { t } from '../i18n';
import { applyIcon, el, focusWithoutScroll } from '../utils/dom';
import { openAnchoredPopover } from '../utils/anchored-popover';

const COLUMNS = 10;
const ROWS = 8;
const MIN_COLUMN = 0;
const MIN_ROW = 1;
const START_COLUMN = 1;
const START_ROW = 1;

export type TablePickHandler = (columns: number, rows: number) => void;

let activeCleanup: (() => void) | null = null;
let activeAnchor: HTMLElement | null = null;

export function closeTableGridPicker(): void {
  const cleanup = activeCleanup;
  activeCleanup = null;
  cleanup?.();
}

export function openTableGridPicker(anchor: HTMLElement, onPick: TablePickHandler): void {
  if (activeAnchor === anchor) {
    closeTableGridPicker();
    return;
  }
  closeTableGridPicker();

  let cleanup = (): void => {};
  const layer = openAnchoredPopover({
    anchor,
    ariaLabel: t('tableGrid.size', { columns: START_COLUMN + 1, rows: START_ROW + 1 }),
    className: 'crt-table-grid-popover',
    onClose: () => cleanup(),
  });
  const popover = layer.root;

  const header = el('div', 'crt-popover-header', popover);
  popover.insertBefore(header, layer.body);
  const title = el('span', 'crt-popover-title', header);
  const close = el('button', 'crt-popover-close', header);
  close.type = 'button';
  close.setAttribute('aria-label', t('common.close'));
  applyIcon(close, 'x');
  close.addEventListener('click', () => cleanup());

  const body = layer.body;
  body.classList.add('crt-table-grid-body');
  const grid = el('div', 'crt-table-grid', body);
  grid.style.setProperty('--crt-table-grid-cols', String(COLUMNS));

  let column = START_COLUMN;
  let row = START_ROW;
  const cells: HTMLButtonElement[] = [];

  function sizeLabel(columns: number, rows: number): string {
    return t('tableGrid.size', { columns: columns + 1, rows: Math.max(MIN_ROW, rows) + 1 });
  }

  function paint(): void {
    const label = sizeLabel(column, row);
    title.textContent = label;
    popover.setAttribute('aria-label', label);
    cells.forEach((cell, index) => {
      const cellColumn = index % COLUMNS;
      const cellRow = Math.floor(index / COLUMNS);
      const picked = cellColumn <= column && cellRow <= row;
      cell.classList.toggle('is-picked', picked);
      cell.tabIndex = picked && cellColumn === column && cellRow === row ? 0 : -1;
    });
  }

  function focusCurrent(): void {
    const cell = cells[row * COLUMNS + column];
    if (cell) focusWithoutScroll(cell);
  }

  function move(nextColumn: number, nextRow: number, focus = false): void {
    column = Math.min(COLUMNS - 1, Math.max(MIN_COLUMN, nextColumn));
    row = Math.min(ROWS - 1, Math.max(MIN_ROW, nextRow));
    paint();
    if (focus) focusCurrent();
  }

  function choose(): void {
    const columns = column + 1;
    const rows = row + 1;
    cleanup();
    onPick(columns, rows);
  }

  for (let index = 0; index < COLUMNS * ROWS; index += 1) {
    const cellColumn = index % COLUMNS;
    const cellRow = Math.floor(index / COLUMNS);
    const cell = el('button', 'crt-table-grid-cell', grid);
    cell.type = 'button';
    cell.setAttribute('aria-label', sizeLabel(cellColumn, cellRow));
    cell.addEventListener('mouseenter', () => move(cellColumn, cellRow, true));
    cell.addEventListener('pointerdown', () => move(cellColumn, cellRow, true));
    cell.addEventListener('click', () => {
      move(cellColumn, cellRow);
      choose();
    });
    cells.push(cell);
  }

  const steps: Record<string, readonly [number, number]> = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
  };

  grid.addEventListener('keydown', event => {
    const step = steps[event.key];
    if (step) {
      event.preventDefault();
      move(column + step[0], row + step[1], true);
    }
  });

  let cleaned = false;
  cleanup = (): void => {
    if (cleaned) return;
    cleaned = true;
    layer.close();
    if (activeCleanup === cleanup) activeCleanup = null;
    if (activeAnchor === anchor) activeAnchor = null;
  };

  activeCleanup = cleanup;
  activeAnchor = anchor;

  paint();
  layer.place();
  focusCurrent();
}

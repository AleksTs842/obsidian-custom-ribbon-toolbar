import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { installDomFactories } from './obsidian-dom';

async function main(): Promise<void> {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    pretendToBeVisual: true,
    url: 'http://localhost/',
  });
  const win = dom.window as unknown as Window & typeof globalThis;
  const doc = win.document;
  installDomFactories(win);

  Object.assign(globalThis, {
    window: win,
    document: doc,
    Node: win.Node,
    Element: win.Element,
    HTMLElement: win.HTMLElement,
    Event: win.Event,
    MouseEvent: win.MouseEvent,
    KeyboardEvent: win.KeyboardEvent,
  });

  const { applyReadingTableSort, handleReadingTableSortEvent, resetReadingTableSort } = await import('../src/bar/table-sort');

  const scopes = new WeakMap<Element, string>();
  const setScope = (element: Element, key: string): void => {
    scopes.set(element, key);
  };
  const resolveKey = (table: HTMLTableElement): string | null => {
    const container = table.closest('.markdown-reading-view');
    return container ? scopes.get(container) ?? null : null;
  };

  doc.addEventListener('click', event => handleReadingTableSortEvent(event, resolveKey));
  doc.addEventListener('keydown', event => handleReadingTableSortEvent(event, resolveKey));

  const container = doc.createElement('div');
  container.className = 'markdown-reading-view';
  doc.body.appendChild(container);
  setScope(container, 'main');
  container.innerHTML = [
    '<table>',
    '<thead><tr><th><strong>Name</strong></th><th>Age</th></tr></thead>',
    '<tbody>',
    '<tr><td>Charlie</td><td>30</td></tr>',
    '<tr><td>Alice</td><td>2</td></tr>',
    '<tr><td>Bob</td><td>10</td></tr>',
    '</tbody>',
    '</table>',
  ].join('');

  const table = container.querySelector('table') as HTMLTableElement;
  applyReadingTableSort(container, resolveKey);

  const headers = Array.from(table.querySelectorAll<HTMLTableCellElement>('thead th'));
  assert.equal(table.classList.contains('crt-sortable-table'), true);
  assert.equal(headers[0].classList.contains('crt-sortable-header'), true);

  const source = doc.createElement('div');
  source.className = 'markdown-source-view';
  source.innerHTML = '<table><thead><tr><th>A</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table>';
  applyReadingTableSort(source, resolveKey);
  assert.equal(
    source.querySelector('table')?.classList.contains('crt-sortable-table'),
    false,
  );
  assert.equal(headers[0].getAttribute('aria-sort'), 'none');
  assert.equal(headers[0].tabIndex, 0);
  assert.ok(headers[0].querySelector('strong'));

  const order = (): string[] =>
    Array.from(table.querySelectorAll<HTMLTableRowElement>('tbody tr')).map(
      row => row.cells[0]?.textContent ?? '',
    );

  assert.deepEqual(order(), ['Charlie', 'Alice', 'Bob']);

  headers[0].click();
  assert.deepEqual(order(), ['Alice', 'Bob', 'Charlie']);
  assert.equal(headers[0].getAttribute('aria-sort'), 'ascending');
  assert.equal(headers[0].classList.contains('crt-sort-asc'), true);
  assert.equal(
    headers[0].querySelector<HTMLElement>('.crt-sort-icon')?.dataset.icon,
    'chevron-up',
  );
  assert.equal(headers[0].textContent?.includes('🔼'), false);
  assert.equal(headers[0].textContent?.includes('🔽'), false);
  assert.ok(headers[0].querySelector('strong'));

  headers[0].click();
  assert.deepEqual(order(), ['Charlie', 'Bob', 'Alice']);
  assert.equal(headers[0].getAttribute('aria-sort'), 'descending');
  assert.equal(headers[0].classList.contains('crt-sort-desc'), true);
  assert.equal(
    headers[0].querySelector<HTMLElement>('.crt-sort-icon')?.dataset.icon,
    'chevron-down',
  );

  headers[0].click();
  assert.deepEqual(order(), ['Charlie', 'Alice', 'Bob']);
  assert.equal(headers[0].getAttribute('aria-sort'), 'none');
  assert.equal(headers[0].querySelector('.crt-sort-indicator'), null);

  headers[1].click();
  assert.deepEqual(order(), ['Alice', 'Bob', 'Charlie']);
  assert.equal(headers[0].querySelector('.crt-sort-indicator'), null);
  assert.equal(headers[1].getAttribute('aria-sort'), 'ascending');

  headers[1].click();
  assert.deepEqual(order(), ['Charlie', 'Bob', 'Alice']);
  headers[1].click();
  assert.deepEqual(order(), ['Charlie', 'Alice', 'Bob']);

  // Shift-click adds a secondary sort and numbers the priorities.
  const multi = doc.createElement('div');
  multi.className = 'markdown-reading-view';
  doc.body.appendChild(multi);
  setScope(multi, 'multi');
  multi.innerHTML = [
    '<table>',
    '<thead><tr><th>Name</th><th>Age</th></tr></thead>',
    '<tbody>',
    '<tr><td>Bob</td><td>30</td></tr>',
    '<tr><td>Alice</td><td>10</td></tr>',
    '<tr><td>Bob</td><td>2</td></tr>',
    '<tr><td>Alice</td><td>20</td></tr>',
    '</tbody>',
    '</table>',
  ].join('');
  const multiTable = multi.querySelector('table') as HTMLTableElement;
  applyReadingTableSort(multi, resolveKey);
  const multiHeaders = Array.from(
    multiTable.querySelectorAll<HTMLTableCellElement>('thead th'),
  );
  const multiOrder = (): string[] =>
    Array.from(multiTable.querySelectorAll<HTMLTableRowElement>('tbody tr')).map(
      row => `${row.cells[0]?.textContent}/${row.cells[1]?.textContent}`,
    );

  multiHeaders[0].click();
  multiHeaders[1].dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
  assert.deepEqual(multiOrder(), ['Alice/10', 'Alice/20', 'Bob/2', 'Bob/30']);
  assert.deepEqual(
    multiHeaders.map(header =>
      header.querySelector('.crt-sort-index')?.textContent ?? '',
    ),
    ['1', '2'],
  );

  multiHeaders[0].dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
  assert.deepEqual(multiOrder(), ['Bob/2', 'Alice/10', 'Alice/20', 'Bob/30']);
  assert.deepEqual(
    multiHeaders.map(header =>
      header.querySelector('.crt-sort-index')?.textContent ?? '',
    ),
    ['2', '1'],
  );

  // Keyboard activation of the same direction cycles it off and restores order.
  multiHeaders[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  assert.deepEqual(multiOrder(), ['Bob/30', 'Alice/10', 'Bob/2', 'Alice/20']);
  assert.equal(multiHeaders[0].getAttribute('aria-sort'), 'none');
  assert.equal(multiHeaders[1].getAttribute('aria-sort'), 'none');

  // A table element reused after a column count change must be re-initialized.
  const changed = doc.createElement('div');
  changed.className = 'markdown-reading-view';
  doc.body.appendChild(changed);
  setScope(changed, 'changed');
  changed.innerHTML = [
    '<table>',
    '<thead><tr><th>Name</th><th>Age</th></tr></thead>',
    '<tbody>',
    '<tr><td>Charlie</td><td>30</td></tr>',
    '<tr><td>Alice</td><td>2</td></tr>',
    '</tbody>',
    '</table>',
  ].join('');
  const changedTable = changed.querySelector('table') as HTMLTableElement;
  applyReadingTableSort(changed, resolveKey);
  const changedRows = (): string[] =>
    Array.from(changedTable.querySelectorAll<HTMLTableRowElement>('tbody tr')).map(
      row => Array.from(row.cells).map(cell => cell.textContent).join('/'),
    );
  changedTable.querySelectorAll<HTMLTableCellElement>('thead th')[0].click();
  assert.deepEqual(changedRows(), ['Alice/2', 'Charlie/30']);

  // Obsidian can replace the contents of the same table element.
  changedTable.querySelector('thead')!.innerHTML =
    '<tr><th>Name</th><th>Age</th><th>City</th></tr>';
  changedTable.querySelector('tbody')!.innerHTML = [
    '<tr><td>Charlie</td><td>30</td><td>Amsterdam</td></tr>',
    '<tr><td>Alice</td><td>2</td><td>Berlin</td></tr>',
  ].join('');
  applyReadingTableSort(changed, resolveKey);

  const changedHeaders = Array.from(
    changedTable.querySelectorAll<HTMLTableCellElement>('thead th'),
  );
  assert.equal(changedHeaders.length, 3);
  // The Name sort survives adding a column.
  assert.equal(changedHeaders[0].getAttribute('aria-sort'), 'ascending');
  assert.ok(changedHeaders[0].querySelector('.crt-sort-indicator'));
  assert.deepEqual(changedRows(), ['Alice/2/Berlin', 'Charlie/30/Amsterdam']);

  changedHeaders[2].click();
  assert.deepEqual(changedRows(), ['Charlie/30/Amsterdam', 'Alice/2/Berlin']);

  // Re-rendering the same content keeps the active sort.
  changedTable.querySelector('tbody')!.innerHTML = [
    '<tr><td>Charlie</td><td>30</td><td>Amsterdam</td></tr>',
    '<tr><td>Alice</td><td>2</td><td>Berlin</td></tr>',
  ].join('');
  applyReadingTableSort(changed, resolveKey);
  assert.deepEqual(changedRows(), ['Charlie/30/Amsterdam', 'Alice/2/Berlin']);
  assert.equal(changedHeaders[2].getAttribute('aria-sort'), 'ascending');

  // Deleting a row keeps the active sort.
  const rowChange = doc.createElement('div');
  rowChange.className = 'markdown-reading-view';
  doc.body.appendChild(rowChange);
  setScope(rowChange, 'row');
  rowChange.innerHTML = [
    '<table>',
    '<thead><tr><th>Name</th><th>Age</th></tr></thead>',
    '<tbody>',
    '<tr><td>Charlie</td><td>30</td></tr>',
    '<tr><td>Alice</td><td>2</td></tr>',
    '<tr><td>Bob</td><td>10</td></tr>',
    '</tbody>',
    '</table>',
  ].join('');
  const rowTable = rowChange.querySelector('table') as HTMLTableElement;
  applyReadingTableSort(rowChange, resolveKey);
  const rowHeaders = Array.from(rowTable.querySelectorAll<HTMLTableCellElement>('thead th'));
  const rowOrder = (): string[] =>
    Array.from(rowTable.querySelectorAll<HTMLTableRowElement>('tbody tr')).map(
      row => row.cells[0]?.textContent ?? '',
    );
  rowHeaders[0].click();
  assert.deepEqual(rowOrder(), ['Alice', 'Bob', 'Charlie']);

  rowTable.querySelector('tbody')!.innerHTML = [
    '<tr><td>Charlie</td><td>30</td></tr>',
    '<tr><td>Alice</td><td>2</td></tr>',
  ].join('');
  applyReadingTableSort(rowChange, resolveKey);
  assert.deepEqual(rowOrder(), ['Alice', 'Charlie']);
  assert.equal(rowHeaders[0].getAttribute('aria-sort'), 'ascending');

  // Deleting a column before the sorted one keeps the sort on its column.
  const columnChange = doc.createElement('div');
  columnChange.className = 'markdown-reading-view';
  doc.body.appendChild(columnChange);
  setScope(columnChange, 'column');
  columnChange.innerHTML = [
    '<table>',
    '<thead><tr><th>Name</th><th>Age</th><th>City</th></tr></thead>',
    '<tbody>',
    '<tr><td>Charlie</td><td>30</td><td>Prague</td></tr>',
    '<tr><td>Alice</td><td>2</td><td>Berlin</td></tr>',
    '<tr><td>Bob</td><td>10</td><td>Amsterdam</td></tr>',
    '</tbody>',
    '</table>',
  ].join('');
  const columnTable = columnChange.querySelector('table') as HTMLTableElement;
  applyReadingTableSort(columnChange, resolveKey);
  const columnOrder = (): string[] =>
    Array.from(columnTable.querySelectorAll<HTMLTableRowElement>('tbody tr')).map(
      row => Array.from(row.cells).map(cell => cell.textContent).join('/'),
    );
  columnTable.querySelectorAll<HTMLTableCellElement>('thead th')[2].click();
  assert.deepEqual(columnOrder(), ['Bob/10/Amsterdam', 'Alice/2/Berlin', 'Charlie/30/Prague']);

  columnTable.querySelector('thead')!.innerHTML = '<tr><th>Age</th><th>City</th></tr>';
  columnTable.querySelector('tbody')!.innerHTML = [
    '<tr><td>30</td><td>Prague</td></tr>',
    '<tr><td>2</td><td>Berlin</td></tr>',
    '<tr><td>10</td><td>Amsterdam</td></tr>',
  ].join('');
  applyReadingTableSort(columnChange, resolveKey);

  const columnHeaders = Array.from(
    columnTable.querySelectorAll<HTMLTableCellElement>('thead th'),
  );
  assert.equal(columnHeaders.length, 2);
  assert.equal(columnHeaders[1].getAttribute('aria-sort'), 'ascending');
  assert.ok(columnHeaders[1].querySelector('.crt-sort-indicator'));
  assert.deepEqual(columnOrder(), ['10/Amsterdam', '2/Berlin', '30/Prague']);

  // A table replaced without a postprocessor pass still sorts on first click.
  const lazy = doc.createElement('div');
  lazy.className = 'markdown-reading-view';
  doc.body.appendChild(lazy);
  setScope(lazy, 'lazy');
  lazy.innerHTML = [
    '<table>',
    '<thead><tr><th>Name</th><th>Age</th></tr></thead>',
    '<tbody>',
    '<tr><td>Charlie</td><td>30</td></tr>',
    '<tr><td>Alice</td><td>2</td></tr>',
    '</tbody>',
    '</table>',
  ].join('');
  const lazyTable = lazy.querySelector('table') as HTMLTableElement;
  lazyTable.querySelectorAll<HTMLTableCellElement>('thead th')[0].click();
  assert.equal(lazyTable.classList.contains('crt-sortable-table'), true);
  assert.deepEqual(
    Array.from(lazyTable.querySelectorAll<HTMLTableRowElement>('tbody tr')).map(
      row => row.cells[0]?.textContent ?? '',
    ),
    ['Alice', 'Charlie'],
  );

  // A replaced table element inherits the active sort of the same table.
  const replaced = doc.createElement('div');
  replaced.className = 'markdown-reading-view';
  doc.body.appendChild(replaced);
  setScope(replaced, 'replaced');
  const replacedMarkup = (ages: string[]): string => [
    '<table>',
    '<thead><tr><th>Name</th><th>Age</th></tr></thead>',
    '<tbody>',
    '<tr><td>Charlie</td><td>30</td></tr>',
    ...ages,
    '</tbody>',
    '</table>',
  ].join('');
  replaced.innerHTML = replacedMarkup(['<tr><td>Alice</td><td>2</td></tr>', '<tr><td>Bob</td><td>10</td></tr>']);
  applyReadingTableSort(replaced, resolveKey);
  const replacedOrder = (): string[] =>
    Array.from(replaced.querySelectorAll<HTMLTableRowElement>('tbody tr')).map(
      row => row.cells[0]?.textContent ?? '',
    );
  replaced.querySelectorAll<HTMLTableCellElement>('thead th')[0].click();
  assert.deepEqual(replacedOrder(), ['Alice', 'Bob', 'Charlie']);

  // Replace the whole table element, as Obsidian does on a re-render.
  replaced.innerHTML = replacedMarkup(['<tr><td>Alice</td><td>2</td></tr>']);
  applyReadingTableSort(replaced, resolveKey);
  assert.deepEqual(replacedOrder(), ['Alice', 'Charlie']);
  assert.equal(
    replaced.querySelectorAll<HTMLTableCellElement>('thead th')[0].getAttribute('aria-sort'),
    'ascending',
  );

  // Even without the postprocessor pass, the first click restores the sort.
  replaced.innerHTML = replacedMarkup(['<tr><td>Alice</td><td>2</td></tr>']);
  replaced.querySelectorAll<HTMLTableCellElement>('thead th')[0].click();
  assert.deepEqual(replacedOrder(), ['Alice', 'Charlie']);
  assert.equal(
    replaced.querySelectorAll<HTMLTableCellElement>('thead th')[0].getAttribute('aria-sort'),
    'ascending',
  );

  // The next click changes the direction.
  replaced.querySelectorAll<HTMLTableCellElement>('thead th')[0].click();
  assert.deepEqual(replacedOrder(), ['Charlie', 'Alice']);
  assert.equal(
    replaced.querySelectorAll<HTMLTableCellElement>('thead th')[0].getAttribute('aria-sort'),
    'descending',
  );

  // Deleting the sorted column drops only that sort.
  replaced.innerHTML = [
    '<table>',
    '<thead><tr><th>Age</th></tr></thead>',
    '<tbody>',
    '<tr><td>30</td></tr>',
    '<tr><td>2</td></tr>',
    '</tbody>',
    '</table>',
  ].join('');
  applyReadingTableSort(replaced, resolveKey);
  assert.equal(
    replaced.querySelectorAll<HTMLTableCellElement>('thead th')[0].getAttribute('aria-sort'),
    'none',
  );
  assert.equal(replaced.querySelector('.crt-sort-indicator'), null);

  // Disabling table sorting restores the document order and removes the UI.
  const disabled = doc.createElement('div');
  disabled.className = 'markdown-reading-view';
  doc.body.appendChild(disabled);
  setScope(disabled, 'disabled');
  disabled.innerHTML = [
    '<table>',
    '<thead><tr><th>Name</th><th>Age</th></tr></thead>',
    '<tbody>',
    '<tr><td>Charlie</td><td>30</td></tr>',
    '<tr><td>Alice</td><td>2</td></tr>',
    '</tbody>',
    '</table>',
  ].join('');
  const disabledTable = disabled.querySelector('table') as HTMLTableElement;
  applyReadingTableSort(disabled, resolveKey);
  disabledTable.querySelectorAll<HTMLTableCellElement>('thead th')[0].click();
  assert.deepEqual(
    Array.from(disabledTable.querySelectorAll<HTMLTableRowElement>('tbody tr')).map(
      row => row.cells[0]?.textContent ?? '',
    ),
    ['Alice', 'Charlie'],
  );

  resetReadingTableSort(disabled);
  assert.deepEqual(
    Array.from(disabledTable.querySelectorAll<HTMLTableRowElement>('tbody tr')).map(
      row => row.cells[0]?.textContent ?? '',
    ),
    ['Charlie', 'Alice'],
  );
  assert.equal(disabledTable.classList.contains('crt-sortable-table'), false);
  const disabledHeader = disabledTable.querySelector<HTMLTableCellElement>('thead th');
  assert.equal(disabledHeader?.classList.contains('crt-sortable-header'), false);
  assert.equal(disabledHeader?.hasAttribute('aria-sort'), false);
  assert.equal(disabledHeader?.hasAttribute('tabindex'), false);
  assert.equal(disabledHeader?.querySelector('.crt-sort-indicator'), null);

  applyReadingTableSort(disabled, resolveKey);
  assert.deepEqual(
    Array.from(disabledTable.querySelectorAll<HTMLTableRowElement>('tbody tr')).map(
      row => row.cells[0]?.textContent ?? '',
    ),
    ['Charlie', 'Alice'],
  );

  // Sorting keeps the exact DOM nodes, event listeners, form state and focus.
  const interactive = doc.createElement('div');
  interactive.className = 'markdown-reading-view';
  doc.body.appendChild(interactive);
  setScope(interactive, 'interactive');
  interactive.innerHTML = '<table><thead><tr><th tabindex="-1" aria-sort="other">Name</th><th>Control</th></tr></thead>'
    + '<tbody><tr><td>Z</td><td><button>Run</button><input value="initial"></td></tr><tr><td>A</td><td>Other</td></tr></tbody></table>';
  const interactiveTable = interactive.querySelector('table')!;
  const originalRows = Array.from(interactiveTable.tBodies[0].rows);
  const interactiveHeader = interactiveTable.tHead!.rows[0].cells[0];
  const originalButton = interactive.querySelector('button')!;
  const originalInput = interactive.querySelector('input')!;
  let clicks = 0;
  originalButton.addEventListener('click', () => { clicks += 1; });
  originalInput.value = 'edited value';
  originalInput.focus();
  originalInput.setSelectionRange(2, 5);
  applyReadingTableSort(interactive, resolveKey);
  assert.equal(interactive.querySelector('button'), originalButton);
  assert.equal(interactive.querySelector('input'), originalInput);
  for (let index = 0; index < 3; index += 1) {
    interactiveHeader.click();
    originalButton.click();
    assert.equal(interactive.querySelector('button'), originalButton);
    assert.equal(originalInput.value, 'edited value');
    assert.equal(doc.activeElement, originalInput);
    assert.equal(originalInput.selectionStart, 2);
    assert.equal(originalInput.selectionEnd, 5);
  }
  assert.equal(clicks, 3);
  assert.deepEqual(Array.from(interactiveTable.tBodies[0].rows), originalRows);
  interactiveHeader.click();
  resetReadingTableSort(interactive);
  assert.deepEqual(Array.from(interactiveTable.tBodies[0].rows), originalRows);
  assert.equal(interactiveHeader.getAttribute('tabindex'), '-1');
  assert.equal(interactiveHeader.getAttribute('aria-sort'), 'other');
  originalButton.click();
  assert.equal(clicks, 4);

  // Text updates and deletion of a live row must not turn the sorted order into the baseline.
  applyReadingTableSort(interactive, resolveKey);
  interactiveHeader.click();
  originalRows[0].cells[0].textContent = 'Y';
  applyReadingTableSort(interactive, resolveKey);
  resetReadingTableSort(interactive);
  assert.deepEqual(Array.from(interactiveTable.tBodies[0].rows), originalRows);
  applyReadingTableSort(interactive, resolveKey);
  interactiveHeader.click();
  originalRows[1].remove();
  resetReadingTableSort(interactive);
  assert.deepEqual(Array.from(interactiveTable.tBodies[0].rows), [originalRows[0]]);

  // Re-rendering identical content replaces node identity; preserve the new handlers.
  applyReadingTableSort(interactive, resolveKey);
  const body = interactiveTable.tBodies[0];
  body.innerHTML = '<tr><td>Y</td><td><button>Run</button><input value="new"></td></tr>';
  const newRow = body.rows[0];
  const newButton = body.querySelector('button')!;
  let newClicks = 0;
  newButton.addEventListener('click', () => { newClicks += 1; });
  applyReadingTableSort(interactive, resolveKey);
  newButton.click();
  resetReadingTableSort(interactive);
  assert.equal(body.rows[0], newRow);
  assert.equal(body.querySelector('button'), newButton);
  assert.equal(newClicks, 1);
  assert.equal(originalRows[0].isConnected, false);

  // Disabling before the next postprocessor pass must not restore stale rows either.
  applyReadingTableSort(interactive, resolveKey);
  body.innerHTML = '<tr><td>Replacement</td><td>New content</td></tr>';
  const replacement = body.rows[0];
  resetReadingTableSort(interactive);
  assert.equal(body.rows[0], replacement);
  assert.equal(body.textContent, 'ReplacementNew content');

  // Reordered source rows become the new baseline even when their text did not change.
  body.innerHTML = '<tr><td>Z</td></tr><tr><td>A</td></tr>';
  applyReadingTableSort(interactive, resolveKey);
  const sourceRows = Array.from(body.rows);
  body.insertBefore(sourceRows[1], sourceRows[0]);
  applyReadingTableSort(interactive, resolveKey);
  interactiveHeader.click();
  resetReadingTableSort(interactive);
  assert.deepEqual(Array.from(body.rows), [sourceRows[1], sourceRows[0]]);

  // Constructors and selections must come from the table's window.
  const secondary = new JSDOM('<div class="markdown-reading-view"><table><thead><tr><th>Name</th></tr></thead>'
    + '<tbody><tr><td>Z</td></tr><tr><td>A</td></tr></tbody></table></div>');
  const secondaryDoc = secondary.window.document;
  installDomFactories(secondary.window);
  const secondaryRoot = secondaryDoc.querySelector<HTMLElement>('div')!;
  const secondaryTable = secondaryDoc.querySelector('table')!;
  const secondaryRows = Array.from(secondaryTable.tBodies[0].rows);
  secondaryDoc.addEventListener('click', event => handleReadingTableSortEvent(event));
  secondaryDoc.addEventListener('keydown', event => handleReadingTableSortEvent(event));
  applyReadingTableSort(secondaryRoot);
  secondaryTable.tHead!.rows[0].cells[0].dispatchEvent(new secondary.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  assert.equal(secondaryTable.tBodies[0].rows[0], secondaryRows[1]);
  const secondaryIndicators = secondaryTable.querySelectorAll('.crt-sort-indicator');
  assert.equal(secondaryIndicators.length, 1);
  const secondaryIcon = secondaryTable.querySelector('.crt-sort-icon');
  assert.equal(secondaryIcon?.ownerDocument, secondaryDoc);
  assert.ok(secondaryIcon instanceof secondary.window.HTMLElement);
  assert.equal(secondaryTable.querySelector('.crt-sort-indicator')?.ownerDocument, secondaryDoc);
  assert.ok(secondaryIndicators[0] instanceof secondary.window.HTMLElement);
  resetReadingTableSort(secondaryRoot);
  assert.deepEqual(Array.from(secondaryTable.tBodies[0].rows), secondaryRows);
  secondary.window.close();
  dom.window.close();
  console.log('ALL TABLE SORT TESTS PASS');
}

void main().catch(error => {
  console.error(error);
  process.exit(1);
});

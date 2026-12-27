import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { addIcon, getIconIds, MarkdownView, Modal, removeIcon } from 'obsidian';
import type { App } from 'obsidian';
import CustomRibbonToolbarPlugin from '../src/main';
import { createDefaultConfig } from '../src/config/defaults';
import { applyReadingTableSort } from '../src/bar/table-sort';
import { applyIcon, iconExists, normalizeIconName, resolveIconName } from '../src/utils/dom';
import { ConfirmModal } from '../src/modals/confirm';
import { PromptModal } from '../src/modals/prompt';
import { ImportSettingsModal } from '../src/modals/import-settings';
import { FilePickerModal } from '../src/pickers/file';
import { ToolbarSearchModal } from '../src/palette/modal';
import { showPreview } from '../src/modals/preview';
import { openParamModal } from '../src/modals/params';
import { openAnchoredPopover } from '../src/utils/anchored-popover';
import { openPropertiesPopover, closePropertiesPopover } from '../src/actions/properties';
import { setEditMode } from '../src/actions/view';
import { installDomFactories } from './obsidian-dom';

function makeTable(doc: Document) {
  const root = doc.createElement('div');
  root.className = 'markdown-reading-view';
  root.innerHTML = '<table><thead><tr><th tabindex="-1">Name</th></tr></thead>'
    + '<tbody><tr><td>Z</td></tr><tr><td>A</td></tr></tbody></table>';
  doc.body.appendChild(root);
  const table = root.querySelector('table')!;
  const rows = Array.from(table.tBodies[0].rows);
  const header = table.tHead!.rows[0].cells[0];
  applyReadingTableSort(root);
  return { root, table, rows, header };
}

function trackDocumentListeners(doc: Document) {
  const listeners = new Map<string, Set<unknown>>();
  const add = doc.addEventListener.bind(doc);
  const remove = doc.removeEventListener.bind(doc);
  doc.addEventListener = ((type: string, listener: EventListener, options?: boolean | AddEventListenerOptions) => {
    if (type === 'click' || type === 'keydown') {
      const set = listeners.get(type) ?? new Set();
      set.add(listener);
      listeners.set(type, set);
    }
    add(type, listener, options);
  }) as typeof doc.addEventListener;
  doc.removeEventListener = ((type: string, listener: EventListener, options?: boolean | EventListenerOptions) => {
    listeners.get(type)?.delete(listener);
    remove(type, listener, options);
  }) as typeof doc.removeEventListener;
  return (type: string): number => listeners.get(type)?.size ?? 0;
}

async function main(): Promise<void> {
  const dom = new JSDOM('<!doctype html><html><body></body></html>');
  const secondary = new JSDOM('<!doctype html><html><body></body></html>');
  const win = dom.window as unknown as Window & typeof globalThis;
  installDomFactories(win);
  installDomFactories(secondary.window as unknown as NonNullable<Document['defaultView']>);
  Object.assign(globalThis, { window: win, document: win.document, Element: win.Element, Node: win.Node });
  win.HTMLElement.prototype.addClass = function (...classes: string[]): void { this.classList.add(...classes); };
  win.HTMLElement.prototype.setText = function (text: string): void { this.textContent = text; };
  const mainListeners = trackDocumentListeners(document);
  const secondaryListeners = trackDocumentListeners(secondary.window.document);

  const handlers = new Map<string, Set<(...args: unknown[]) => void>>();
  let active: MarkdownView | null = null;
  const workspace = {
    containerEl: document.body,
    getLeavesOfType: () => [],
    getActiveViewOfType: () => active,
    onLayoutReady: (callback: () => void) => callback(),
    on: (name: string, callback: (...args: unknown[]) => void) => {
      const callbacks = handlers.get(name) ?? new Set();
      callbacks.add(callback);
      handlers.set(name, callbacks);
      return { name, callback };
    },
  };
  const emit = (name: string, ...args: unknown[]): void => {
    for (const callback of handlers.get(name) ?? []) callback(...args);
  };
  const app = { workspace, vault: {}, metadataCache: {} } as unknown as App;
  const manifest = { id: 'custom-ribbon-toolbar', name: 'Custom Ribbon Toolbar' } as never;

  // Existing native/third-party icons are not owned by this plugin.
  addIcon('third-party-icon', '<svg/>');
  addIcon('crt-pickaxe', '<svg/>');
  const beforeIcons = new Set(getIconIds());
  const plugin = new CustomRibbonToolbarPlugin(app, manifest);
  await plugin.onload();
  assert.equal(mainListeners('click'), 1);
  assert.equal(mainListeners('keydown'), 1);
  const ownedIcons = getIconIds().filter(id => !beforeIcons.has(id));
  assert.ok(ownedIcons.length > 0);
  assert.ok(ownedIcons.every(id => id.startsWith('crt-')));
  assert.equal(resolveIconName('rows-2-plus-top'), 'crt-rows-2-plus-top');
  assert.equal(normalizeIconName('crt-rows-2-plus-top'), 'rows-2-plus-top');
  const icon = document.createElement('span');
  applyIcon(icon, 'rows-2-plus-top');
  assert.equal(icon.dataset.icon, 'crt-rows-2-plus-top');
  assert.equal(resolveIconName('combine'), 'combine', 'native icon is preferred');

  const mainTable = makeTable(document);
  mainTable.header.click();
  assert.equal(mainTable.table.tBodies[0].rows[0], mainTable.rows[1]);
  emit('window-open', {}, secondary.window);
  emit('window-open', {}, secondary.window);
  assert.equal(secondaryListeners('click'), 1, 'duplicate window notifications do not add handlers');
  const secondTable = makeTable(secondary.window.document);
  secondTable.header.click();
  assert.equal(secondTable.table.tBodies[0].rows[0], secondTable.rows[1]);
  emit('window-close', {}, secondary.window);
  assert.equal(secondaryListeners('click'), 0);
  assert.deepEqual(Array.from(secondTable.table.tBodies[0].rows), secondTable.rows);
  secondTable.header.click();
  assert.deepEqual(Array.from(secondTable.table.tBodies[0].rows), secondTable.rows);
  emit('window-open', {}, secondary.window);
  secondTable.header.click();
  assert.equal(secondTable.table.tBodies[0].rows[0], secondTable.rows[1]);

  plugin.settings.reading.tableSort = false;
  plugin.refreshBars();
  for (const fixture of [mainTable, secondTable]) {
    fixture.header.click();
    assert.deepEqual(Array.from(fixture.table.tBodies[0].rows), fixture.rows);
    assert.equal(fixture.header.hasAttribute('aria-sort'), false);
  }
  plugin.settings.reading.tableSort = true;
  plugin.refreshBars();
  mainTable.header.click();
  secondTable.header.click();
  assert.equal(mainTable.table.tBodies[0].rows[0], mainTable.rows[1]);
  assert.equal(secondTable.table.tBodies[0].rows[0], secondTable.rows[1]);

  // Nested plugin dialogs, suggestion dialogs, and pending promises all belong to the plugin.
  const foreign = new Modal(app);
  foreign.open();
  const prompt = new PromptModal(app, { title: 'Name', onSubmit() {} });
  const confirm = new ConfirmModal(app, { title: 'Confirm', message: 'Confirm', onConfirm() {} });
  const files = new FilePickerModal(app, () => {});
  const importSettings = new ImportSettingsModal(app, plugin);
  prompt.open();
  confirm.open();
  files.open();
  importSettings.open();
  let focusCalls = 0;
  const promptInput = prompt.contentEl.querySelector('input')!;
  promptInput.focus = () => { focusCalls += 1; };
  const preview = showPreview({ app, titleKey: 'preview.title', before: 'a', after: 'b', stats: { count: 1 } });
  const params = openParamModal({ app, titleKey: 'preview.title', specs: [], values: {} });

  active = new MarkdownView(app);
  document.body.appendChild(active.containerEl);
  let chosen = 0;
  const search = new ToolbarSearchModal(app, plugin, active, {
    visibleTabIds: plugin.settings.tabs
      .filter(tab => !tab.hidden && tab.context !== 'table')
      .map(tab => tab.id),
    onChoose: () => { chosen += 1; },
  });
  search.open();
  const item = search.getSuggestions('')[0];
  assert.ok(item);
  search.onChooseSuggestion(item);

  plugin.onunload();
  plugin.onunload();
  assert.equal(await preview, false);
  assert.equal(await params, null);
  for (const modal of [prompt, confirm, files, importSettings, search]) assert.equal(modal.modalEl.isConnected, false);
  assert.equal(foreign.modalEl.isConnected, true, 'other plugins/core dialogs stay open');
  assert.equal(mainListeners('click'), 0);
  assert.equal(mainListeners('keydown'), 0);
  assert.equal(secondaryListeners('click'), 0);
  assert.equal(secondaryListeners('keydown'), 0);
  for (const fixture of [mainTable, secondTable]) {
    assert.deepEqual(Array.from(fixture.table.tBodies[0].rows), fixture.rows);
    assert.equal(fixture.header.getAttribute('tabindex'), '-1');
    assert.equal(fixture.header.hasAttribute('aria-sort'), false);
    assert.equal(fixture.table.classList.contains('crt-sortable-table'), false);
    fixture.header.click();
    assert.deepEqual(Array.from(fixture.table.tBodies[0].rows), fixture.rows);
  }
  assert.deepEqual(new Set(getIconIds()), beforeIcons);
  assert.equal(iconExists('rows-2-plus-top'), false, 'icon cache is invalidated on unload');
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(focusCalls, 0, 'closed dialogs cancel delayed focus');
  assert.equal(chosen, 0, 'a queued palette action cannot execute after unload');
  assert.equal(await showPreview({ app, titleKey: 'preview.title', before: '', after: '', stats: { count: 0 } }), false);
  assert.equal(document.querySelector('.crt-preview-modal'), null, 'late callbacks cannot reopen dialogs');

  const reloaded = new CustomRibbonToolbarPlugin(app, manifest);
  await reloaded.onload();
  assert.equal(mainListeners('click'), 1);
  const newPrompt = new PromptModal(app, { title: 'Reloaded', onSubmit() {} });
  newPrompt.open();
  assert.equal(newPrompt.modalEl.isConnected, true);
  mainTable.header.click();
  assert.equal(mainTable.table.tBodies[0].rows[0], mainTable.rows[1]);
  reloaded.onunload();
  assert.equal(newPrompt.modalEl.isConnected, false);
  assert.equal(mainListeners('click'), 0);
  assert.deepEqual(new Set(getIconIds()), beforeIcons);

  // Late loadData completion must not recreate UI or register icons after unload.
  const lateApp = { workspace, vault: {}, metadataCache: {} } as unknown as App;
  const late = new CustomRibbonToolbarPlugin(lateApp, manifest);
  let finishLoad!: (data: unknown) => void;
  late.loadData = () => new Promise(resolve => { finishLoad = resolve; });
  const loading = late.onload();
  late.onunload();
  finishLoad(createDefaultConfig());
  await loading;
  assert.equal(mainListeners('click'), 0);
  assert.deepEqual(new Set(getIconIds()), beforeIcons);
  assert.equal(document.querySelector('.crt-viewbar'), null);

  // Opening Properties must run the previous popover's cleanup, not just remove its DOM.
  let popoverClosed = 0;
  const anchor = document.createElement('button');
  document.body.appendChild(anchor);
  openAnchoredPopover({ anchor, ariaLabel: 'Test', onClose: () => { popoverClosed += 1; } });
  const propertiesView = new MarkdownView(app);
  const propertiesAnchor = document.createElement('button');
  document.body.appendChild(propertiesAnchor);
  openPropertiesPopover(plugin, propertiesView, propertiesAnchor);
  assert.equal(popoverClosed, 1);
  assert.ok(document.querySelector('.crt-properties-popover'));
  closePropertiesPopover();

  const normalView = new MarkdownView(app);
  document.body.appendChild(normalView.containerEl);
  normalView.setMode('preview');
  let normalChanged = 0;
  const normalEditor = normalView.editor as unknown as { focusCount: number; scrollIntoView: () => void };
  let normalScrolls = 0;
  normalEditor.scrollIntoView = () => { normalScrolls += 1; };
  await setEditMode(normalView, () => { normalChanged += 1; });
  assert.equal(normalView.getMode(), 'source');
  assert.equal(normalChanged, 1);
  assert.equal(normalEditor.focusCount, 1);
  assert.equal(normalScrolls, 1);
  normalView.containerEl.remove();

  const abortView = new MarkdownView(app);
  document.body.appendChild(abortView.containerEl);
  abortView.setMode('preview');
  let setStateCalls = 0;
  let resolveState = (): void => {};
  abortView.setState = () => {
    setStateCalls += 1;
    return new Promise<void>(resolve => { resolveState = resolve; });
  };
  let abortChanged = 0;
  const abortEditor = abortView.editor as unknown as { focusCount: number; scrollIntoView: () => void };
  let abortScrolls = 0;
  abortEditor.scrollIntoView = () => { abortScrolls += 1; };
  const controller = new AbortController();
  const editPromise = setEditMode(abortView, () => { abortChanged += 1; }, controller.signal);
  controller.abort();
  resolveState();
  await editPromise;
  assert.equal(setStateCalls, 1);
  assert.equal(abortChanged, 0);
  assert.equal(abortEditor.focusCount, 0);
  assert.equal(abortScrolls, 0);
  abortView.containerEl.remove();

  const detachedView = new MarkdownView(app);
  detachedView.setMode('preview');
  let detachedChanged = 0;
  const detachedEditor = detachedView.editor as unknown as { focusCount: number; scrollIntoView: () => void };
  let detachedScrolls = 0;
  detachedEditor.scrollIntoView = () => { detachedScrolls += 1; };
  await setEditMode(detachedView, () => { detachedChanged += 1; });
  assert.equal(detachedView.getMode(), 'source');
  assert.equal(detachedChanged, 0);
  assert.equal(detachedEditor.focusCount, 0);
  assert.equal(detachedScrolls, 0);

  foreign.close();
  removeIcon('third-party-icon');
  removeIcon('crt-pickaxe');
  secondary.window.close();
  dom.window.close();
  console.log('ALL LIFECYCLE TESTS PASS');
}

void main().catch(error => { console.error(error); process.exitCode = 1; });

import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { MarkdownView, Menu } from 'obsidian';
import type { App } from 'obsidian';
import CustomRibbonToolbarPlugin from '../src/main';
import { createDefaultConfig } from '../src/config/defaults';
import { openPropertiesPopover } from '../src/actions/properties';
import { openTableGridPicker } from '../src/actions/table-grid';
import { openColorPicker } from '../src/actions/color-picker';
import { openFontFamilyPicker } from '../src/actions/font-picker';
import { closeAnchoredPopover } from '../src/utils/anchored-popover';
import { showMenuAt, closeActiveMenu } from '../src/utils/menu';
import { updateButtonActiveStates } from '../src/bar/button';
import { PromptModal } from '../src/modals/prompt';
import { downloadText } from '../src/utils/download';
import { asEditor, MockEditor } from './editor-stub';
import { copySelection, pastePlainText } from '../src/actions/clipboard';
import { installDomFactories } from './obsidian-dom';

function prepareWindow(win: Window & typeof globalThis) {
  installDomFactories(win);
  win.HTMLElement.prototype.addClass = function (...classes: string[]): void { this.classList.add(...classes); };
  win.HTMLElement.prototype.removeClass = function (...classes: string[]): void { this.classList.remove(...classes); };
  win.HTMLElement.prototype.empty = function (): void { this.replaceChildren(); };
  win.HTMLElement.prototype.setText = function (text: string): void { this.textContent = text; };

  const resizeObservers = new Set<ResizeObserver>();
  win.ResizeObserver = class {
    observe(): void { resizeObservers.add(this); }
    unobserve(): void {}
    disconnect(): void { resizeObservers.delete(this); }
  };
  const mutations = new Set<MutationObserver>();
  const NativeObserver = win.MutationObserver;
  win.MutationObserver = class extends NativeObserver {
    observe(target: Node, options?: MutationObserverInit): void {
      assert.equal(target.ownerDocument, win.document);
      mutations.add(this);
      super.observe(target, options);
    }
    disconnect(): void {
      mutations.delete(this);
      super.disconnect();
    }
  };
  const frames = new Set<number>();
  const request = win.requestAnimationFrame.bind(win);
  const cancel = win.cancelAnimationFrame.bind(win);
  win.requestAnimationFrame = callback => {
    const id = request(time => { frames.delete(id); callback(time); });
    frames.add(id);
    return id;
  };
  win.cancelAnimationFrame = id => { frames.delete(id); cancel(id); };

  const listeners = new Map<string, Set<unknown>>();
  const add = win.document.addEventListener.bind(win.document);
  const remove = win.document.removeEventListener.bind(win.document);
  win.document.addEventListener = ((type: string, listener: EventListener, options?: boolean | AddEventListenerOptions) => {
    const set = listeners.get(type) ?? new Set();
    set.add(listener);
    listeners.set(type, set);
    add(type, listener, options);
  }) as typeof win.document.addEventListener;
  win.document.removeEventListener = ((type: string, listener: EventListener, options?: boolean | EventListenerOptions) => {
    listeners.get(type)?.delete(listener);
    remove(type, listener, options);
  }) as typeof win.document.removeEventListener;
  return { resizeObservers, mutations, frames, count: (type: string) => listeners.get(type)?.size ?? 0 };
}

function makeView(app: App, doc: Document, path: string): MarkdownView {
  const view = new MarkdownView(app);
  view.containerEl = doc.createElement('div');
  view.contentEl = doc.createElement('div');
  view.containerEl.appendChild(view.contentEl);
  doc.body.appendChild(view.containerEl);
  view.file!.path = path;
  view.editor = asEditor(new MockEditor('alpha beta'));
  view.editor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 5 });
  return view;
}

function assertWindowElements(root: HTMLElement, win: Window & typeof globalThis): void {
  assert.ok(root instanceof win.HTMLElement);
  assert.equal(root.ownerDocument, win.document, `${root.className}: root belongs to another document`);
  for (const element of root.querySelectorAll('*')) {
    assert.ok(element instanceof win.Element, `${root.className}: ${element.tagName}.${element.className} belongs to another window`);
    assert.equal(
      element.ownerDocument,
      win.document,
      `${root.className}: ${element.tagName}.${element.className} belongs to another document`,
    );
  }
}

async function main(): Promise<void> {
  const mainDom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true });
  const otherDom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true });
  const primary = mainDom.window as unknown as Window & typeof globalThis;
  const secondary = otherDom.window as unknown as Window & typeof globalThis;
  const mainResources = prepareWindow(primary);
  const otherResources = prepareWindow(secondary);
  Object.assign(globalThis, {
    window: primary, document: primary.document, activeDocument: primary.document,
    Element: primary.Element, HTMLElement: primary.HTMLElement, Node: primary.Node,
  });
  const handlers = new Map<string, Set<(...args: unknown[]) => void>>();
  let views: MarkdownView[] = [];
  let active: MarkdownView | null = null;
  const workspace = {
    containerEl: primary.document.body,
    getLeavesOfType: (type: string) => type === 'markdown' ? views.map(view => ({ view })) : [],
    getActiveViewOfType: () => active,
    onLayoutReady: (callback: () => void) => callback(),
    on: (name: string, callback: (...args: unknown[]) => void) => {
      const callbacks = handlers.get(name) ?? new Set();
      callbacks.add(callback);
      handlers.set(name, callbacks);
      return { name, callback };
    },
    offref: (ref: { name: string; callback: (...args: unknown[]) => void }) => {
      handlers.get(ref.name)?.delete(ref.callback);
    },
  };
  const emit = (name: string, ...args: unknown[]): void => {
    for (const callback of [...(handlers.get(name) ?? [])]) callback(...args);
  };
  const app = {
    workspace,
    vault: { getFileByPath: (path: string) => views.find(view => view.file?.path === path)?.file ?? null },
    metadataCache: {},
  } as unknown as App;
  const first = makeView(app, primary.document, 'first.md');
  const second = makeView(app, secondary.document, 'second.md');
  views = [first, second];
  active = second;
  const plugin = new CustomRibbonToolbarPlugin(app, { id: 'custom-ribbon-toolbar', name: 'Custom Ribbon Toolbar' } as never);
  const settings = createDefaultConfig();
  settings.reading.tableSort = false;
  settings.reading.hideProperties = true;
  settings.floating.enabled = true;
  plugin.loadData = async () => settings;
  await plugin.onload();
  const assertViewBarBeforeContent = (view: MarkdownView): void => {
    const bars = view.containerEl.querySelectorAll<HTMLElement>(':scope > .crt-viewbar');
    assert.equal(bars.length, 1);
    const bar = bars[0];
    assert.equal(bar.nextSibling, view.contentEl);
    assert.equal(bar.querySelectorAll(':scope > .crt-ribbon').length, 1);
    assert.equal(bar.querySelectorAll(':scope > .crt-compact').length, 1);
    assert.deepEqual(
      Array.from(bar.children)
        .filter(child => child.classList.contains('crt-ribbon') || child.classList.contains('crt-compact'))
        .map(child => (child.classList.contains('crt-ribbon') ? 'crt-ribbon' : 'crt-compact')),
      ['crt-ribbon', 'crt-compact'],
    );
  };
  for (const [view, win] of [[first, primary], [second, secondary]] as const) {
    assertWindowElements(view.containerEl.querySelector<HTMLElement>('.crt-viewbar')!, win);
    assertWindowElements(view.containerEl.querySelector<HTMLElement>('.crt-floating')!, win);
    assertViewBarBeforeContent(view);
    assert.ok(win.document.body.classList.contains('crt-hide-reading-properties'));
  }
  assert.equal(mainResources.resizeObservers.size, 1);
  assert.equal(otherResources.resizeObservers.size, 1);
  assert.equal(mainResources.mutations.size, 1);
  assert.equal(otherResources.mutations.size, 1);
  assert.equal(mainResources.count('selectionchange'), 1);
  assert.equal(otherResources.count('selectionchange'), 1);
  assert.ok(mainResources.frames.size > 0 && otherResources.frames.size > 0);

  // Clipboard access must use the focused document's navigator.
  let copied = '';
  let primaryClipboardCalls = 0;
  Object.defineProperty(primary.navigator, 'clipboard', {
    configurable: true, value: { writeText: async () => { primaryClipboardCalls += 1; }, readText: async () => 'wrong window' },
  });
  Object.defineProperty(secondary.navigator, 'clipboard', {
    configurable: true, value: { writeText: async (text: string) => { copied = text; }, readText: async () => 'other' },
  });
  const context = { app, plugin, view: second, editor: second.editor, button: second.containerEl };
  await copySelection(context);
  assert.equal(copied, 'alpha');
  await pastePlainText(context);
  assert.equal(second.editor.getValue(), 'other beta');
  assert.equal(primaryClipboardCalls, 0);
  second.editor = asEditor(new MockEditor('alpha beta'));
  second.editor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 5 });

  // Ribbon tab snapshots stay scoped to each view and its own document window.
  {
    const manager = (plugin as unknown as {
      barManager: { getVisibleRibbonTabIds(view: MarkdownView): readonly string[] };
    }).barManager;
    const firstEditor = first.editor as unknown as MockEditor;
    const secondEditor = second.editor as unknown as MockEditor;
    const tableText = 'plain\n| A |\n| --- |\n| 1 |';

    firstEditor.text = tableText;
    firstEditor.setCursor({ line: 3, ch: 1 });
    secondEditor.text = 'plain';
    secondEditor.setCursor({ line: 0, ch: 0 });
    assert.ok(manager.getVisibleRibbonTabIds(first).includes('table'));
    assert.ok(!manager.getVisibleRibbonTabIds(second).includes('table'));

    firstEditor.text = 'plain';
    firstEditor.setCursor({ line: 0, ch: 0 });
    secondEditor.text = tableText;
    secondEditor.setCursor({ line: 3, ch: 1 });
    assert.ok(!manager.getVisibleRibbonTabIds(first).includes('table'));
    assert.ok(manager.getVisibleRibbonTabIds(second).includes('table'));
    const firstRibbon = first.containerEl.querySelector('.crt-ribbon');
    const secondRibbon = second.containerEl.querySelector('.crt-ribbon');
    assert.equal(firstRibbon?.querySelector('.crt-tab[data-tab-id="table"]'), null);
    assert.ok(secondRibbon?.querySelector('.crt-tab[data-tab-id="table"]'));
    assert.equal(secondRibbon?.querySelectorAll('.crt-tab').length, 5);

    firstEditor.text = 'alpha beta';
    firstEditor.setCursor({ line: 0, ch: 0 });
    secondEditor.text = 'alpha beta';
    secondEditor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 5 });
  }

  // A selection in the secondary document drives only its active floating toolbar.
  const selectedElement = secondary.document.createElement('div');
  selectedElement.className = 'cm-editor';
  second.contentEl.appendChild(selectedElement);
  const selectionRect = { top: 200, left: 100, right: 300, bottom: 220, width: 200, height: 20 } as DOMRect;
  second.contentEl.getBoundingClientRect = () => ({ top: 0, left: 0, right: 800, bottom: 600, width: 800, height: 600 } as DOMRect);
  const selectionBar = second.containerEl.querySelector<HTMLElement>('.crt-floating')!;
  selectionBar.getBoundingClientRect = () => ({ top: 0, left: 0, right: 200, bottom: 40, width: 200, height: 40 } as DOMRect);
  secondary.document.getSelection = (() => ({
    isCollapsed: false, rangeCount: 1,
    getRangeAt: () => ({ commonAncestorContainer: selectedElement, getClientRects: () => [selectionRect] }),
  })) as never;
  primary.document.getSelection = () => null;
  secondary.document.dispatchEvent(new secondary.Event('selectionchange'));
  await new Promise(resolve => setTimeout(resolve, 160));
  assert.equal(selectionBar.classList.contains('is-visible'), true);
  assert.equal(first.containerEl.querySelector('.crt-floating')!.classList.contains('is-visible'), false);
  active = null;
  secondary.document.dispatchEvent(new secondary.Event('selectionchange'));
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(selectionBar.classList.contains('is-visible'), false, 'no active Markdown view means no floating toolbar');
  active = second;

  // A reading-toolbar toggle applies to every document even with table sorting disabled.
  second.containerEl.querySelector<HTMLButtonElement>('.crt-compact [data-builtin-id="hide-reading-properties"]')!.click();
  assert.equal(plugin.settings.reading.hideProperties, false);
  assert.equal(primary.document.body.classList.contains('crt-hide-reading-properties'), false);
  assert.equal(secondary.document.body.classList.contains('crt-hide-reading-properties'), false);
  primary.document.body.classList.add('crt-hide-reading-properties');
  const compact = second.containerEl.querySelector<HTMLElement>('.crt-compact')!;
  updateButtonActiveStates(compact, second);
  assert.equal(compact.querySelector('[data-builtin-id="hide-reading-properties"]')!.getAttribute('aria-pressed'), 'false');

  const anchor = secondary.document.createElement('button');
  secondary.document.body.appendChild(anchor);
  const properties = (): HTMLElement => {
    openPropertiesPopover(plugin, second, anchor);
    const root = secondary.document.querySelector<HTMLElement>('.crt-properties-popover');
    assert.ok(root);
    assert.equal(primary.document.querySelector('.crt-properties-popover'), null);
    assert.equal(root.querySelectorAll(':scope > .crt-popover-body').length, 1);
    assert.equal(root.querySelector(':scope > .crt-popover-body')?.ownerDocument, secondary.document);
    assertWindowElements(root, secondary);
    return root;
  };
  const baselinePointer = otherResources.count('pointerdown');
  const baselineKeys = otherResources.count('keydown');
  const propertiesRoot = properties();
  primary.document.dispatchEvent(new primary.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(propertiesRoot.isConnected, true, 'Escape in another window does not close the popover');
  const grip = propertiesRoot.querySelector<HTMLElement>('.crt-properties-resize')!;
  grip.dispatchEvent(new secondary.MouseEvent('pointerdown', { button: 0, clientX: 10, clientY: 10, bubbles: true }));
  assert.equal(otherResources.count('pointermove'), 1);
  assert.equal(mainResources.count('pointermove'), 0);
  secondary.document.dispatchEvent(new secondary.MouseEvent('pointermove', { clientX: 40, clientY: 40 }));
  assert.ok(propertiesRoot.style.width);
  secondary.document.dispatchEvent(new secondary.KeyboardEvent('keydown', { key: 'Escape' }));
  assert.equal(propertiesRoot.isConnected, false);
  assert.equal(otherResources.count('pointermove'), 0);
  assert.equal(otherResources.count('pointerdown'), baselinePointer);
  assert.equal(otherResources.count('keydown'), baselineKeys);

  // All four popovers share the initiating window, fullscreen host and cleanup.
  const fullscreen = secondary.document.createElement('div');
  secondary.document.body.appendChild(fullscreen);
  fullscreen.appendChild(anchor);
  Object.defineProperty(secondary.document, 'fullscreenElement', { configurable: true, value: fullscreen });
  assert.equal(properties().parentElement, fullscreen);
  let picked: number[] = [];
  openTableGridPicker(anchor, (cols, rows) => { picked = [cols, rows]; });
  assert.equal(secondary.document.querySelector('.crt-properties-popover'), null);
  const grid = secondary.document.querySelector<HTMLElement>('.crt-table-grid-popover')!;
  assert.equal(grid.parentElement, fullscreen);
  assertWindowElements(grid, secondary);
  grid.querySelector<HTMLElement>('.crt-table-grid')!.dispatchEvent(new secondary.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  grid.querySelector<HTMLButtonElement>('[tabindex="0"]')!.click();
  assert.deepEqual(picked, [3, 2]);
  assert.equal(grid.isConnected, false);
  openColorPicker({ plugin, editor: second.editor, anchor, kind: 'font' });
  const color = secondary.document.querySelector<HTMLElement>('.crt-color-popover')!;
  assert.ok(color);
  assert.equal(color.parentElement, fullscreen);
  assertWindowElements(color, secondary);
  let mainFontReads = 0;
  let otherFontReads = 0;
  Object.assign(primary, { queryLocalFonts: async () => { mainFontReads += 1; return []; } });
  Object.assign(secondary, { queryLocalFonts: async function (this: Window) {
    assert.equal(this, secondary);
    otherFontReads += 1;
    return [];
  } });
  openFontFamilyPicker({ plugin, view: second, editor: second.editor, anchor });
  const font = secondary.document.querySelector<HTMLElement>('.crt-font-popover')!;
  assert.ok(font);
  assert.equal(font.parentElement, fullscreen);
  assertWindowElements(font, secondary);
  assert.equal(color.isConnected, false);
  assert.equal(mainFontReads, 0);
  assert.equal(otherFontReads, 1);
  secondary.dispatchEvent(new secondary.Event('pagehide'));
  assert.equal(font.isConnected, false);
  assert.equal(otherResources.count('pointerdown'), baselinePointer);
  Object.defineProperty(secondary.document, 'fullscreenElement', { configurable: true, value: null });

  // Menus use the anchor document, and unrelated documents cannot close them.
  const menu = new Menu();
  let menuDoc: Document | undefined;
  const showAt = menu.showAtPosition.bind(menu);
  menu.showAtPosition = (position, doc) => { menuDoc = doc; return showAt(position, doc); };
  showMenuAt(menu, anchor);
  assert.equal(menuDoc, secondary.document);
  closeActiveMenu(primary.document);
  assert.equal((menu as unknown as { hidden: boolean }).hidden, false);
  closeActiveMenu(secondary.document);
  assert.equal((menu as unknown as { hidden: boolean }).hidden, true);

  // Download links are created in the export dialog's document.
  let downloadedIn: Document | null = null;
  let downloadedConnected = false;
  let downloadedName: string | null = null;
  let downloadedHref: string | null = null;
  const click = secondary.HTMLAnchorElement.prototype.click;
  try {
    secondary.HTMLAnchorElement.prototype.click = function (): void {
      downloadedIn = this.ownerDocument;
      downloadedConnected = this.isConnected;
      downloadedName = this.download;
      downloadedHref = this.href;
    };
    downloadText('settings.json', '{}', secondary.document);
  } finally {
    secondary.HTMLAnchorElement.prototype.click = click;
  }
  assert.equal(downloadedIn, secondary.document);
  assert.equal(downloadedConnected, true);
  assert.equal(downloadedName, 'settings.json');
  assert.ok(downloadedHref?.startsWith('blob:'));
  assert.equal(primary.document.querySelector('.crt-download-link'), null);
  assert.equal(secondary.document.querySelector('.crt-download-link'), null);

  // Moving an existing MarkdownView requires replacing the bars and their window subscriptions.
  const oldBar = second.containerEl.querySelector<HTMLElement>('.crt-viewbar')!;
  const oldFloating = second.containerEl.querySelector<HTMLElement>('.crt-floating')!;
  const toolbarAnchor = oldBar.querySelector<HTMLElement>('[data-builtin-id="properties-popover"]')!;
  openPropertiesPopover(plugin, second, toolbarAnchor);
  const movingMenu = new Menu();
  showMenuAt(movingMenu, toolbarAnchor);
  primary.document.body.appendChild(second.containerEl);
  plugin.refreshBars();
  assert.equal(oldBar.isConnected, false);
  assert.equal(oldFloating.isConnected, false);
  assert.equal(secondary.document.querySelector('.crt-properties-popover'), null);
  assert.equal((movingMenu as unknown as { hidden: boolean }).hidden, true);
  assertWindowElements(second.containerEl.querySelector<HTMLElement>('.crt-viewbar')!, primary);
  assertWindowElements(second.containerEl.querySelector<HTMLElement>('.crt-floating')!, primary);
  assertViewBarBeforeContent(second);
  assert.equal(otherResources.resizeObservers.size, 0);
  assert.equal(otherResources.mutations.size, 0);
  assert.equal(otherResources.count('selectionchange'), 0);
  assert.equal(otherResources.frames.size, 0);
  assert.equal(mainResources.resizeObservers.size, 2);
  assert.equal(mainResources.mutations.size, 2);
  assert.equal(mainResources.count('selectionchange'), 2);

  const third = makeView(app, secondary.document, 'third.md');
  views.push(third);
  plugin.refreshBars();
  const thirdBar = third.containerEl.querySelector<HTMLElement>('.crt-viewbar');
  const thirdFloating = third.containerEl.querySelector<HTMLElement>('.crt-floating');
  assert.ok(thirdBar);
  assert.ok(thirdFloating);
  assert.equal(thirdBar.isConnected, true);
  assert.equal(thirdFloating.isConnected, true);
  assertWindowElements(thirdBar, secondary);
  assertWindowElements(thirdFloating, secondary);
  assert.equal(otherResources.count('selectionchange'), 1);
  assert.equal(otherResources.resizeObservers.size, 1);
  assert.equal(otherResources.mutations.size, 1);

  // Window closure only closes UI in that window, then unload cleans both documents.
  const kept = new PromptModal(app, { title: 'Primary', onSubmit() {} });
  kept.open();
  const closed = new PromptModal(app, { title: 'Secondary', onSubmit() {} });
  secondary.document.adoptNode(closed.modalEl);
  closed.open();
  secondary.document.body.appendChild(closed.modalEl);
  openTableGridPicker(anchor, () => {});
  views = views.filter(view => view !== third);
  emit('window-close', {}, secondary);
  assert.equal(closed.modalEl.isConnected, false);
  assert.equal(kept.modalEl.isConnected, true);
  assert.equal(thirdBar.isConnected, false);
  assert.equal(thirdFloating.isConnected, false);
  assert.equal(third.containerEl.querySelector('.crt-viewbar'), null);
  assert.equal(third.containerEl.querySelector('.crt-floating'), null);
  assert.equal(secondary.document.querySelector('.crt-viewbar'), null);
  assert.equal(secondary.document.querySelector('.crt-floating'), null);
  assert.equal(secondary.document.querySelector('.crt-popover'), null);
  assert.equal(otherResources.count('selectionchange'), 0);
  assert.equal(otherResources.count('pointerdown'), 0);
  assert.equal(otherResources.count('keydown'), 0);
  assert.equal(otherResources.count('scroll'), 0);
  assert.equal(otherResources.count('click'), 0);
  assert.equal(otherResources.resizeObservers.size, 0);
  assert.equal(otherResources.mutations.size, 0);
  assert.equal(otherResources.frames.size, 0);
  assert.equal(primary.document.querySelectorAll('.crt-viewbar').length, 2);
  assert.equal(primary.document.querySelectorAll('.crt-floating').length, 2);
  assert.equal(first.containerEl.querySelectorAll(':scope > .crt-viewbar').length, 1);
  assert.equal(second.containerEl.querySelectorAll(':scope > .crt-viewbar').length, 1);
  assert.equal(mainResources.count('selectionchange'), 2);
  assert.equal(secondary.document.body.classList.contains('crt-hide-reading-properties'), false);
  plugin.settings.reading.hideProperties = true;
  plugin.refreshBars();
  plugin.onunload();
  assert.equal(kept.modalEl.isConnected, false);
  assert.equal(primary.document.body.classList.contains('crt-hide-reading-properties'), false);
  for (const resources of [mainResources, otherResources]) {
    assert.equal(resources.resizeObservers.size, 0);
    assert.equal(resources.mutations.size, 0);
    assert.equal(resources.frames.size, 0);
    assert.equal(resources.count('selectionchange'), 0);
    assert.equal(resources.count('pointerdown'), 0);
    assert.equal(resources.count('keydown'), 0);
  }
  closeAnchoredPopover();
  await new Promise(resolve => setTimeout(resolve, 0));
  mainDom.window.close();
  otherDom.window.close();
  console.log('ALL MULTI WINDOW TESTS PASS');
}

void main().catch(error => { console.error(error); process.exitCode = 1; });

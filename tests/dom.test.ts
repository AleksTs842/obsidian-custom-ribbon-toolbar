import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import type { ButtonConfig, MenuItemConfig } from '../src/types';
import { installDomFactories } from './obsidian-dom';

async function main(): Promise<void> {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    pretendToBeVisual: true,
    url: 'http://localhost/',
  });

  const win = dom.window as unknown as Window & typeof globalThis;
  const doc = win.document;

  Object.assign(globalThis, {
    window: win,
    document: doc,
    Node: win.Node,
    Element: win.Element,
    HTMLElement: win.HTMLElement,
    Event: win.Event,
    KeyboardEvent: win.KeyboardEvent,
    MouseEvent: win.MouseEvent,
    MutationObserver: win.MutationObserver,
    requestAnimationFrame: (callback: FrameRequestCallback) => win.setTimeout(() => callback(Date.now()), 0),
    cancelAnimationFrame: (id: number) => win.clearTimeout(id),
    ResizeObserver: class {
      observe(): void {}
      disconnect(): void {}
    },
  });

  const proto = win.HTMLElement.prototype as unknown as Record<string, unknown>;
  proto.addClass = function (this: HTMLElement, cls: string): void { this.classList.add(cls); };
  proto.removeClass = function (this: HTMLElement, cls: string): void { this.classList.remove(cls); };
  proto.toggleClass = function (this: HTMLElement, cls: string, value?: boolean): void { this.classList.toggle(cls, value); };
  proto.empty = function (this: HTMLElement): void { this.replaceChildren(); };
  proto.setText = function (this: HTMLElement, text: string): void { this.textContent = text; };
  proto.appendText = function (this: HTMLElement, text: string): void { this.appendChild(this.ownerDocument.createTextNode(text)); };
  installDomFactories(win);
  proto.createSpan = function (
    this: HTMLElement,
    options?: string | { cls?: string; text?: string },
  ): HTMLElement {
    return (this as unknown as {
      createEl(tag: string, opts?: string | { cls?: string; text?: string }): HTMLElement;
    }).createEl('span', options);
  };

  const factoryParent = doc.createElement('div');
  let callbackParent: Node | null = factoryParent;
  let callbackElement: HTMLElement | null = null;
  const factoryChild = factoryParent.createEl(
    'section',
    { cls: ['factory', 'child'], text: 'Factory text' },
    element => {
      callbackParent = element.parentNode;
      callbackElement = element;
    },
  );
  assert.equal(callbackParent, null);
  assert.equal(callbackElement, factoryChild);
  assert.equal(factoryParent.childNodes.length, 1);
  assert.equal(factoryParent.firstElementChild, factoryChild);
  assert.equal(factoryChild.className, 'factory child');
  assert.equal(factoryChild.textContent, 'Factory text');
  assert.equal(factoryChild.ownerDocument, doc);

  const divParent = doc.createElement('div');
  let divCallbackParent: Node | null = divParent;
  const divChild = divParent.createDiv({ cls: 'factory-div' }, element => {
    divCallbackParent = element.parentNode;
  });
  assert.equal(divCallbackParent, null);
  assert.equal(divParent.childNodes.length, 1);
  assert.equal(divParent.firstElementChild, divChild);
  assert.equal(divChild.tagName, 'DIV');
  assert.equal(divChild.className, 'factory-div');
  assert.equal(divChild.ownerDocument, doc);

  const emptyText = doc.createElement('div').createDiv({ text: '' });
  assert.equal(emptyText.textContent, '');
  const fragment = doc.createDocumentFragment();
  fragment.appendChild(doc.createTextNode('Fragment text'));
  const fragmentChild = doc.createElement('div').createDiv({ text: fragment });
  assert.equal(fragmentChild.textContent, 'Fragment text');
  assert.equal(fragmentChild.childNodes.length, 1);

  const { createDefaultConfig } = await import('../src/config/defaults');
  const { setLanguage, t } = await import('../src/i18n');
  const { RibbonView } = await import('../src/bar/ribbon');
  const { CompactBar } = await import('../src/bar/compact');
  const { updateButtonActiveStates } = await import('../src/bar/button');
  const { isSidebarViewVisible, searchPanelState, toggleSidebarView } = await import('../src/utils/view-state');
  const { LayoutPreview } = await import('../src/settings/preview');
  const { CommandsSettingsPage } = await import('../src/settings/commands-page');
  const { ReadingSettingsPage } = await import('../src/settings/reading-page');
  const { FloatingSettingsPage } = await import('../src/settings/floating-page');
  const { CustomRibbonToolbarSettingTab } = await import('../src/settings/tab');
  const { CommandPickerModal } = await import('../src/pickers/command');
  const { IconPickerModal } = await import('../src/pickers/icon');
  const { BuiltinPickerModal } = await import('../src/pickers/builtin');
  const { MenuEditorModal } = await import('../src/modals/menu-editor');
  const { ToolbarButtonsModal } = await import('../src/modals/toolbar-buttons');
  const { ExportSettingsModal } = await import('../src/modals/export-settings');
  const { ImportSettingsModal } = await import('../src/modals/import-settings');
  const { serializeSettings } = await import('../src/config/transfer');
  const { defaultIconForButton } = await import('../src/settings/default-icon');
  const { formatHotkey, hotkeysForCommand } = await import('../src/utils/hotkeys');
  const { el } = await import('../src/utils/dom');
  const obsidian = await import('obsidian');

  const elParent = doc.createElement('div');
  const elChild = el('span', 'el-child', elParent, '<b>text</b>');
  assert.equal(elParent.childNodes.length, 1);
  assert.equal(elParent.firstElementChild, elChild);
  assert.equal(elChild.className, 'el-child');
  assert.equal(elChild.textContent, '<b>text</b>');
  assert.equal(elChild.querySelector('b'), null);
  assert.equal(elChild.ownerDocument, doc);

  const detached = el('div', 'el-detached', undefined, '');
  assert.equal(detached.parentNode, null);
  assert.equal(detached.className, 'el-detached');
  assert.equal(detached.textContent, '');
  assert.equal(detached.ownerDocument, doc);
  const detachedLiteral = el('div', undefined, undefined, '<b>text</b>');
  assert.equal(detachedLiteral.parentNode, null);
  assert.equal(detachedLiteral.textContent, '<b>text</b>');
  assert.equal(detachedLiteral.querySelector('b'), null);

  const commands = [
    { id: 'editor:undo', name: 'Undo', icon: 'undo-2' },
    { id: 'editor:redo', name: 'Redo', icon: 'redo-2' },
    { id: 'editor:open-search', name: 'Search current file', icon: 'search' },
    { id: 'markdown:toggle-preview', name: 'Toggle reading view', icon: 'book-open' },
    { id: 'outline:open', name: 'Outline: Show outline', icon: 'list-tree' },
    { id: 'editor:table-row-before', name: 'Table: Add row above', icon: 'arrow-up' },
    { id: 'editor:table-row-after', name: 'Table: Add row below', icon: 'arrow-down' },
    { id: 'editor:table-row-up', name: 'Table: Move row up', icon: 'arrow-up' },
    { id: 'editor:table-row-down', name: 'Table: Move row down', icon: 'arrow-down' },
    { id: 'editor:table-row-copy', name: 'Table: Duplicate row', icon: 'copy' },
    { id: 'editor:table-row-delete', name: 'Table: Delete row', icon: 'trash-2' },
    { id: 'editor:table-col-before', name: 'Table: Add column left', icon: 'arrow-left' },
    { id: 'editor:table-col-after', name: 'Table: Add column right', icon: 'arrow-right' },
    { id: 'editor:table-col-left', name: 'Table: Move column left', icon: 'arrow-left' },
    { id: 'editor:table-col-right', name: 'Table: Move column right', icon: 'arrow-right' },
    { id: 'editor:table-col-copy', name: 'Table: Duplicate column', icon: 'copy' },
    { id: 'editor:table-col-delete', name: 'Table: Delete column', icon: 'trash-2' },
    { id: 'editor:table-col-align-left', name: 'Table: Align column left', icon: 'align-left' },
    { id: 'editor:table-col-align-center', name: 'Table: Align column center', icon: 'align-center' },
    { id: 'editor:table-col-align-right', name: 'Table: Align column right', icon: 'align-right' },
    { id: 'editor:toggle-highlight', name: 'Toggle highlight', icon: 'highlighter' },
    { id: 'editor:toggle-highlight-red', name: 'Toggle red highlight', icon: 'highlighter' },
    { id: 'editor:toggle-highlight-orange', name: 'Toggle orange highlight', icon: 'highlighter' },
    { id: 'editor:toggle-highlight-yellow', name: 'Toggle yellow highlight', icon: 'highlighter' },
    { id: 'editor:toggle-highlight-green', name: 'Toggle green highlight', icon: 'highlighter' },
    { id: 'editor:toggle-highlight-blue', name: 'Toggle blue highlight', icon: 'highlighter' },
    { id: 'editor:toggle-highlight-purple', name: 'Toggle purple highlight', icon: 'highlighter' },
  ];
  const executedCommands: string[] = [];
  let readableLineLength = false;

  const app = {
    commands: {
      listCommands: () => commands,
      executeCommandById: (id: string) => {
        executedCommands.push(id);
        return true;
      },
    },
    setting: {
      open: () => {},
      openTabById: () => {},
    },
    hotkeyManager: {
      defaultKeys: {
        'editor:undo': [{ modifiers: ['Mod'], key: 'z' }],
        'editor:redo': [{ modifiers: ['Mod', 'Shift'], key: 'z' }],
        'editor:toggle-bold': [{ modifiers: ['Mod'], key: 'b' }],
        'editor:insert-table': [{ modifiers: ['Mod'], key: 't' }],
        'custom-ribbon-toolbar:open-toolbar-settings': [{ modifiers: ['Mod', 'Alt'], key: 's' }],
      },
      customKeys: {
        'editor:insert-table': [{ modifiers: ['Mod', 'Shift'], key: 't' }],
      },
    },
    workspace: {},
    vault: {
      getConfig: (key: string) => key === 'readableLineLength' ? readableLineLength : undefined,
      getFileByPath: (path: string) => view.file?.path === path ? view.file : null,
    },
    metadataCache: {},
  };

  const settings = createDefaultConfig();
  const unloadController = new AbortController();
  let pluginSaveCalls = 0;
  const plugin = {
    app,
    manifest: { id: 'custom-ribbon-toolbar', name: 'Custom Ribbon Toolbar', version: '0.1.0' },
    settings,
    unloadSignal: unloadController.signal,
    saveSettings: async () => { pluginSaveCalls += 1; return true; },
    refreshBars: () => {},
    refreshActiveStates: () => {},
  } as never;

  const view = new obsidian.MarkdownView(app as never);
  doc.body.appendChild(view.containerEl);

  const stateRoot = doc.createElement('div');
  doc.body.appendChild(stateRoot);
  const stateButton = (attrs: { commandId?: string; builtinId?: string }): HTMLButtonElement => {
    const button = doc.createElement('button');
    button.className = 'crt-btn';
    button.dataset.toggle = 'true';
    button.setAttribute('aria-pressed', 'false');
    if (attrs.commandId) button.dataset.commandId = attrs.commandId;
    if (attrs.builtinId) button.dataset.builtinId = attrs.builtinId;
    stateRoot.appendChild(button);
    return button;
  };
  const sourceStateButton = stateButton({ commandId: 'editor:toggle-source' });
  const readingStateButton = stateButton({ commandId: 'markdown:toggle-preview' });
  const liveStateButton = stateButton({ builtinId: 'set-edit-mode' });
  const findStateButton = stateButton({ commandId: 'editor:open-search' });
  const replaceStateButton = stateButton({ commandId: 'editor:open-search-replace' });
  const outlineStateButton = stateButton({ builtinId: 'toggle-outline' });
  const readableStateButton = stateButton({ commandId: 'editor:toggle-readable-line-length' });

  assert.equal(sourceStateButton.getAttribute('aria-pressed'), 'false');
  view.setMode('source', true);
  updateButtonActiveStates(stateRoot, view);
  assert.ok(sourceStateButton.classList.contains('is-active'));
  assert.equal(sourceStateButton.getAttribute('aria-pressed'), 'true');
  assert.ok(!liveStateButton.classList.contains('is-active'));

  view.setMode('source', false);
  updateButtonActiveStates(stateRoot, view);
  assert.ok(liveStateButton.classList.contains('is-active'));
  assert.ok(!sourceStateButton.classList.contains('is-active'));

  view.setMode('preview');
  updateButtonActiveStates(stateRoot, view);
  assert.ok(readingStateButton.classList.contains('is-active'));
  assert.ok(!sourceStateButton.classList.contains('is-active'));

  view.setMode('source', false);
  const searchPanel = doc.createElement('div');
  searchPanel.className = 'document-search-container';
  view.contentEl.appendChild(searchPanel);
  updateButtonActiveStates(stateRoot, view);
  assert.ok(findStateButton.classList.contains('is-active'));
  assert.ok(!replaceStateButton.classList.contains('is-active'));

  const replaceInput = doc.createElement('input');
  replaceInput.className = 'document-replace-input';
  searchPanel.appendChild(replaceInput);
  updateButtonActiveStates(stateRoot, view);
  assert.ok(replaceStateButton.classList.contains('is-active'));
  assert.ok(!findStateButton.classList.contains('is-active'));

  searchPanel.classList.add('is-hidden');
  assert.deepEqual(searchPanelState(view), { open: false, replace: false });
  updateButtonActiveStates(stateRoot, view);
  assert.ok(!findStateButton.classList.contains('is-active'));
  assert.ok(!replaceStateButton.classList.contains('is-active'));
  searchPanel.remove();

  readableLineLength = true;
  updateButtonActiveStates(stateRoot, view);
  assert.ok(readableStateButton.classList.contains('is-active'));
  assert.equal(readableStateButton.getAttribute('aria-pressed'), 'true');
  readableLineLength = false;
  updateButtonActiveStates(stateRoot, view);
  assert.ok(!readableStateButton.classList.contains('is-active'));
  assert.equal(readableStateButton.getAttribute('aria-pressed'), 'false');

  const outlineLeaf = {
    parent: null as unknown,
    view: { containerEl: doc.createElement('div') },
    detach: () => {},
  };
  const outlineTabs = {
    parent: null as unknown,
    currentTab: 0,
    children: [outlineLeaf],
  };
  outlineLeaf.parent = outlineTabs;
  const outlineRightSplit = {
    collapsed: false,
    collapse(): void {
      this.collapsed = true;
    },
  };
  outlineTabs.parent = outlineRightSplit;
  let revealCount = 0;
  const outlineWorkspace = {
    leftSplit: { collapsed: true, collapse: () => {} },
    rightSplit: outlineRightSplit,
    getLeavesOfType: (type: string) => type === 'outline' ? [outlineLeaf] : [],
    revealLeaf: async () => { revealCount += 1; },
    ensureSideLeaf: async () => {},
  };
  view.app = { workspace: outlineWorkspace } as never;
  updateButtonActiveStates(stateRoot, view);
  assert.ok(outlineStateButton.classList.contains('is-active'));
  assert.equal(isSidebarViewVisible(view.app, 'outline'), true);
  await toggleSidebarView(view.app, 'outline');
  assert.equal(outlineRightSplit.collapsed, true);
  updateButtonActiveStates(stateRoot, view);
  assert.ok(!outlineStateButton.classList.contains('is-active'));
  await toggleSidebarView(view.app, 'outline');
  assert.equal(revealCount, 1);
  view.app = app as never;

  const renderedTabIds = (bar: { root: HTMLElement }): string[] =>
    Array.from(bar.root.querySelectorAll<HTMLElement>('.crt-tab'))
      .map(tab => tab.dataset.tabId ?? '');
  const ribbon = new RibbonView(plugin, view);
  assert.equal(ribbon.root.parentNode, null);
  assert.equal(ribbon.root.ownerDocument, view.containerEl.ownerDocument);
  ribbon.render();
  assert.equal(ribbon.root.querySelectorAll('.crt-tab').length, 4);
  assert.deepEqual(ribbon.getVisibleTabIds(), renderedTabIds(ribbon));
  assert.ok(!ribbon.getVisibleTabIds().includes('table'));
  assert.ok(ribbon.root.querySelectorAll('.crt-btn').length > 20);
  assert.equal(ribbon.root.querySelectorAll('.crt-tab.is-active').length, 1);
  assert.equal(
    ribbon.root.querySelector<HTMLElement>('[data-button-id="home.history.undo"] .crt-btn-icon')?.dataset.icon,
    'undo-2',
  );
  assert.equal(
    ribbon.root.querySelector<HTMLElement>('[data-button-id="home.font.bold"] .crt-btn-icon')?.dataset.icon,
    'bold',
  );
  assert.ok(
    ribbon.root.querySelector('[data-button-id="home.history.undo"]')?.getAttribute('aria-label')?.includes('Ctrl+Z'),
  );
  assert.ok(
    ribbon.root.querySelector('[data-button-id="home.font.bold"]')?.getAttribute('aria-label')?.includes('Ctrl+B'),
  );
  assert.ok(
    ribbon.root.querySelector('[data-button-id="home.service.settings"]')?.getAttribute('aria-label')
      ?.includes('Ctrl+Alt+S'),
  );

  const sizeUndoButton = settings.tabs[0].groups
    .flatMap(group => group.buttons)
    .find(button => button.id === 'home.history.undo')!;
  const originalSizeUndo = sizeUndoButton.size;
  sizeUndoButton.size = 'large';
  ribbon.render();
  const largeRibbonButton = ribbon.root.querySelector<HTMLElement>('[data-button-id="home.history.undo"]');
  assert.ok(largeRibbonButton?.classList.contains('crt-btn-large'));
  assert.equal(largeRibbonButton?.querySelector('.crt-btn-label'), null);
  assert.ok(largeRibbonButton?.querySelector('.crt-btn-icon'));
  sizeUndoButton.size = 'largeLabel';
  ribbon.render();
  const largeLabelRibbonButton = ribbon.root.querySelector<HTMLElement>('[data-button-id="home.history.undo"]');
  assert.ok(largeLabelRibbonButton?.classList.contains('crt-btn-large-label'));
  assert.ok(largeLabelRibbonButton?.querySelector('.crt-btn-label'));
  sizeUndoButton.size = originalSizeUndo;
  ribbon.render();

  const fontGroupConfig = settings.tabs[0].groups.find(group => group.id === 'home.font')!;
  const familyButton = fontGroupConfig.buttons.find(button => button.id === 'home.font.family')!;
  const strikeButton = fontGroupConfig.buttons.find(button => button.id === 'home.font.strike')!;
  const moreButton = fontGroupConfig.buttons.find(button => button.id === 'home.font.more')!;
  assert.equal(strikeButton.breakAfter, undefined);

  strikeButton.breakAfter = true;
  const multiRibbon = new RibbonView(plugin, view);
  multiRibbon.render();
  const multiFontGroup = multiRibbon.root.querySelector<HTMLElement>('[data-group-id="home.font"]');
  assert.ok(multiFontGroup);
  const fontRows = multiFontGroup.querySelectorAll<HTMLElement>('.crt-group-row');
  assert.equal(fontRows.length, 2);
  assert.equal(fontRows[0].querySelectorAll('.crt-btn').length, 6);
  assert.equal(fontRows[1].querySelectorAll('.crt-btn').length, 5);
  assert.equal(
    fontRows[1].querySelector<HTMLElement>('.crt-btn')?.dataset.buttonId,
    'home.font.highlight',
  );
  assert.equal(
    multiRibbon.root.querySelector('[data-group-id="home.clipboard"] .crt-group-row'),
    null,
  );

  // A hidden break button still separates the visible buttons around it.
  strikeButton.hidden = true;
  multiRibbon.render();
  const hiddenBreakFontRows = multiRibbon.root
    .querySelectorAll<HTMLElement>('[data-group-id="home.font"] .crt-group-row');
  assert.equal(hiddenBreakFontRows.length, 2);
  assert.equal(hiddenBreakFontRows[0].querySelectorAll('.crt-btn').length, 5);
  assert.equal(hiddenBreakFontRows[1].querySelectorAll('.crt-btn').length, 5);
  assert.equal(
    hiddenBreakFontRows[1].querySelector<HTMLElement>('.crt-btn')?.dataset.buttonId,
    'home.font.highlight',
  );
  strikeButton.hidden = false;

  // A trailing break on an otherwise single-row group creates no empty row.
  delete strikeButton.breakAfter;
  moreButton.breakAfter = true;
  const trailingBreakRibbon = new RibbonView(plugin, view);
  trailingBreakRibbon.render();
  assert.equal(
    trailingBreakRibbon.root.querySelectorAll('[data-group-id="home.font"] .crt-group-row').length,
    0,
  );
  delete moreButton.breakAfter;
  assert.ok(familyButton);

  settings.expandGroupLabels = true;
  const expandedLabelsRibbon = new RibbonView(plugin, view);
  expandedLabelsRibbon.render();
  assert.ok(expandedLabelsRibbon.root.classList.contains('is-expand-group-labels'));
  settings.expandGroupLabels = false;

  settings.wrapToolbar = true;
  const wrappedRibbon = new RibbonView(plugin, view);
  wrappedRibbon.render();
  assert.ok(wrappedRibbon.root.classList.contains('is-wrap'));
  settings.wrapToolbar = false;

  assert.equal(formatHotkey({ modifiers: ['Mod', 'Shift'], key: 'p' }, false), 'Ctrl+Shift+P');
  assert.equal(formatHotkey({ modifiers: ['Mod', 'Shift'], key: 'p' }, true), '⌘⇧P');
  assert.equal(formatHotkey({ modifiers: ['Mod'], key: 'ArrowUp' }, false), 'Ctrl+↑');
  assert.deepEqual(
    hotkeysForCommand(app as never, 'editor:insert-table'),
    [{ modifiers: ['Mod', 'Shift'], key: 't' }],
  );

  settings.showHotkeys = false;
  const withoutHotkeys = new RibbonView(plugin, view);
  withoutHotkeys.render();
  assert.ok(
    !withoutHotkeys.root.querySelector('[data-button-id="home.history.undo"]')
      ?.getAttribute('aria-label')?.includes('Ctrl+Z'),
  );
  settings.showHotkeys = true;

  app.hotkeyManager.customKeys['editor:toggle-bold'] = [];
  const clearedBold = new RibbonView(plugin, view);
  clearedBold.render();
  assert.ok(
    !clearedBold.root.querySelector('[data-button-id="home.font.bold"]')
      ?.getAttribute('aria-label')?.includes('Ctrl+B'),
  );
  delete app.hotkeyManager.customKeys['editor:toggle-bold'];

  const stylesMenuButton = ribbon.root.querySelector<HTMLButtonElement>('[data-button-id="home.styles.heading"]');
  assert.ok(stylesMenuButton);
  assert.equal(stylesMenuButton?.dataset.kind, 'menu');
  assert.ok(stylesMenuButton?.classList.contains('crt-btn-has-menu'));
  assert.ok(stylesMenuButton?.querySelector('.crt-btn-menu-arrow'));

  view.editor.text = '# Title';
  view.editor.cursor = { line: 0, ch: 0 };
  stylesMenuButton?.click();
  const stylesMenu = obsidian.Menu.last;
  assert.ok(stylesMenu);
  assert.equal(stylesMenu?.items.length, 7);
  assert.equal(stylesMenu?.separators, 1);
  assert.equal(stylesMenu?.items[0].title, 'Body text');
  assert.equal(stylesMenu?.items[2].title, 'Heading 2');
  assert.equal(stylesMenu?.items[0].icon, '');
  assert.equal(stylesMenu?.items[2].icon, 'heading-2');
  stylesMenu?.items[0].click?.();
  assert.equal(view.editor.text, 'Title');

  stylesMenuButton?.click();
  obsidian.Menu.last?.items[2].click?.();
  assert.equal(view.editor.text, '## Title');

  const highlightButton = ribbon.root.querySelector<HTMLButtonElement>('[data-button-id="home.font.highlight"]');
  highlightButton?.click();
  const highlightMenu = obsidian.Menu.last;
  assert.equal(highlightMenu?.items.length, 7);
  assert.deepEqual(
    highlightMenu?.items.map(item => item.title),
    ['Default', 'Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple'],
  );
  assert.deepEqual(
    highlightMenu?.items.map(item => item.icon),
    [
      'highlighter', 'highlight-red', 'highlight-orange', 'highlight-yellow',
      'highlight-green', 'highlight-blue', 'highlight-purple',
    ],
  );
  highlightMenu?.items[1].click?.();
  assert.deepEqual(executedCommands, ['editor:toggle-highlight-red']);
  executedCommands.length = 0;

  const fontMoreButton = ribbon.root.querySelector<HTMLButtonElement>('[data-button-id="home.font.more"]');
  fontMoreButton?.click();
  const fontMoreMenu = obsidian.Menu.last;
  assert.equal(fontMoreMenu?.items.length, 3);
  assert.equal(fontMoreMenu?.separators, 1);
  assert.deepEqual(
    fontMoreMenu?.items.map(item => item.title),
    ['Subscript', 'Superscript', 'Custom background color…'],
  );
  assert.deepEqual(
    fontMoreMenu?.items.map(item => item.icon),
    ['subscript', 'superscript', 'paint-bucket'],
  );
  const alignmentButton = ribbon.root.querySelector<HTMLButtonElement>('[data-button-id="home.paragraph.alignment"]');
  alignmentButton?.click();
  const alignmentMenu = obsidian.Menu.last;
  assert.equal(alignmentMenu?.items.length, 4);
  assert.deepEqual(
    alignmentMenu?.items.map(item => item.icon),
    ['align-left', 'align-center', 'align-right', 'align-justify'],
  );

  const caseButton = ribbon.root.querySelector<HTMLButtonElement>('[data-button-id="home.font.changeCase"]');
  caseButton?.click();
  const caseMenu = obsidian.Menu.last;
  assert.equal(caseMenu?.items.length, 5);
  assert.deepEqual(
    caseMenu?.items.map(item => item.title),
    [
      'Sentence case', 'lowercase', 'UPPERCASE', 'Capitalize each word', 'tOGGLE cASE',
    ],
  );
  assert.deepEqual(
    caseMenu?.items.map(item => item.icon),
    ['case-sensitive', 'case-lower', 'case-upper', 'case-sensitive', 'arrow-up-down'],
  );

  const spanEditor = view.editor as unknown as {
    text: string;
    getValue(): string;
    setSelection(from: { line: number; ch: number }, to: { line: number; ch: number }): void;
    setCursor(pos: { line: number; ch: number }): void;
  };
  spanEditor.text = 'hello';
  spanEditor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 5 });
  const fontSizeButton = ribbon.root.querySelector<HTMLButtonElement>('[data-button-id="home.font.size"]');
  assert.ok(fontSizeButton?.classList.contains('crt-btn-has-menu'));
  assert.ok(fontSizeButton?.querySelector('.crt-btn-menu-arrow'));
  fontSizeButton?.click();
  const fontSizeMenu = obsidian.Menu.last;
  assert.equal(fontSizeMenu?.items.length, 7);
  assert.deepEqual(
    fontSizeMenu?.items.map(item => item.title),
    ['Default', '0.75 em', '0.9 em', '1.25 em', '1.5 em', '2 em', '3 em'],
  );
  fontSizeMenu?.items[3].click?.();
  assert.equal(spanEditor.getValue(), '<span style="font-size: 1.25em">hello</span>');

  spanEditor.text = 'hello';
  spanEditor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 5 });
  const fontFamilyButton = ribbon.root.querySelector<HTMLButtonElement>('[data-button-id="home.font.family"]');
  fontFamilyButton?.click();
  const fontPopover = doc.querySelector<HTMLElement>('.crt-font-popover');
  assert.ok(fontPopover);
  assert.ok(fontPopover?.querySelector<HTMLInputElement>('.crt-font-search'));
  assert.ok(
    [...fontPopover.querySelectorAll('.crt-font-section-title')]
      .some(title => title.textContent === 'Serif'),
  );
  const georgiaItem = [...fontPopover.querySelectorAll<HTMLButtonElement>('.crt-font-item')]
    .find(item => item.querySelector('.crt-font-name')?.textContent === 'Georgia');
  assert.ok(georgiaItem);
  georgiaItem?.click();
  assert.equal(
    spanEditor.getValue(),
    '<span style="font-family: Georgia, serif">hello</span>',
  );
  assert.equal(plugin.settings.fonts.recent[0], 'Georgia, serif');

  const insertTabButton = ribbon.root.querySelector<HTMLButtonElement>('[data-tab-id="insert"]');
  insertTabButton?.click();
  spanEditor.text = '';
  spanEditor.setCursor({ line: 0, ch: 0 });
  assert.ok(
    ribbon.root.querySelector('[data-button-id="insert.objects.block"]')
      ?.classList.contains('crt-btn-has-menu'),
  );
  assert.ok(
    ribbon.root.querySelector('[data-button-id="insert.objects.block"] .crt-btn-menu-arrow'),
  );
  const calloutButton = ribbon.root.querySelector<HTMLButtonElement>('[data-button-id="insert.text.callout"]');
  assert.ok(calloutButton?.classList.contains('crt-btn-has-menu'));
  assert.ok(calloutButton?.querySelector('.crt-btn-menu-arrow'));
  calloutButton?.click();
  const calloutMenu = obsidian.Menu.last;
  assert.equal(calloutMenu?.items.length, 14);
  assert.deepEqual(
    calloutMenu?.items.map(item => item.title),
    [
      'Note', 'Abstract', 'Info', 'Todo', 'Tip', 'Success', 'Question',
      'Warning', 'Failure', 'Danger', 'Bug', 'Example', 'Quote', 'More callouts…',
    ],
  );
  calloutMenu?.items[0].click?.();
  assert.equal(spanEditor.getValue(), '> [!note] Note\n> \n');

  spanEditor.text = '';
  spanEditor.setCursor({ line: 0, ch: 0 });
  calloutButton?.click();
  const moreCallouts = obsidian.Menu.last?.items.find(item => item.title === 'More callouts…');
  moreCallouts?.click?.();
  const calloutPicker = doc.querySelector<HTMLElement>('.crt-callout-picker-modal');
  assert.ok(calloutPicker);
  assert.equal(calloutPicker?.querySelectorAll('.crt-callout-tab').length, 2);
  assert.equal(calloutPicker?.querySelectorAll('.crt-picker-item').length, 13);
  const todoCallout = [...(calloutPicker?.querySelectorAll<HTMLButtonElement>('.crt-picker-item') ?? [])]
    .find(item => item.querySelector('.crt-picker-item-name')?.textContent === 'Todo');
  assert.ok(todoCallout);
  todoCallout.click();
  assert.equal(spanEditor.getValue(), '> [!todo] Todo\n> \n');

  ribbon.root.querySelector<HTMLButtonElement>('[data-tab-id="home"]')?.click();

  spanEditor.text = 'b\na';
  spanEditor.setSelection({ line: 0, ch: 0 }, { line: 1, ch: 1 });
  const paragraphBlocksButton = ribbon.root.querySelector<HTMLButtonElement>(
    '[data-button-id="home.paragraph.blocks"]',
  );
  paragraphBlocksButton?.click();
  const paragraphBlocksMenu = obsidian.Menu.last;
  assert.equal(paragraphBlocksMenu?.items.length, 5);
  assert.equal(paragraphBlocksMenu?.separators, 1);
  assert.deepEqual(
    paragraphBlocksMenu?.items.map(item => item.title),
    [
      'Renumber list',
      'Move list item up', 'Move list item down',
      'Move section up', 'Move section down',
    ],
  );

  ribbon.root.querySelector<HTMLButtonElement>('[data-tab-id="utilities"]')?.click();
  spanEditor.text = 'b\na';
  spanEditor.setSelection({ line: 0, ch: 0 }, { line: 1, ch: 1 });
  const sortLinesButton = ribbon.root.querySelector<HTMLButtonElement>(
    '[data-button-id="utilities.lines.sortAsc"]',
  );
  sortLinesButton?.click();
  assert.equal(spanEditor.getValue(), 'a\nb');

  const joinSplitButton = ribbon.root.querySelector<HTMLButtonElement>(
    '[data-button-id="utilities.lines.joinSplit"]',
  );
  joinSplitButton?.click();
  const joinSplitMenu = obsidian.Menu.last;
  assert.equal(joinSplitMenu?.items.length, 4);
  assert.equal(joinSplitMenu?.separators, 1);
  assert.deepEqual(
    joinSplitMenu?.items.map(item => item.title),
    ['Merge lines', 'Join lines with a separator', 'Split at punctuation', 'Split by separator'],
  );

  const otherLinesButton = ribbon.root.querySelector<HTMLButtonElement>(
    '[data-button-id="utilities.lines.other"]',
  );
  otherLinesButton?.click();
  const otherLinesMenu = obsidian.Menu.last;
  assert.equal(otherLinesMenu?.items.length, 5);
  assert.equal(otherLinesMenu?.separators, 2);
  assert.deepEqual(
    otherLinesMenu?.items.map(item => item.title),
    [
      'Duplicate line or selection', 'Move line up', 'Move line down',
      'Reverse lines', 'Add text to line starts and ends',
    ],
  );

  ribbon.root.querySelector<HTMLButtonElement>('[data-tab-id="insert"]')?.click();
  spanEditor.text = '';
  spanEditor.setCursor({ line: 0, ch: 0 });
  const tableGridButton = ribbon.root.querySelector<HTMLButtonElement>('[data-button-id="insert.objects.table"]');
  assert.ok(ribbon.root.querySelector('[data-button-id="insert.objects.convertTextToTable"]'));
  tableGridButton?.click();
  const tableGridPopover = doc.querySelector('.crt-table-grid-popover');
  assert.ok(tableGridPopover);
  const tableGridCells = Array.from(doc.querySelectorAll<HTMLButtonElement>('.crt-table-grid-cell'));
  assert.equal(tableGridCells.length, 80);
  assert.equal(tableGridPopover?.querySelector('.crt-popover-title')?.textContent, 'Table 2 × 2');
  tableGridCells[33].dispatchEvent(new Event('mouseenter'));
  assert.equal(tableGridPopover?.querySelector('.crt-popover-title')?.textContent, 'Table 4 × 4');
  assert.equal(doc.querySelectorAll('.crt-table-grid-cell.is-picked').length, 16);
  tableGridCells[33].click();
  assert.equal(doc.querySelector('.crt-table-grid-popover'), null);
  assert.equal(
    spanEditor.getValue(),
    '|  |  |  |  |\n| --- | --- | --- | --- |\n|  |  |  |  |\n|  |  |  |  |\n|  |  |  |  |\n',
  );

  spanEditor.text = 'hello\nworld';
  spanEditor.setSelection({ line: 0, ch: 0 }, { line: 1, ch: 5 });
  const convertTextButton = ribbon.root.querySelector<HTMLButtonElement>(
    '[data-button-id="insert.objects.convertTextToTable"]',
  );
  convertTextButton?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  (spanEditor as unknown as { selection: unknown }).selection = null;
  convertTextButton?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
  assert.equal(spanEditor.getValue(), '| hello |\n| --- |\n| world |');

  spanEditor.text = '| A | B |\n| --- | --- |\n| 1 | 2 |';
  spanEditor.setCursor({ line: 1, ch: 2 });
  const lastTabBefore = settings.lastTabId;
  ribbon.setTableContext(true);
  const ribbonTabs = Array.from(ribbon.root.querySelectorAll<HTMLElement>('.crt-tab'));
  assert.equal(ribbonTabs.length, 5);
  assert.equal(ribbonTabs[ribbonTabs.length - 1].dataset.tabId, 'table');
  assert.ok(ribbonTabs[ribbonTabs.length - 1].classList.contains('is-active'));
  assert.deepEqual(ribbon.getVisibleTabIds(), renderedTabIds(ribbon));
  assert.equal(ribbon.getVisibleTabIds()[ribbon.getVisibleTabIds().length - 1], 'table');
  const visibleSnapshot = ribbon.getVisibleTabIds() as string[];
  visibleSnapshot.length = 0;
  assert.ok(ribbon.getVisibleTabIds().includes('table'), 'visible tab snapshot is a copy');
  assert.equal(settings.lastTabId, lastTabBefore);
  assert.ok(ribbon.root.querySelector('[data-button-id="table.rows.before"]'));
  assert.ok(ribbon.root.querySelector('[data-button-id="table.data.more"]'));

  const executedBefore = executedCommands.length;
  ribbon.root.querySelector<HTMLButtonElement>('[data-button-id="table.rows.before"]')?.click();
  assert.deepEqual(executedCommands.slice(executedBefore), ['editor:table-row-before']);
  executedCommands.length = 0;

  ribbon.root.querySelector<HTMLButtonElement>('[data-button-id="table.data.more"]')?.click();
  const tableMoreMenu = obsidian.Menu.last;
  assert.equal(tableMoreMenu?.items.length, 3);
  assert.equal(tableMoreMenu?.separators, 1);
  assert.deepEqual(
    tableMoreMenu?.items.map(item => item.title),
    ['Remove duplicate rows', 'Transpose table', 'Convert table to text'],
  );
  tableMoreMenu?.items.find(item => item.title === 'Transpose table')?.click?.();
  assert.equal(spanEditor.getValue(), '| A | 1 |\n| --- | --- |\n| B | 2 |');

  ribbon.root.querySelector<HTMLButtonElement>('[data-tab-id="home"]')?.click();
  assert.equal(settings.lastTabId, 'home');
  ribbon.setTableContext(false);
  assert.equal(ribbon.root.querySelectorAll('.crt-tab').length, 4);
  assert.deepEqual(ribbon.getVisibleTabIds(), renderedTabIds(ribbon));
  assert.ok(!ribbon.getVisibleTabIds().includes('table'));
  assert.ok(ribbon.root.querySelector('[data-tab-id="home"]')?.classList.contains('is-active'));
  ribbon.setTableContext(true);
  assert.ok(ribbon.root.querySelector('[data-tab-id="table"]')?.classList.contains('is-active'));
  assert.equal(ribbon.getVisibleTabIds()[ribbon.getVisibleTabIds().length - 1], 'table');
  ribbon.setTableContext(false);
  assert.ok(!ribbon.getVisibleTabIds().includes('table'));
  assert.equal(settings.lastTabId, 'home');

  const stylesConfig = settings.tabs[0].groups
    .find(group => group.id === 'home.paragraph')!.buttons[0];
  stylesConfig.menuItems?.push({
    id: 'test.menu.command',
    kind: 'command',
    commandId: 'editor:undo',
    icon: 'undo-2',
  });
  ribbon.render();
  const menuWithCommand = ribbon.root.querySelector<HTMLButtonElement>('[data-button-id="home.styles.heading"]');
  menuWithCommand?.click();
  const commandMenuItem = obsidian.Menu.last?.items[7];
  assert.equal(commandMenuItem?.title, 'Undo — Ctrl+Z');
  commandMenuItem?.click?.();
  assert.deepEqual(executedCommands, ['editor:undo']);
  stylesConfig.menuItems?.pop();

  const menuEditorItems = [{
    id: 'test.menu.body',
    kind: 'builtin' as const,
    builtinId: 'heading-body',
    labelKey: 'common.body' as const,
  }];
  let savedMenuItems: Array<{ kind: string }> | null = null;
  const menuEditor = new MenuEditorModal(app as never, plugin, {
    title: 'Menu',
    items: menuEditorItems,
    onSave: items => { savedMenuItems = items; },
  });
  menuEditor.open();
  assert.equal(menuEditor.contentEl.querySelectorAll('.crt-menu-editor-row').length, 1);
  const addSeparator = [...menuEditor.contentEl.querySelectorAll<HTMLButtonElement>('.crt-menu-editor-add button')]
    .find(button => button.textContent === 'Add separator');
  addSeparator?.click();
  assert.equal(menuEditor.contentEl.querySelectorAll('.crt-menu-editor-row').length, 2);
  const firstMenuRow = menuEditor.contentEl.querySelector('.crt-menu-editor-row');
  firstMenuRow?.querySelectorAll<HTMLButtonElement>('.crt-menu-editor-actions button')[2]?.click();
  assert.ok(menuEditor.contentEl.querySelector('.crt-menu-editor-row')?.classList.contains('is-hidden-item'));
  menuEditor.contentEl.querySelectorAll<HTMLButtonElement>('.crt-menu-editor-actions button')[2]?.click();
  assert.ok(!menuEditor.contentEl.querySelector('.crt-menu-editor-row')?.classList.contains('is-hidden-item'));
  const saveMenu = [...menuEditor.contentEl.querySelectorAll<HTMLButtonElement>('.crt-modal-actions button')]
    .find(button => button.textContent === 'OK');
  saveMenu?.click();
  assert.equal(savedMenuItems?.length, 2);
  assert.equal(savedMenuItems?.[1].kind, 'separator');
  menuEditor.close();

  let bulkMenuItems: MenuItemConfig[] = [];
  let bulkMovedIds: string[] = [];
  const menuWithBulk = new MenuEditorModal(app as never, plugin, {
    title: 'Bulk menu',
    items: [],
    allowToolbarImport: true,
    onSave: (items, movedButtonIds) => {
      bulkMenuItems = items;
      bulkMovedIds = movedButtonIds;
    },
  });
  menuWithBulk.open();
  const addFromToolbar = [...menuWithBulk.contentEl.querySelectorAll<HTMLButtonElement>(
    '.crt-menu-editor-add button',
  )].find(button => button.textContent === 'Add from ribbon toolbar…');
  addFromToolbar?.click();
  const bulkList = doc.querySelector<HTMLElement>('.crt-bulk-list');
  assert.ok(bulkList);
  const cutRow = [...(bulkList?.querySelectorAll<HTMLElement>('.crt-bulk-item') ?? [])]
    .find(row => row.textContent?.includes('Clipboard / Cut'));
  assert.ok(cutRow);
  cutRow?.querySelector<HTMLInputElement>('.crt-bulk-checkbox')?.click();
  const menuBulkMode = bulkList?.parentElement?.querySelector<HTMLSelectElement>('.crt-bulk-controls select');
  assert.ok(menuBulkMode);
  if (menuBulkMode) {
    menuBulkMode.value = 'move';
    menuBulkMode.dispatchEvent(new win.Event('change'));
  }
  const menuBulkAdd = [...(bulkList?.parentElement?.querySelectorAll<HTMLButtonElement>(
    '.crt-modal-actions button',
  ) ?? [])].find(button => button.textContent === 'Add');
  menuBulkAdd?.click();
  assert.equal(menuWithBulk.contentEl.querySelectorAll('.crt-menu-editor-row').length, 1);
  const menuBulkOk = [...menuWithBulk.contentEl.querySelectorAll<HTMLButtonElement>(
    '.crt-modal-actions button',
  )].find(button => button.textContent === 'OK');
  menuBulkOk?.click();
  assert.equal(bulkMenuItems.length, 1);
  assert.equal(bulkMenuItems[0].builtinId, 'clipboard-cut');
  assert.deepEqual(bulkMovedIds, ['home.clipboard.cut']);

  let bulkSelection: ButtonConfig[] = [];
  let bulkMode = '';
  const bulkPicker = new ToolbarButtonsModal(app as never, plugin as never, {
    onSelect: (buttons, mode) => {
      bulkSelection = buttons;
      bulkMode = mode;
    },
  });
  bulkPicker.open();
  const bulkItems = [...bulkPicker.contentEl.querySelectorAll<HTMLElement>('.crt-bulk-item')];
  assert.ok(bulkItems.length >= 5);
  assert.ok(!bulkItems.some(item => item.textContent?.includes('Paragraph style')));
  for (const name of ['Cut', 'Copy', 'Paste']) {
    const item = bulkItems.find(row => row.textContent?.includes(`/ ${name}`));
    assert.ok(item, `missing bulk row ${name}`);
    item?.querySelector<HTMLInputElement>('.crt-bulk-checkbox')?.click();
  }
  const bulkModeSelect = bulkPicker.contentEl.querySelector<HTMLSelectElement>('.crt-bulk-controls select');
  assert.ok(bulkModeSelect);
  if (bulkModeSelect) {
    bulkModeSelect.value = 'move';
    bulkModeSelect.dispatchEvent(new win.Event('change'));
  }
  const bulkAdd = [...bulkPicker.contentEl.querySelectorAll<HTMLButtonElement>('.crt-modal-actions button')]
    .find(button => button.textContent === 'Add');
  bulkAdd?.click();
  assert.equal(bulkSelection.length, 3);
  assert.equal(bulkMode, 'move');
  assert.ok(bulkSelection.every(button => button.kind !== 'menu'));

  const compact = new CompactBar(plugin, view);
  assert.equal(compact.root.parentNode, null);
  assert.equal(compact.root.ownerDocument, view.containerEl.ownerDocument);
  compact.render();
  assert.equal(compact.root.querySelectorAll('.crt-btn').length, 6);
  assert.ok(compact.root.querySelector('[data-builtin-id="set-edit-mode"]'));
  assert.ok(compact.root.querySelector('[data-command-id="editor:open-search"]'));
  assert.ok(compact.root.querySelector('[data-builtin-id="properties-popover"]'));
  assert.ok(compact.root.querySelector('[data-builtin-id="hide-reading-properties"]'));
  assert.ok(compact.root.querySelector('[data-command-id="editor:toggle-readable-line-length"]'));
  assert.ok(compact.root.querySelector('[data-builtin-id="open-settings"]'));
  assert.deepEqual(
    [...compact.root.querySelectorAll<HTMLElement>('.crt-btn')].map(button => button.dataset.buttonId),
    [
      'reading.find',
      'reading.edit',
      'reading.properties',
      'reading.hideProperties',
      'reading.readableLineLength',
      'reading.settings',
    ],
  );
  assert.ok(!compact.root.classList.contains('is-align-center'));
  assert.ok(!compact.root.classList.contains('is-align-right'));

  const hideProperties = compact.root.querySelector<HTMLButtonElement>('[data-builtin-id="hide-reading-properties"]');
  hideProperties?.click();
  assert.equal(settings.reading.hideProperties, true);
  assert.ok(doc.body.classList.contains('crt-hide-reading-properties'));
  updateButtonActiveStates(compact.root, view);
  assert.ok(hideProperties?.classList.contains('is-active'));
  hideProperties?.click();
  assert.equal(settings.reading.hideProperties, false);
  assert.ok(!doc.body.classList.contains('crt-hide-reading-properties'));

  settings.wrapToolbar = true;
  compact.render();
  assert.ok(compact.root.classList.contains('is-wrap'));
  settings.wrapToolbar = false;
  compact.render();

  settings.reading.align = 'center';
  compact.render();
  assert.ok(compact.root.classList.contains('is-align-center'));
  settings.reading.align = 'right';
  compact.render();
  assert.ok(compact.root.classList.contains('is-align-right'));
  settings.reading.align = 'left';
  compact.render();

  const readingFind = settings.reading.buttons.find(button => button.id === 'reading.find')!;
  const originalSize = readingFind.size;
  const originalLabel = readingFind.label;
  readingFind.size = 'largeLabel';
  readingFind.label = 'Find';
  const compactBig = new CompactBar(plugin, view);
  compactBig.render();
  const bigReadingButton = compactBig.root.querySelector<HTMLElement>('[data-button-id="reading.find"]');
  assert.ok(bigReadingButton?.classList.contains('crt-btn-large-label'));
  assert.equal(bigReadingButton?.querySelector('.crt-btn-label')?.textContent, 'Find');
  readingFind.size = 'large';
  const compactLarge = new CompactBar(plugin, view);
  compactLarge.render();
  const largeReadingButton = compactLarge.root.querySelector<HTMLElement>('[data-button-id="reading.find"]');
  assert.ok(largeReadingButton?.classList.contains('crt-btn-large'));
  assert.equal(largeReadingButton?.querySelector('.crt-btn-label'), null);
  assert.ok(largeReadingButton?.querySelector('.crt-btn-icon'));
  assert.ok(largeReadingButton?.getAttribute('aria-label')?.includes('Find'));
  readingFind.size = originalSize;
  if (originalLabel === undefined) delete readingFind.label;
  else readingFind.label = originalLabel;

  const readingOnly: ButtonConfig = {
    id: 'reading.test',
    kind: 'command',
    commandId: 'editor:undo',
    icon: 'undo-2',
    size: 'small',
    hidden: false,
  };
  settings.reading.buttons.push(readingOnly);
  const compactExtra = new CompactBar(plugin, view);
  compactExtra.render();
  assert.ok(compactExtra.root.querySelector('[data-button-id="reading.test"]'));
  const ribbonWithoutReadingOnly = new RibbonView(plugin, view);
  ribbonWithoutReadingOnly.render();
  assert.ok(!ribbonWithoutReadingOnly.root.querySelector('[data-button-id="reading.test"]'));
  settings.reading.buttons.pop();

  const readingPage = new ReadingSettingsPage(plugin);
  doc.body.appendChild(readingPage.containerEl);
  readingPage.display();
  assert.equal(
    readingPage.containerEl.querySelectorAll('.crt-reading-list .crt-command-row').length,
    settings.reading.buttons.length,
  );
  assert.ok(
    [...readingPage.containerEl.querySelectorAll<HTMLButtonElement>('.crt-reading-add-actions button')]
      .some(button => button.textContent === 'Add command…'),
  );
  const readingSizeSelect = readingPage.containerEl.querySelector<HTMLSelectElement>(
    '.crt-reading-list .crt-command-size',
  );
  assert.ok(readingSizeSelect);
  assert.deepEqual(
    [...readingSizeSelect.options].map(option => option.value),
    ['small', 'large', 'largeLabel'],
  );
  assert.ok(readingPage.containerEl.querySelector('.crt-reading-exclusions'));
  assert.ok(
    [...readingPage.containerEl.querySelectorAll<HTMLButtonElement>('.crt-reading-exclusions .crt-reading-add-actions button')]
      .some(button => button.textContent === 'Add folder'),
  );
  assert.ok(readingPage.containerEl.querySelector('.crt-exclusion-list .crt-commands-empty'));

  settings.reading.excludedFolders = ['Dashboards'];
  readingPage.display();
  const exclusionDetails = readingPage.containerEl.querySelector<HTMLDetailsElement>('.crt-exclusion-details');
  assert.ok(exclusionDetails);
  assert.equal(exclusionDetails.open, false);
  assert.ok(
    exclusionDetails.querySelector('.crt-exclusion-summary')?.textContent?.includes('1'),
  );
  assert.ok(
    exclusionDetails.querySelector('.crt-exclusion-row')?.textContent?.includes('Dashboards'),
  );
  exclusionDetails.open = true;
  exclusionDetails.dispatchEvent(new win.Event('toggle'));
  readingPage.display();
  assert.equal(
    readingPage.containerEl.querySelector<HTMLDetailsElement>('.crt-exclusion-details')?.open,
    true,
  );
  settings.reading.excludedFolders = [];
  readingPage.display();

  const readingPreview = readingPage.containerEl.querySelector<HTMLDetailsElement>('.crt-reading-preview');
  assert.ok(readingPreview);
  readingPreview.open = true;
  readingPreview.dispatchEvent(new win.Event('toggle'));
  const readingPreviewBar = readingPage.containerEl.querySelector('.crt-reading-preview .crt-preview-compact');
  assert.ok(readingPreviewBar);
  assert.ok(readingPreviewBar.querySelectorAll('.crt-btn').length > 0);

  settings.floating.enabled = true;
  const floatingPage = new FloatingSettingsPage(plugin);
  doc.body.appendChild(floatingPage.containerEl);
  floatingPage.display();
  assert.equal(
    floatingPage.containerEl.querySelectorAll('.crt-reading-list .crt-command-row').length,
    settings.floating.buttons.length,
  );
  assert.equal(floatingPage.containerEl.querySelectorAll('.crt-command-size').length, 0);
  const floatingPreview = floatingPage.containerEl.querySelector<HTMLDetailsElement>('.crt-floating-preview-section');
  assert.ok(floatingPreview);
  floatingPreview.open = true;
  floatingPreview.dispatchEvent(new win.Event('toggle'));
  const floatingPreviewBar = floatingPage.containerEl.querySelector('.crt-floating-preview');
  assert.ok(floatingPreviewBar);
  assert.ok(floatingPreviewBar.querySelectorAll('.crt-btn').length > 0);
  const floatingSizePreview = floatingPreviewBar.querySelector(
    '.crt-btn[data-button-id="floating.font.size"]',
  );
  assert.ok(floatingSizePreview?.classList.contains('crt-btn-has-menu'));
  assert.ok(floatingSizePreview?.querySelector('.crt-btn-menu-arrow'));
  settings.floating.enabled = false;

  const previewEl = doc.createElement('div');
  doc.body.appendChild(previewEl);
  const preview = new LayoutPreview(previewEl, plugin);
  preview.render();
  assert.equal(previewEl.querySelectorAll('.crt-tab').length, 5);
  assert.equal(
    previewEl.querySelectorAll<HTMLElement>('.crt-tab')[4].dataset.tabId,
    'table',
  );
  assert.ok(previewEl.querySelectorAll('.crt-btn').length > 20);
  assert.equal(previewEl.querySelector('.crt-preview-compact'), null);
  const previewFontSize = previewEl.querySelector('.crt-btn[data-button-id="home.font.size"]');
  assert.ok(previewFontSize?.classList.contains('crt-btn-has-menu'));
  assert.ok(previewFontSize?.querySelector('.crt-btn-menu-arrow'));

  const previewBreakButton = settings.tabs[0].groups
    .find(group => group.id === 'home.clipboard')
    ?.buttons.find(button => button.id === 'home.clipboard.cut');
  assert.ok(previewBreakButton);
  previewBreakButton.breakAfter = true;
  preview.render();
  assert.equal(
    previewEl.querySelectorAll('[data-group-id="home.clipboard"] .crt-group-row').length,
    2,
  );
  settings.expandGroupLabels = true;
  preview.render();
  assert.ok(previewEl.querySelector('.crt-ribbon')?.classList.contains('is-expand-group-labels'));
  settings.expandGroupLabels = false;
  previewBreakButton.breakAfter = false;
  preview.render();
  assert.equal(
    previewEl.querySelectorAll('[data-group-id="home.clipboard"] .crt-group-row').length,
    0,
  );

  settings.showGroupLabels = false;
  const compactLabels = new RibbonView(plugin, view);
  compactLabels.render();
  assert.ok(compactLabels.root.classList.contains('is-no-group-labels'));
  const previewNoLabels = doc.createElement('div');
  doc.body.appendChild(previewNoLabels);
  const previewNoLabelsView = new LayoutPreview(previewNoLabels, plugin);
  previewNoLabelsView.render();
  assert.ok(previewNoLabels.querySelector('.crt-ribbon')?.classList.contains('is-no-group-labels'));
  settings.showGroupLabels = true;

  setLanguage('ru');
  settings.lastTabId = 'home';
  const localized = new RibbonView(plugin, view);
  localized.render();
  assert.ok(
    localized.root.querySelector('[data-button-id="home.service.settings"]')?.getAttribute('aria-label')?.startsWith('Настройки'),
  );
  localized.setActiveTab('insert');
  const localizedTableTooltip = localized.root
    .querySelector('[data-button-id="insert.objects.table"]')
    ?.getAttribute('aria-label');
  assert.ok(localizedTableTooltip?.startsWith('Таблица'));
  assert.ok(localizedTableTooltip?.includes('Вставить таблицу Markdown.'));
  localized.setActiveTab('view');
  assert.ok(
    localized.root.querySelector('[data-button-id="view.views.source"]')?.getAttribute('aria-label')?.startsWith('Исходный код'),
  );
  setLanguage('en');
  settings.lastTabId = 'home';

  const hintButton = settings.tabs[0].groups[0].buttons[0];
  hintButton.hint = 'Custom undo hint';
  const hinted = new RibbonView(plugin, view);
  hinted.render();
  assert.ok(
    hinted.root.querySelector('[data-button-id="home.history.undo"]')?.getAttribute('aria-label')?.includes('Custom undo hint'),
  );
  hintButton.hint = null;
  hinted.render();
  const hiddenHintLabel = hinted.root
    .querySelector('[data-button-id="home.history.undo"]')
    ?.getAttribute('aria-label');
  assert.ok(hiddenHintLabel?.startsWith('Undo'));
  assert.ok(hiddenHintLabel?.includes('Ctrl+Z'));
  assert.ok(!hiddenHintLabel?.includes('Custom undo hint'));
  hintButton.hint = undefined;
  hinted.render();
  const defaultHint = hinted.root.querySelector('[data-button-id="home.history.undo"]')?.getAttribute('aria-label');
  assert.ok(defaultHint?.startsWith('Undo'));
  assert.ok(defaultHint?.includes('Undo the last action.'));

  hintButton.hint = 'Custom undo hint';
  const commandsPage = new CommandsSettingsPage(plugin);
  doc.body.appendChild(commandsPage.containerEl);
  commandsPage.display();
  assert.ok(
    commandsPage.containerEl.querySelector('[data-button-id="home.history.undo"] .crt-command-hint-mark-button'),
  );
  hintButton.hint = null;
  commandsPage.display();
  assert.ok(
    commandsPage.containerEl.querySelector('[data-button-id="home.history.undo"] .crt-command-hint-mark-button'),
  );
  hintButton.hint = undefined;
  commandsPage.display();
  assert.equal(
    commandsPage.containerEl.querySelector('[data-button-id="home.history.undo"] .crt-command-hint-mark-button'),
    null,
  );
  assert.equal(commandsPage.containerEl.querySelectorAll('.crt-commands-tab').length, 5);
  assert.ok(commandsPage.containerEl.querySelectorAll('.crt-command-group').length > 0);
  assert.ok(commandsPage.containerEl.querySelectorAll('.crt-command-row').length > 0);
  assert.ok(commandsPage.containerEl.querySelectorAll('.crt-drag-handle').length > 0);
  const previewDetails = commandsPage.containerEl.querySelector<HTMLDetailsElement>('.crt-commands-preview');
  assert.ok(previewDetails);
  assert.equal(previewDetails?.open, false);

  const undoButtonConfig = settings.tabs[0].groups
    .find(group => group.id === 'home.history')
    ?.buttons.find(button => button.id === 'home.history.undo');
  assert.ok(undoButtonConfig);
  undoButtonConfig.breakAfter = true;
  commandsPage.display();
  const undoRow = commandsPage.containerEl.querySelector<HTMLElement>(
    '[data-button-id="home.history.undo"]',
  );
  assert.ok(undoRow?.classList.contains('has-row-break'));
  const breakMarker = commandsPage.containerEl.querySelector<HTMLElement>('.crt-command-break');
  assert.ok(breakMarker);
  assert.equal(breakMarker?.dataset.breakAfter, 'home.history.undo');
  breakMarker?.querySelector<HTMLButtonElement>('.crt-commands-icon-button')?.click();
  assert.equal(undoButtonConfig.breakAfter, undefined);
  assert.equal(commandsPage.containerEl.querySelector('.crt-command-break'), null);

  commandsPage.containerEl.querySelector<HTMLButtonElement>('.crt-command-caret')?.click();
  assert.equal(commandsPage.containerEl.querySelectorAll('.crt-command-row').length, 0);

  const serviceHeader = commandsPage.containerEl
    .querySelector<HTMLElement>('[data-group-id="home.service"] .crt-command-group-header');
  assert.ok(serviceHeader);
  const serviceMenuButtons = serviceHeader?.querySelectorAll<HTMLButtonElement>('.crt-commands-icon-button');
  serviceMenuButtons?.[serviceMenuButtons.length - 1]?.click();
  const groupMenu = obsidian.Menu.last;
  const copyGroupItem = groupMenu?.items.find(item => item.title === 'Copy to tab…');
  assert.ok(copyGroupItem);
  copyGroupItem?.click?.();
  assert.deepEqual(
    obsidian.Menu.last?.items.map(item => item.title),
    ['Insert', 'Tools', 'View', 'Table'],
  );

  serviceHeader?.querySelector<HTMLButtonElement>('.crt-command-caret')?.click();
  const serviceButtonRow = commandsPage.containerEl
    .querySelector<HTMLElement>('[data-button-id="home.service.settings"]');
  assert.ok(serviceButtonRow);
  const serviceRowButtons = serviceButtonRow?.querySelectorAll<HTMLButtonElement>('.crt-commands-icon-button');
  serviceRowButtons?.[serviceRowButtons.length - 1]?.click();
  const hiddenGroup = {
    id: 'test.hidden-target',
    name: 'Hidden target',
    hidden: true,
    buttons: [{
      id: 'test.hidden-target.menu',
      kind: 'menu' as const,
      menuItems: [],
      icon: 'menu',
      size: 'small',
      hidden: false,
    }],
  };
  settings.tabs[0].groups.push(hiddenGroup);

  const buttonMenu = obsidian.Menu.last;
  const copyButtonItem = buttonMenu?.items.find(item => item.title === 'Copy to…');
  assert.ok(copyButtonItem);
  assert.ok(buttonMenu?.items.some(item => item.title === 'Row break after button'));
  copyButtonItem?.click?.();
  const targetSections = doc.querySelector<HTMLElement>('.crt-target-sections');
  assert.ok(targetSections);
  const copyTargets = [...targetSections.querySelectorAll('.crt-target-label')]
    .map(item => item.textContent ?? '');
  assert.ok(copyTargets.length > 0);
  assert.ok(!copyTargets.includes('Home / Settings'));
  assert.ok(copyTargets.includes('Insert / Links'));
  assert.ok(copyTargets.includes('Home / Paragraph / Headings'));
  assert.ok(copyTargets.includes('Home / Hidden target'));
  assert.ok(copyTargets.includes('Home / Hidden target / Menu'));
  assert.ok(targetSections.querySelectorAll('.crt-target-badge').length >= 2);
  const cancelTarget = [...(targetSections.parentElement?.querySelectorAll<HTMLButtonElement>(
    '.crt-modal-actions button',
  ) ?? [])].find(button => button.textContent === 'Cancel');
  cancelTarget?.click();
  assert.equal(doc.querySelector('.crt-target-sections'), null);
  settings.tabs[0].groups = settings.tabs[0].groups.filter(group => group.id !== hiddenGroup.id);

  commandsPage.containerEl.querySelectorAll<HTMLButtonElement>('.crt-commands-tab')[1]?.click();
  const activeTabButton = commandsPage.containerEl.querySelector<HTMLButtonElement>('.crt-commands-tab.is-active');
  assert.equal(activeTabButton?.textContent, 'Insert');
  assert.equal(commandsPage.containerEl.querySelector<HTMLDetailsElement>('.crt-commands-preview')?.open, false);

  const settingTab = new CustomRibbonToolbarSettingTab(app as never, plugin as never);
  const definitions = settingTab.getSettingDefinitions();
  assert.equal(definitions.length, 1);
  const navigation = definitions[0] as { type: string; items: Array<{ type: string; name?: string }> };
  assert.equal(navigation.type, 'group');
  assert.equal(navigation.items.length, 7);
  assert.equal(navigation.items[0].type, 'page');
  assert.equal(navigation.items[0].name, t('settings.general'));
  assert.equal(navigation.items[1].type, 'page');
  assert.equal(navigation.items[1].name, t('settings.advanced'));
  assert.equal(navigation.items[2].type, 'page');
  assert.equal(navigation.items[2].name, t('settings.commandsPage'));
  assert.equal(navigation.items[3].type, 'page');
  assert.equal(navigation.items[3].name, t('settings.readingPage'));
  assert.equal(navigation.items[4].type, 'page');
  assert.equal(navigation.items[4].name, t('settings.floatingPage'));
  assert.equal(navigation.items[5].type, 'page');
  assert.equal(navigation.items[5].name, t('settings.searchPage'));
  assert.equal(navigation.items[6].type, 'page');
  assert.equal(navigation.items[6].name, t('settings.chainsPage'));
  const generalPage = navigation.items[0] as { page?: () => unknown };
  assert.equal(typeof generalPage.page, 'function');
  const advancedPage = navigation.items[1] as { items?: unknown[] };
  assert.equal(advancedPage.items?.length, 9);
  const linkContextItem = advancedPage.items?.[5] as {
    name?: string;
    desc?: string;
    render?: (setting: unknown) => void;
  };
  assert.equal(linkContextItem?.name, t('settings.showLinkContextMenu'));
  assert.equal(linkContextItem?.desc, t('settings.showLinkContextMenuDesc'));
  assert.equal(
    (advancedPage.items?.[6] as { name?: string })?.name,
    t('settings.linkVault'),
  );
  let toggleValue: boolean | null = null;
  let toggleChange: ((value: boolean) => void | Promise<void>) | null = null;
  const toggleStub = {
    setValue(value: boolean): typeof toggleStub {
      toggleValue = value;
      return toggleStub;
    },
    onChange(callback: (value: boolean) => void | Promise<void>): typeof toggleStub {
      toggleChange = callback;
      return toggleStub;
    },
  };
  const settingStub = {
    addToggle(callback: (toggle: typeof toggleStub) => void): typeof settingStub {
      callback(toggleStub);
      return settingStub;
    },
  };
  assert.equal(typeof linkContextItem?.render, 'function');
  linkContextItem?.render?.(settingStub);
  assert.equal(toggleValue, settings.showLinkContextMenu);
  assert.ok(toggleChange);
  const savesBeforeLinkContext = pluginSaveCalls;
  await toggleChange?.(false);
  assert.equal(settings.showLinkContextMenu, false);
  assert.equal(pluginSaveCalls, savesBeforeLinkContext + 1);
  await toggleChange?.(true);
  assert.equal(settings.showLinkContextMenu, true);
  assert.equal(pluginSaveCalls, savesBeforeLinkContext + 2);
  const deferredSave: { resolve?: (value: boolean) => void } = {};
  const hostWithSave = plugin as unknown as { saveSettings: () => Promise<boolean> };
  const originalSaveSettings = hostWithSave.saveSettings;
  hostWithSave.saveSettings = () => new Promise<boolean>(resolve => {
    deferredSave.resolve = resolve;
  });
  const pendingToggleChange = toggleChange?.(false);
  assert.equal(settings.showLinkContextMenu, false);
  deferredSave.resolve?.(true);
  await pendingToggleChange;
  hostWithSave.saveSettings = originalSaveSettings;
  settings.showLinkContextMenu = true;
  const commandsPageDef = navigation.items[2] as { page?: () => unknown };
  assert.equal(typeof commandsPageDef.page, 'function');
  const readingPageDef = navigation.items[3] as { page?: () => unknown };
  assert.equal(typeof readingPageDef.page, 'function');
  const floatingPageDef = navigation.items[4] as { page?: () => unknown };
  assert.equal(typeof floatingPageDef.page, 'function');
  const searchPageDef = navigation.items[5] as { page?: () => unknown };
  assert.equal(typeof searchPageDef.page, 'function');

  const exportModal = new ExportSettingsModal(app as never, plugin as never);
  exportModal.open();
  assert.ok(exportModal.contentEl.querySelector('.crt-transfer-summary'));
  assert.ok(
    [...exportModal.contentEl.querySelectorAll<HTMLButtonElement>('.crt-modal-actions button')]
      .some(button => button.textContent === 'Download JSON'),
  );
  exportModal.close();

  const importModal = new ImportSettingsModal(app as never, plugin as never);
  importModal.open();
  const importTextarea = importModal.contentEl.querySelector<HTMLTextAreaElement>('.crt-transfer-textarea');
  assert.ok(importTextarea);
  const importJson = serializeSettings(createDefaultConfig(), '0.4.0');
  if (importTextarea) {
    importTextarea.value = importJson;
    importTextarea.dispatchEvent(new win.Event('input'));
  }
  await new Promise(resolve => setTimeout(resolve, 250));
  assert.equal(
    importModal.contentEl.querySelector('.crt-transfer-status')?.textContent,
    'Settings file is valid.',
  );
  const importAction = [...importModal.contentEl.querySelectorAll<HTMLButtonElement>('.crt-modal-actions button')]
    .find(button => button.textContent === 'Import');
  assert.ok(importAction);
  assert.equal(importAction?.disabled, false);

  if (importTextarea) {
    importTextarea.value = '{';
    importTextarea.dispatchEvent(new win.Event('input'));
  }
  await new Promise(resolve => setTimeout(resolve, 250));
  assert.equal(
    importModal.contentEl.querySelector('.crt-transfer-status')?.textContent,
    'The file is not valid JSON.',
  );
  assert.equal(importAction?.disabled, true);
  importModal.close();

  {
    const importSettings = createDefaultConfig();
    importSettings.chains = [{
      id: 'keep-chain',
      name: 'Keep chain',
      scope: 'selection-or-block',
      steps: [{ id: 'keep-step', builtinId: 'transliterate', params: {} }],
    }];
    let saveCalls = 0;
    const importPlugin = {
      app,
      manifest: { id: 'custom-ribbon-toolbar', name: 'Custom Ribbon Toolbar', version: '0.9.0' },
      settings: importSettings,
      saveSettings: async () => { saveCalls += 1; return true; },
      refreshBars: () => {},
      refreshActiveStates: () => {},
    };
    const modal = new ImportSettingsModal(app as never, importPlugin as never);
    modal.open();
    const textarea = modal.contentEl.querySelector<HTMLTextAreaElement>('.crt-transfer-textarea');
    assert.ok(textarea);
    if (textarea) {
      textarea.value = serializeSettings(createDefaultConfig(), '0.9.0');
      textarea.dispatchEvent(new win.Event('input'));
    }
    await new Promise(resolve => setTimeout(resolve, 250));
    const backup = modal.contentEl.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[1];
    assert.ok(backup);
    if (backup) backup.checked = false;
    const action = [...modal.contentEl.querySelectorAll<HTMLButtonElement>('button')]
      .find(button => button.textContent === 'Import');
    assert.ok(action);
    action?.click();
    const confirm = doc.querySelector<HTMLButtonElement>('.crt-confirm-modal .crt-modal-button.mod-cta');
    assert.ok(confirm);
    confirm?.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(saveCalls, 1);
    assert.equal(importPlugin.settings.chains.length, 1);
    assert.equal(importPlugin.settings.chains[0].id, 'keep-chain');
    assert.equal(importPlugin.settings.chains[0].name, 'Keep chain');
  }

  let selectedCommand = '';
  const commandPicker = new CommandPickerModal(app as never, {
    onSelect: command => { selectedCommand = command.id; },
  });
  commandPicker.open();
  assert.ok(commandPicker.contentEl.querySelectorAll('.crt-picker-item').length >= 5);
  commandPicker.contentEl.querySelector<HTMLButtonElement>('.crt-picker-item')?.click();
  assert.ok(selectedCommand);
  commandPicker.close();

  const tableButton = settings.tabs
    .find(tab => tab.id === 'insert')
    ?.groups.find(group => group.id === 'insert.tableTools')
    ?.buttons.find(button => button.id === 'insert.objects.table');
  const stylesDefaultButton = settings.tabs
    .find(tab => tab.id === 'home')
    ?.groups.find(group => group.id === 'home.paragraph')
    ?.buttons[0];
  const boldDefaultButton = settings.tabs
    .find(tab => tab.id === 'home')
    ?.groups.find(group => group.id === 'home.font')
    ?.buttons.find(button => button.id === 'home.font.bold');
  assert.equal(tableButton ? defaultIconForButton(plugin as never, tableButton) : '', 'grid-2x2-plus');
  assert.equal(stylesDefaultButton ? defaultIconForButton(plugin as never, stylesDefaultButton) : '', 'heading');
  assert.equal(boldDefaultButton ? defaultIconForButton(plugin as never, boldDefaultButton) : '', 'bold');
  assert.equal(
    defaultIconForButton(plugin as never, {
      id: 'test.custom.command',
      kind: 'command',
      commandId: 'editor:undo',
      icon: 'x',
      size: 'small',
      hidden: false,
    }),
    'undo-2',
  );

  let selectedIcon = '';
  const iconPicker = new IconPickerModal(app as never, {
    onSelect: icon => { selectedIcon = icon; },
  });
  iconPicker.open();
  assert.ok(iconPicker.contentEl.querySelectorAll('.crt-icon-item').length > 10);
  assert.equal(iconPicker.contentEl.querySelector('.crt-picker-current-name')?.textContent, 'Default');
  iconPicker.contentEl.querySelector<HTMLButtonElement>('.crt-icon-item')?.click();
  assert.ok(selectedIcon);
  iconPicker.close();

  let resetCount = 0;
  const currentIconPicker = new IconPickerModal(app as never, {
    current: 'heading',
    defaultIcon: 'heading',
    onSelect: () => {},
    onReset: () => { resetCount += 1; },
  });
  currentIconPicker.open();
  assert.equal(currentIconPicker.contentEl.querySelector('.crt-picker-current-name')?.textContent, 'heading');
  assert.equal(
    currentIconPicker.contentEl.querySelector<HTMLElement>('.crt-picker-current-preview')?.dataset.icon,
    'heading',
  );
  const currentActions = [...currentIconPicker.contentEl.querySelectorAll<HTMLButtonElement>('.crt-picker-current-button')];
  const showCurrent = currentActions.find(button => button.textContent === 'Show current');
  const resetCurrent = currentActions.find(button => button.textContent === 'Reset to default');
  assert.ok(resetCurrent?.disabled);
  showCurrent?.click();
  const filteredIcons = currentIconPicker.contentEl.querySelectorAll('.crt-icon-item');
  assert.equal(filteredIcons.length, 1);
  assert.ok(filteredIcons[0]?.classList.contains('is-selected'));
  currentIconPicker.close();

  const resetIconPicker = new IconPickerModal(app as never, {
    current: 'bold',
    defaultIcon: 'heading',
    onSelect: () => {},
    onReset: () => { resetCount += 1; },
  });
  resetIconPicker.open();
  const resetButton = [...resetIconPicker.contentEl.querySelectorAll<HTMLButtonElement>('.crt-picker-current-button')]
    .find(button => button.textContent === 'Reset to default');
  assert.ok(resetButton);
  assert.ok(!resetButton.disabled);
  resetButton.click();
  assert.equal(resetCount, 1);
  resetIconPicker.close();

  let selectedBuiltin = '';
  const builtinPicker = new BuiltinPickerModal(app as never, {
    onSelect: action => { selectedBuiltin = action.id; },
  });
  builtinPicker.open();
  builtinPicker.contentEl.querySelector<HTMLButtonElement>('.crt-picker-item')?.click();
  assert.ok(selectedBuiltin);
  builtinPicker.close();

  const { openColorPicker, closeColorPicker } = await import('../src/actions/color-picker');

  class ColorMockEditor {
    text: string;
    cursor = { line: 0, ch: 0 };
    selection: { from: { line: number; ch: number }; to: { line: number; ch: number } } | null = null;

    constructor(text: string) {
      this.text = text;
    }

    focus(): void {}
    getValue(): string { return this.text; }
    somethingSelected(): boolean { return !!this.selection; }
    getSelection(): string {
      if (!this.selection) return '';
      return this.text.slice(this.posToOffset(this.selection.from), this.posToOffset(this.selection.to));
    }
    getCursor(which?: 'from' | 'to' | 'head' | 'anchor'): { line: number; ch: number } {
      if (which === 'from' || which === 'anchor') return this.selection?.from ?? this.cursor;
      if (which === 'to' || which === 'head') return this.selection?.to ?? this.cursor;
      return this.cursor;
    }
    getRange(from: { line: number; ch: number }, to: { line: number; ch: number }): string {
      return this.text.slice(this.posToOffset(from), this.posToOffset(to));
    }
    posToOffset(pos: { line: number; ch: number }): number {
      const lines = this.text.split('\n');
      let offset = 0;
      for (let i = 0; i < pos.line && i < lines.length; i += 1) offset += lines[i].length + 1;
      return offset + pos.ch;
    }
    offsetToPos(offset: number): { line: number; ch: number } {
      const clamped = Math.max(0, Math.min(offset, this.text.length));
      const before = this.text.slice(0, clamped);
      return { line: before.split('\n').length - 1, ch: clamped - before.lastIndexOf('\n') - 1 };
    }
    replaceRange(text: string, from: { line: number; ch: number }, to: { line: number; ch: number }): void {
      const start = this.posToOffset(from);
      const end = this.posToOffset(to);
      this.text = this.text.slice(0, start) + text + this.text.slice(end);
    }
    setSelection(from: { line: number; ch: number }, to: { line: number; ch: number }): void {
      this.selection = { from, to };
      this.cursor = to;
    }
    setCursor(pos: { line: number; ch: number }): void {
      this.selection = null;
      this.cursor = pos;
    }
    getLine(line: number): string { return this.text.split('\n')[line] ?? ''; }
  }

  const colorAnchor = doc.createElement('button');
  doc.body.appendChild(colorAnchor);

  const fontEditor = new ColorMockEditor('hello');
  fontEditor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 5 });
  openColorPicker({
    plugin: plugin as never,
    editor: fontEditor as never,
    anchor: colorAnchor,
    kind: 'font',
  });
  const fontSwatches = [...doc.querySelectorAll<HTMLButtonElement>('.crt-color-swatch')];
  assert.ok(fontSwatches.length > 10);
  assert.equal(doc.querySelector('.crt-color-auto-label')?.textContent, 'Default');
  fontSwatches[0].click();
  assert.ok(doc.querySelector('.crt-color-popover'));
  assert.equal(fontEditor.text, 'hello');
  doc.querySelector<HTMLButtonElement>('.crt-color-apply')?.click();
  assert.equal(fontEditor.text, '<span style="color: #000000">hello</span>');
  assert.equal(settings.colors.font, '#000000');
  assert.equal(doc.querySelector('.crt-color-popover'), null);

  const backgroundEditor = new ColorMockEditor('hello');
  backgroundEditor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 5 });
  openColorPicker({
    plugin: plugin as never,
    editor: backgroundEditor as never,
    anchor: colorAnchor,
    kind: 'background',
  });
  const defaultSwatch = [...doc.querySelectorAll<HTMLButtonElement>('.crt-color-swatch')]
    .find(swatch => swatch.getAttribute('aria-label') === 'Yellow (default)');
  assert.ok(defaultSwatch);
  defaultSwatch.click();
  assert.ok(doc.querySelector('.crt-color-popover'));
  assert.equal(backgroundEditor.text, 'hello');
  doc.querySelector<HTMLButtonElement>('.crt-color-apply')?.click();
  assert.equal(backgroundEditor.text, '==hello==');

  const opacityEditor = new ColorMockEditor('hello');
  opacityEditor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 5 });
  openColorPicker({
    plugin: plugin as never,
    editor: opacityEditor as never,
    anchor: colorAnchor,
    kind: 'background',
  });
  [...doc.querySelectorAll<HTMLButtonElement>('.crt-color-swatch')]
    .find(swatch => swatch.getAttribute('aria-label') === 'Yellow (default)')?.click();
  const opacityRange = doc.querySelector<HTMLInputElement>('.crt-color-range');
  assert.ok(opacityRange);
  opacityRange.value = '50';
  opacityRange.dispatchEvent(new win.Event('input', { bubbles: true }));
  assert.ok(doc.querySelector('.crt-color-popover'));
  doc.querySelector<HTMLButtonElement>('.crt-color-apply')?.click();
  assert.equal(opacityEditor.text, '<span style="background-color: #FFD00080">hello</span>');

  const customEditor = new ColorMockEditor('hello');
  customEditor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 5 });
  openColorPicker({
    plugin: plugin as never,
    editor: customEditor as never,
    anchor: colorAnchor,
    kind: 'background',
  });
  const hex = doc.querySelector<HTMLInputElement>('.crt-color-hex');
  assert.ok(hex);
  assert.equal(doc.querySelector('.crt-color-apply')?.textContent, 'Apply');
  hex.value = '#00FF00';
  hex.dispatchEvent(new win.Event('input', { bubbles: true }));
  doc.querySelector<HTMLButtonElement>('.crt-color-apply')?.click();
  assert.equal(customEditor.text, '<span style="background-color: #00FF0080">hello</span>');
  assert.ok(settings.colors.recentBackground.includes('#00FF0080'));

  closeColorPicker();
  assert.equal(doc.querySelector('.crt-color-popover'), null);

  console.log('ALL DOM TESTS PASS');
}

void main().catch(error => {
  console.error(error);
  process.exit(1);
});

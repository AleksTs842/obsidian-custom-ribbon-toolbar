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

  const obsidian = await import('obsidian');
  const { default: CustomRibbonToolbarPlugin } = await import('../src/main');

  const view = new obsidian.MarkdownView();
  doc.body.appendChild(view.containerEl);
  view.setState = async (state: unknown) => {
    const mode = (state as { mode?: 'source' | 'preview' }).mode;
    if (mode) view.setMode(mode);
  };

  const handlers = new Map<string, Array<(...args: unknown[]) => void>>();
  const workspace = {
    containerEl: doc.body,
    getLeavesOfType: (type: string) => type === 'markdown' ? [{ view }] : [],
    getActiveViewOfType: () => view,
    on: (event: string, callback: (...args: unknown[]) => void) => {
      const list = handlers.get(event) ?? [];
      list.push(callback);
      handlers.set(event, list);
      return { event };
    },
    onLayoutReady: (callback: () => void) => callback(),
  };

  const commandList = [
    { id: 'editor:undo', name: 'Undo', icon: 'undo-2' },
    { id: 'editor:open-search', name: 'Search', icon: 'search' },
  ];
  const executedCommands: string[] = [];
  const app = {
    workspace,
    commands: {
      listCommands: () => commandList,
      executeCommandById: (id: string) => {
        executedCommands.push(id);
        return true;
      },
    },
    hotkeyManager: {
      defaultKeys: {
        'custom-ribbon-toolbar:toggle-underline': [{ modifiers: ['Mod'], key: 'u' }],
      },
      customKeys: {},
    },
    setting: {
      open: () => {},
      openTabById: () => {},
    },
    vault: {
      getFileByPath: (path: string) => view.file?.path === path ? view.file : null,
      getMarkdownFiles: () => view.file ? [view.file] : [],
    },
    metadataCache: { getFileCache: () => null },
  };

  const plugin = new CustomRibbonToolbarPlugin(app as never, { id: 'custom-ribbon-toolbar', name: 'Custom Ribbon Toolbar' } as never);
  await plugin.onload();

  assert.ok(view.containerEl.querySelector('.crt-ribbon'));
  assert.ok(view.containerEl.querySelector('.crt-compact'));
  assert.equal((plugin as unknown as { settingTabs: unknown[] }).settingTabs.length, 1);

  const commands = (plugin as unknown as {
    commands: Array<{
      id: string;
      name: string;
      icon?: string;
      checkCallback?: (checking: boolean) => boolean | void;
      editorCheckCallback?: (checking: boolean, editor: unknown, ctx: unknown) => boolean | void;
    }>;
  }).commands;
  const command = (id: string) => {
    const found = commands.find(item => item.id === id);
    assert.ok(found, `command ${id} is registered`);
    return found!;
  };

  assert.ok(commands.length >= 20);
  assert.equal(command('toggle-bold').name, 'Bold');
  assert.equal(command('toggle-bold').icon, 'bold');
  assert.equal(command('insert-link').name, 'Insert link (dialog)');
  assert.equal(command('unlink').icon, 'unlink');
  assert.equal(command('delete-links').icon, 'trash-2');
  assert.equal(command('insert-link').editorCheckCallback?.(true, view.editor, view), true);
  command('insert-link').editorCheckCallback?.(false, view.editor, view);
  const linkDialog = doc.querySelector('.crt-insert-link-modal');
  assert.ok(linkDialog, 'the registered Obsidian command opens the link dialog');
  linkDialog.querySelector<HTMLButtonElement>('.crt-modal-actions button')!.click();
  assert.equal(doc.querySelector('.crt-insert-link-modal'), null);
  const { setLanguage, t } = await import('../src/i18n');
  view.containerEl.querySelector<HTMLButtonElement>('.crt-tab[data-tab-id="insert"]')?.click();
  const linkDialogButton = view.containerEl.querySelector('[data-button-id="insert.links.dialog"]');
  assert.ok(linkDialogButton);
  assert.equal(
    linkDialogButton.getAttribute('aria-label'),
    `${t('insertLink.command')}\n${t('insertLink.description')}`,
  );
  view.containerEl.querySelector<HTMLButtonElement>('.crt-tab[data-tab-id="home"]')?.click();
  const commandCount = commands.length;
  const boldCallback = command('toggle-bold').editorCheckCallback;
  for (const language of ['ru', 'en', 'ru', 'en'] as const) {
    setLanguage(language);
    assert.equal(command('toggle-bold').name, t('button.bold'));
    assert.equal(command('insert-link').name, t('insertLink.command'));
    assert.equal(command('unlink').name, language === 'ru' ? 'Снять ссылки' : 'Unlink');
    assert.equal(command('delete-links').name, language === 'ru' ? 'Удалить ссылки' : 'Delete links');
    assert.equal(command('open-toolbar-search').name, t('command.openToolbarSearch'));
    assert.equal(commands.length, commandCount, 'language changes do not register duplicate commands');
    assert.equal(command('toggle-bold').editorCheckCallback, boldCallback);
  }
  // editor-menu subscription follows the setting without re-registering handlers.
  {
    assert.ok(handlers.has('editor-menu'), 'editor-menu handler is registered');
    assert.equal(handlers.get('editor-menu')?.length, 1);
    const menuEditor = view.editor as unknown as {
      text: string;
      setCursor(pos: { line: number; ch: number }): void;
    };
    menuEditor.text = 'До [[Note]] после';
    menuEditor.setCursor({ line: 0, ch: 6 });
    const menuWithLink = (editorArg: unknown, infoArg: unknown) => {
      const menu = new obsidian.Menu();
      handlers.get('editor-menu')?.forEach(callback => callback(menu, editorArg, infoArg));
      return menu;
    };
    view.setMode('source', false);
    const liveMenu = menuWithLink(view.editor, view);
    assert.equal(liveMenu.items.length, 3);
    assert.equal(liveMenu.separators, 1);
    view.setMode('source', true);
    const sourceMenu = menuWithLink(view.editor, view);
    assert.equal(sourceMenu.items.length, 3);
    view.setMode('preview');
    const readingMenu = menuWithLink(view.editor, view);
    assert.equal(readingMenu.items.length, 0);
    assert.equal(readingMenu.separators, 0);
    view.setMode('source', false);

    plugin.settings.showLinkContextMenu = false;
    assert.equal(menuWithLink(view.editor, view).items.length, 0);
    plugin.settings.showLinkContextMenu = true;
    assert.equal(menuWithLink(view.editor, view).items.length, 3);
    assert.equal(handlers.get('editor-menu')?.length, 1);

    const otherView = new obsidian.MarkdownView(app as never);
    otherView.file = view.file;
    otherView.setMode('source', false);
    const otherEditor = otherView.editor as unknown as {
      text: string;
      setCursor(pos: { line: number; ch: number }): void;
    };
    otherEditor.text = 'Другой [[Other]] текст';
    otherEditor.setCursor({ line: 0, ch: 11 });
    const editorMismatch = menuWithLink(otherView.editor, view);
    assert.equal(editorMismatch.items.length, 0);
    const infoMismatch = menuWithLink(view.editor, otherView);
    assert.equal(infoMismatch.items.length, 0);
    assert.equal(menuEditor.text, 'До [[Note]] после');
    assert.equal(otherEditor.text, 'Другой [[Other]] текст');
  }

  assert.ok(command('clear-formatting'));
  assert.equal(command('remove-code-block').name, 'Convert code block to text');
  assert.equal(command('remove-code-block').icon, 'remove-formatting');
  assert.equal(command('sort-lines').name, 'Sort lines ascending');
  assert.equal(command('sort-lines-desc').name, 'Sort lines descending');
  assert.equal(command('reverse-lines').name, 'Reverse lines');
  assert.equal(command('bulleted-list').name, 'Bulleted list');
  assert.equal(command('numbered-list').name, 'Numbered list');
  assert.equal(command('replace-text').name, 'Find and replace');
  assert.ok(command('open-toolbar-settings'));
  assert.ok(command('open-toolbar-search'));
  assert.equal(command('open-toolbar-search').name, 'Search ribbon toolbar actions');
  assert.equal(command('open-toolbar-search').icon, 'search');
  assert.equal(command('open-toolbar-search').checkCallback?.(true), true);
  view.setMode('preview');
  assert.equal(command('unlink').editorCheckCallback?.(true, view.editor, view), false);
  assert.equal(command('delete-links').editorCheckCallback?.(true, view.editor, view), false);
  assert.equal(command('insert-link').editorCheckCallback?.(true, view.editor, view), false);
  assert.equal(command('open-toolbar-search').checkCallback?.(true), false);
  view.setMode('source');
  assert.equal(command('run-chain').name, 'Run chain…');
  assert.equal(command('run-chain').icon, 'workflow');
  assert.equal(command('run-chain').editorCheckCallback?.(true, view.editor, view), true);
  assert.ok(command('toggle-floating-toolbar'));
  assert.equal(command('toggle-floating-toolbar').name, 'Toggle floating formatting toolbar');
  assert.ok(command('toggle-reading-bar-exclusion'));
  assert.equal(command('toggle-reading-bar-exclusion').checkCallback?.(true), true);

  const underline = view.containerEl.querySelector('[data-builtin-id="toggle-underline"]');
  assert.ok(
    underline?.getAttribute('aria-label')?.includes('Ctrl+U'),
    'registered command hotkey is shown in the builtin tooltip',
  );

  const editor = view.editor as unknown as {
    text: string;
    getValue(): string;
    setSelection(from: { line: number; ch: number }, to: { line: number; ch: number }): void;
    setCursor(pos: { line: number; ch: number }): void;
  };

  editor.text = '[[Note|Alias]]\nA [link](url) here';
  editor.setCursor({ line: 0, ch: 2 });
  assert.equal(command('unlink').editorCheckCallback?.(false, editor, view), true);
  assert.equal(editor.text, 'Alias\nA [link](url) here');
  editor.setCursor({ line: 1, ch: 0 });
  view.containerEl.querySelector<HTMLButtonElement>('.crt-tab[data-tab-id="utilities"]')!.click();
  for (const id of ['unlink', 'delete-links']) {
    const button = view.containerEl.querySelector<HTMLButtonElement>(`[data-builtin-id="${id}"]`)!;
    assert.equal(button.getAttribute('aria-label')?.split('\n')[0], command(id).name);
    assert.equal(button.querySelector<HTMLElement>('.crt-btn-icon')!.dataset.icon, command(id).icon);
    if (id === 'delete-links') button.click();
  }
  assert.equal(editor.text, 'Alias\nA here');
  view.containerEl.querySelector<HTMLButtonElement>('.crt-tab[data-tab-id="home"]')!.click();

  editor.text = 'hello world';
  editor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 5 });
  assert.equal(command('toggle-bold').editorCheckCallback?.(false, editor, view), true);
  assert.equal(editor.getValue(), '**hello** world');

  editor.text = 'hello world';
  editor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 5 });
  command('uppercase').editorCheckCallback?.(false, editor, view);
  assert.equal(editor.getValue(), 'HELLO world');

  editor.text = 'hello';
  editor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 5 });
  command('align-center').editorCheckCallback?.(false, editor, view);
  assert.equal(editor.getValue(), '<p align="center">hello</p>');

  editor.text = '**hello**';
  editor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 9 });
  assert.equal(command('clear-formatting').editorCheckCallback?.(true, editor, view), true);
  command('clear-formatting').editorCheckCallback?.(false, editor, view);
  assert.equal(editor.getValue(), 'hello');

  editor.text = 'hello';
  editor.setCursor({ line: 0, ch: 0 });
  assert.equal(command('clear-formatting').editorCheckCallback?.(true, editor, view), false);
  assert.equal(command('clear-formatting').editorCheckCallback?.(false, editor, view), false);
  assert.equal(editor.getValue(), 'hello');

  editor.text = 'before\n```js\ncode\n```\nafter';
  editor.setCursor({ line: 2, ch: 1 });
  assert.equal(command('remove-code-block').editorCheckCallback?.(true, editor, view), true);
  command('remove-code-block').editorCheckCallback?.(false, editor, view);
  assert.equal(editor.getValue(), 'before\ncode\nafter');

  editor.text = 'plain text';
  editor.setCursor({ line: 0, ch: 0 });
  const codeBlockNotices = obsidian.Notice.messages.length;
  command('remove-code-block').editorCheckCallback?.(false, editor, view);
  assert.equal(editor.getValue(), 'plain text');
  assert.equal(obsidian.Notice.messages.length, codeBlockNotices + 1);

  editor.text = 'plain';
  editor.setCursor({ line: 0, ch: 0 });
  assert.equal(command('table-align-default').editorCheckCallback?.(true, editor, view), false);

  editor.text = '| H |\n| :---: |\n| a |';
  editor.setCursor({ line: 2, ch: 2 });
  assert.equal(command('table-align-default').editorCheckCallback?.(true, editor, view), true);
  command('table-align-default').editorCheckCallback?.(false, editor, view);
  assert.equal(editor.getValue(), '| H |\n| --- |\n| a |');

  // Search uses the tabs rendered in the active editor's ribbon.
  {
    const { ToolbarSearchModal } = await import('../src/palette/modal');
    const opened: Array<InstanceType<typeof ToolbarSearchModal>> = [];
    const originalOnOpen = ToolbarSearchModal.prototype.onOpen;
    ToolbarSearchModal.prototype.onOpen = function (this: InstanceType<typeof ToolbarSearchModal>) {
      opened.push(this);
      originalOnOpen.call(this);
    };
    const openSearch = (): InstanceType<typeof ToolbarSearchModal> => {
      const before = opened.length;
      assert.equal(command('open-toolbar-search').checkCallback?.(false), true);
      assert.equal(opened.length, before + 1, 'search modal opens once');
      return opened[opened.length - 1]!;
    };
    const hasTableItems = (modal: InstanceType<typeof ToolbarSearchModal>): boolean =>
      modal.getSuggestions('').some(item => item.breadcrumb.startsWith('Table'));

    editor.text = 'plain\n| H |\n| --- |\n| a |';
    editor.setCursor({ line: 3, ch: 2 });
    const tableModal = openSearch();
    assert.ok(hasTableItems(tableModal), 'Table actions are searchable while the cursor is in a table');
    const tableAlign = tableModal.getSuggestions('').find(
      item => item.id === 'builtin:table-align-default',
    );
    assert.ok(tableAlign?.available, 'Table action is available in a table');
    tableModal.close();

    view.containerEl.querySelector<HTMLButtonElement>('.crt-tab[data-tab-id="home"]')?.click();
    assert.ok(
      view.containerEl.querySelector('.crt-tab[data-tab-id="home"]')?.classList.contains('is-active'),
      'Home tab can be selected while the Table tab stays visible',
    );
    const inactiveVisibleModal = openSearch();
    assert.ok(hasTableItems(inactiveVisibleModal), 'Table actions stay searchable when another tab is active');
    assert.ok(
      !view.containerEl.querySelector('.crt-tab[data-tab-id="table"]')?.classList.contains('is-active'),
      'opening search does not activate the Table tab',
    );
    inactiveVisibleModal.close();

    editor.setCursor({ line: 0, ch: 0 });
    const outsideModal = openSearch();
    assert.ok(!hasTableItems(outsideModal), 'leaving a table removes Table actions before the next frame');
    assert.equal(
      view.containerEl.querySelector('.crt-tab[data-tab-id="table"]'),
      null,
      'opening search synchronously refreshes the ribbon',
    );
    outsideModal.close();

    const tableConfig = plugin.settings.tabs.find(tab => tab.id === 'table');
    assert.ok(tableConfig);
    tableConfig.hidden = true;
    plugin.refreshBars();
    editor.setCursor({ line: 3, ch: 2 });
    const hiddenModal = openSearch();
    assert.ok(!hasTableItems(hiddenModal), 'hidden Table tab actions are not searchable');
    hiddenModal.close();
    tableConfig.hidden = false;
    plugin.refreshBars();
    editor.setCursor({ line: 0, ch: 0 });

    ToolbarSearchModal.prototype.onOpen = originalOnOpen;
  }

  assert.equal(command('toggle-bold').editorCheckCallback?.(true, editor, {}), false);

  editor.text = 'one  ';
  editor.setCursor({ line: 0, ch: 0 });
  view.setMode('preview');
  assert.equal(command('cleanup-trailing-spaces').editorCheckCallback?.(true, editor, view), false);
  assert.equal(command('cleanup-trailing-spaces').editorCheckCallback?.(false, editor, view), false);
  assert.equal(editor.getValue(), 'one  ');
  view.setMode('source', false);
  assert.equal(command('cleanup-trailing-spaces').editorCheckCallback?.(true, editor, view), true);
  assert.equal(command('cleanup-trailing-spaces').editorCheckCallback?.(false, editor, view), true);
  assert.equal(editor.getValue(), 'one');
  editor.text = 'two  ';
  view.setMode('source', true);
  assert.equal(command('cleanup-trailing-spaces').editorCheckCallback?.(false, editor, view), true);
  assert.equal(editor.getValue(), 'two');

  view.setMode('preview');
  handlers.get('layout-change')?.forEach(callback => callback());
  await new Promise(resolve => setTimeout(resolve, 60));

  const ribbon = view.containerEl.querySelector('.crt-ribbon');
  const compact = view.containerEl.querySelector('.crt-compact');
  assert.ok(ribbon?.classList.contains('is-hidden'));
  assert.ok(!compact?.classList.contains('is-hidden'));

  const properties = compact?.querySelector<HTMLButtonElement>('[data-builtin-id="properties-popover"]');
  properties?.click();
  assert.ok(doc.querySelector('.crt-properties-popover'));
  assert.ok(doc.querySelector('.crt-properties-sidebar'));
  assert.ok(doc.querySelector('.crt-properties-resize'));
  doc.querySelector<HTMLButtonElement>('.crt-popover-close')?.click();
  assert.equal(doc.querySelector('.crt-popover'), null);

  // Without the core Properties view command, the sidebar button shows a warning.
  const noticesBefore = obsidian.Notice.messages.length;
  properties?.click();
  doc.querySelector<HTMLButtonElement>('.crt-properties-sidebar')?.click();
  assert.equal(obsidian.Notice.messages.length, noticesBefore + 1);
  assert.match(obsidian.Notice.messages[noticesBefore] ?? '', /Properties view|Просмотр свойств/i);
  assert.equal(doc.querySelector('.crt-popover'), null);

  // When the core plugin is enabled, the button runs its Show file properties command.
  commandList.push({
    id: 'properties:open-local',
    name: 'Properties view: Show file properties',
    icon: 'info',
  });
  properties?.click();
  doc.querySelector<HTMLButtonElement>('.crt-properties-sidebar')?.click();
  assert.equal(executedCommands[executedCommands.length - 1], 'properties:open-local');
  assert.equal(doc.querySelector('.crt-popover'), null);

  const edit = compact?.querySelector<HTMLButtonElement>('[data-builtin-id="set-edit-mode"]');
  const originalSetState = view.setState;
  const originalConsoleError = console.error;
  const loggedErrors: unknown[][] = [];
  const unhandledRejections: unknown[] = [];
  const onUnhandledRejection = (reason: unknown): void => {
    unhandledRejections.push(reason);
  };
  process.on('unhandledRejection', onUnhandledRejection);
  console.error = (...args: unknown[]) => {
    loggedErrors.push(args);
  };
  try {
    view.setState = async () => {
      throw new Error('setState rejected');
    };

    const noticesBeforeProperties = obsidian.Notice.messages.length;
    properties?.click();
    doc.querySelector<HTMLButtonElement>('.crt-properties-popover .crt-popover-edit')?.click();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(view.getMode(), 'preview');
    assert.equal(obsidian.Notice.messages.length, noticesBeforeProperties + 1);
    assert.equal(obsidian.Notice.messages[noticesBeforeProperties], t('notice.operationFailed'));

    const noticesBeforeBuiltin = obsidian.Notice.messages.length;
    edit?.click();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(view.getMode(), 'preview');
    assert.equal(obsidian.Notice.messages.length, noticesBeforeBuiltin + 1);
    assert.equal(obsidian.Notice.messages[noticesBeforeBuiltin], t('notice.operationFailed'));
    assert.equal(loggedErrors.length, 2);
    assert.equal(loggedErrors[0]?.[0], 'Custom Ribbon Toolbar: could not switch edit mode');
    assert.equal(loggedErrors[1]?.[0], 'Custom Ribbon Toolbar: built-in action failed');
    assert.deepEqual(unhandledRejections, []);
  } finally {
    console.error = originalConsoleError;
    process.off('unhandledRejection', onUnhandledRejection);
    view.setState = originalSetState;
  }

  edit?.click();
  await new Promise(resolve => setTimeout(resolve, 120));
  assert.equal(view.getMode(), 'source');
  assert.ok(!ribbon?.classList.contains('is-hidden'));

  view.containerEl.querySelector<HTMLButtonElement>('.crt-tab[data-tab-id="home"]')?.click();
  const fontColor = view.containerEl.querySelector<HTMLButtonElement>('[data-builtin-id="font-color"]');
  fontColor?.click();
  assert.ok(doc.querySelector('.crt-color-popover'));
  doc.querySelector<HTMLButtonElement>('.crt-color-auto')?.click();
  assert.equal(doc.querySelector('.crt-color-popover'), null);

  plugin.onunload();
  const lastName = command('toggle-bold').name;
  setLanguage('ru');
  assert.equal(command('toggle-bold').name, lastName, 'unload removes the language listener');
  setLanguage('auto');
  assert.equal(view.containerEl.querySelector('.crt-ribbon'), null);
  assert.equal(view.containerEl.querySelector('.crt-compact'), null);

  // Preserve the prefix and the registered object when Obsidian decorates commands.
  const prefixedPlugin = new CustomRibbonToolbarPlugin(app as never, { id: 'custom-ribbon-toolbar', name: 'Custom Ribbon Toolbar' } as never);
  const addCommand = prefixedPlugin.addCommand.bind(prefixedPlugin);
  prefixedPlugin.addCommand = definition => addCommand({
    ...definition,
    name: `Custom Ribbon Toolbar: ${definition.name}`,
  });
  await prefixedPlugin.onload();
  const registered = (prefixedPlugin as unknown as { commands: Array<{ id: string; name: string }> }).commands;
  const prefixedBold = registered.find(item => item.id === 'toggle-bold')!;
  for (const language of ['ru', 'en'] as const) {
    setLanguage(language);
    assert.equal(prefixedBold.name, `Custom Ribbon Toolbar: ${t('button.bold')}`);
  }
  prefixedPlugin.onunload();
  setLanguage('auto');

  // A failing Reading view must not stop the remaining views from receiving table sorting.
  {
    const throwingView = new obsidian.MarkdownView();
    const sortingView = new obsidian.MarkdownView();
    throwingView.file = null;
    sortingView.file = null;
    doc.body.appendChild(throwingView.containerEl);
    doc.body.appendChild(sortingView.containerEl);
    const readingRoot = doc.createElement('div');
    readingRoot.className = 'markdown-reading-view';
    readingRoot.innerHTML = '<table><thead><tr><th>Name</th></tr></thead>'
      + '<tbody><tr><td>Z</td></tr><tr><td>A</td></tr></tbody></table>';
    sortingView.containerEl.appendChild(readingRoot);
    const table = readingRoot.querySelector('table')!;
    throwingView.containerEl.querySelector = (() => {
      throw new Error('broken view');
    }) as typeof throwingView.containerEl.querySelector;
    const originalLeaves = workspace.getLeavesOfType;
    workspace.getLeavesOfType = (type: string) => type === 'markdown'
      ? [{ view: throwingView }, { view: sortingView }]
      : [];
    const originalError = console.error;
    const errors: unknown[][] = [];
    console.error = (...args: unknown[]) => {
      errors.push(args);
    };
    const sortingPlugin = new CustomRibbonToolbarPlugin(
      app as never,
      { id: 'custom-ribbon-toolbar', name: 'Custom Ribbon Toolbar' } as never,
    );
    try {
      await sortingPlugin.onload();
      assert.equal(errors.length, 1);
      assert.equal(errors[0]?.[0], 'Custom Ribbon Toolbar: could not update reading view');
      assert.ok(errors[0]?.[1] instanceof Error);
      assert.equal((errors[0]?.[1] as Error).message, 'broken view');
      assert.equal(errors[0]?.length, 2);
      assert.equal(table.classList.contains('crt-sortable-table'), true);
    } finally {
      console.error = originalError;
      workspace.getLeavesOfType = originalLeaves;
      sortingPlugin.onunload();
      throwingView.containerEl.remove();
      sortingView.containerEl.remove();
    }
  }

  console.log('ALL MAIN TESTS PASS');
}

void main().catch(error => {
  console.error(error);
  process.exit(1);
});

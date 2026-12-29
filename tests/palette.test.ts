import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { installDomFactories } from './obsidian-dom';

type Position = { line: number; ch: number };
type Selection = { from: Position; to: Position };

interface MockEditorLike {
  text: string;
  cursor: Position;
  selection: Selection | null;
  setCursor(pos: Position): void;
  setSelection(from: Position, to: Position): void;
  somethingSelected(): boolean;
  getValue(): string;
  getCursor(which?: 'from' | 'to' | 'head' | 'anchor'): Position;
  focus(): void;
}

interface CommandStub {
  id: string;
  name: string;
  icon?: string;
}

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
    KeyboardEvent: win.KeyboardEvent,
    MouseEvent: win.MouseEvent,
    MutationObserver: win.MutationObserver,
  });

  const obsidian = await import('obsidian');
  const {
    buildPaletteItems,
    paletteBreadcrumb,
    paletteSearchText,
  } = await import('../src/palette/items');
  const { filterPaletteItems } = await import('../src/palette/search');
  const { ToolbarSearchModal } = await import('../src/palette/modal');
  const { runPaletteItem } = await import('../src/palette/run');
  const { closeColorPicker } = await import('../src/actions/color-picker');
  const { createDefaultConfig } = await import('../src/config/defaults');
  const { evaluateAvailability } = await import('../src/actions/availability');
  const { BUILTIN_IDS } = await import('../src/actions/builtin-ids');
  const { defaultTabName, t, translationsFor } = await import('../src/i18n');

  const Notice = obsidian.Notice;
  const view = new obsidian.MarkdownView();
  doc.body.appendChild(view.containerEl);

  const commands: CommandStub[] = [
    { id: 'editor:undo', name: 'Undo', icon: 'undo-2' },
    { id: 'editor:redo', name: 'Redo', icon: 'redo-2' },
    { id: 'editor:toggle-bullet-list', name: 'Toggle bullet list', icon: 'list' },
    { id: 'editor:toggle-numbered-list', name: 'Toggle numbered list', icon: 'list-ordered' },
    { id: 'editor:toggle-checklist-status', name: 'Toggle checklist status', icon: 'list-checks' },
    { id: 'editor:unindent-list', name: 'Unindent list', icon: 'indent-decrease' },
    { id: 'editor:indent-list', name: 'Indent list', icon: 'indent-increase' },
    { id: 'editor:toggle-blockquote', name: 'Toggle blockquote', icon: 'quote' },
    { id: 'editor:insert-link', name: 'Insert link', icon: 'link' },
    { id: 'editor:insert-wikilink', name: 'Insert wikilink', icon: 'file-symlink' },
    { id: 'editor:toggle-comments', name: 'Toggle comments', icon: 'message-square' },
    { id: 'editor:insert-horizontal-rule', name: 'Insert horizontal rule', icon: 'minus' },
    { id: 'editor:open-search', name: 'Search', icon: 'search' },
    { id: 'editor:open-search-replace', name: 'Search and replace', icon: 'replace' },
    { id: 'markdown:toggle-preview', name: 'Toggle reading view', icon: 'book-open' },
    { id: 'editor:toggle-source', name: 'Toggle source mode', icon: 'code-2' },
    { id: 'editor:fold-all', name: 'Fold all', icon: 'chevrons-down-up' },
    { id: 'editor:unfold-all', name: 'Unfold all', icon: 'chevrons-up-down' },
    { id: 'editor:table-row-before', name: 'Insert row above', icon: 'arrow-up-from-line' },
    { id: 'editor:table-row-after', name: 'Insert row below', icon: 'arrow-down-from-line' },
  ];

  const executed: string[] = [];
  const app = {
    workspace: {
      getActiveViewOfType: () => view,
      getLeavesOfType: () => [],
      on: () => ({ event: 'noop' }),
    },
    commands: {
      listCommands: () => commands,
      executeCommandById: (id: string) => {
        executed.push(id);
        return true;
      },
    },
    hotkeyManager: {
      defaultKeys: {
        'custom-ribbon-toolbar:toggle-bold': [{ modifiers: ['Mod'], key: 'b' }],
      },
      customKeys: {},
    },
    setting: {
      open: () => {},
      openTabById: () => {},
    },
    vault: {},
    metadataCache: {},
  };

  (view as unknown as { app: unknown }).app = app;

  const editor = view.editor as unknown as MockEditorLike;

  const resetEditor = (text = '', cursor: Position = { line: 0, ch: 0 }): void => {
    view.setMode('source');
    editor.text = text;
    editor.cursor = cursor;
    editor.selection = null;
  };

  const makePlugin = (settings: unknown) => ({
    app,
    manifest: { id: 'custom-ribbon-toolbar', name: 'Custom Ribbon Toolbar' },
    settings,
    saveSettings: async () => true,
    refreshBars: () => {},
    refreshActiveStates: () => {},
  });

  const findTab = (settings: any, id: string) => settings.tabs.find((tab: any) => tab.id === id);
  const findGroup = (settings: any, tabId: string, groupId: string) =>
    findTab(settings, tabId)?.groups.find((group: any) => group.id === groupId);
  const findButton = (
    settings: any,
    tabId: string,
    groupId: string,
    buttonId: string,
  ) => findGroup(settings, tabId, groupId)?.buttons.find((button: any) => button.id === buttonId);
  const ribbonTabIds = (settings: any, inTable = false): string[] => {
    const ids = settings.tabs
      .filter((tab: any) => !tab.hidden && tab.context !== 'table')
      .map((tab: any) => tab.id as string);
    if (inTable) {
      const tableTab = settings.tabs.find(
        (tab: any) => !tab.hidden && tab.context === 'table',
      );
      if (tableTab) ids.push(tableTab.id);
    }
    return ids;
  };

  const searchFactory = (query: string) => (text: string) => (
    text.toLowerCase().includes(query.toLowerCase())
      ? { score: 0, matches: [] }
      : null
  );

  const paletteItem = (overrides: Record<string, unknown> = {}) => ({
    id: 'command:editor:undo',
    kind: 'command',
    commandId: 'editor:undo',
    label: 'Undo',
    icon: 'undo-2',
    description: '',
    hotkey: '',
    breadcrumb: 'Home · History',
    searchText: '',
    requiresText: false,
    available: true,
    unavailableReason: null,
    order: 0,
    ...overrides,
  });

  // Default layout: visible leaf actions only.
  {
    resetEditor('hello', { line: 0, ch: 2 });
    const settings = createDefaultConfig();
    const items = buildPaletteItems(makePlugin(settings) as never, view, ribbonTabIds(settings));
    assert.ok(items.length > 20, 'default layout produces palette items');
    assert.ok(items.some(item => item.id === 'builtin:toggle-bold'));
    assert.ok(items.every(item => item.kind === 'command' || item.kind === 'builtin'));
    assert.ok(!items.some(item => item.breadcrumb.startsWith('Table')), 'table tab is absent outside a table');
    assert.ok(!items.some(item => item.id === 'builtin:heading-menu'), 'menu button is not an item');

    const headingItems = items.filter(item => item.id.startsWith('builtin:heading-'));
    assert.equal(headingItems.length, 7, 'menu items are flattened without separators');
    assert.ok(headingItems.some(item => item.id === 'builtin:heading-3'));
    for (const id of [
      'builtin:background-color',
      'builtin:camel-case',
      'builtin:merge-lines',
      'builtin:cleanup-bare-urls',
      'builtin:table-of-contents',
    ]) {
      assert.ok(items.some(item => item.id === id), `reorganized menu action ${id} is searchable`);
    }

    const bold = items.find(item => item.id === 'builtin:toggle-bold');
    assert.ok(bold);
    assert.ok(bold.searchText.includes('bold'));
    assert.ok(bold.searchText.includes('home'));
    assert.ok(bold.searchText.includes('font'));
    assert.ok(bold.searchText.includes('ctrl+b'));
    assert.ok(bold.available, 'bold is available with a text target');

    const linkDialog = items.find(item => item.id === 'builtin:insert-link');
    assert.ok(linkDialog);
    assert.equal(linkDialog.label, t('insertLink.command'));
    assert.equal(linkDialog.description, t('insertLink.description'));
  }

  // Hidden button, group, and tab.
  {
    resetEditor();
    const settings = createDefaultConfig();
    const bold = findButton(settings, 'home', 'home.font', 'home.font.bold');
    assert.ok(bold);
    bold.hidden = true;
    const items = buildPaletteItems(makePlugin(settings) as never, view, ribbonTabIds(settings));
    assert.ok(!items.some(item => item.id === 'builtin:toggle-bold'), 'hidden button is skipped');
  }

  {
    resetEditor();
    const settings = createDefaultConfig();
    const fontGroup = findGroup(settings, 'home', 'home.font');
    assert.ok(fontGroup);
    fontGroup.hidden = true;
    const items = buildPaletteItems(makePlugin(settings) as never, view, ribbonTabIds(settings));
    assert.ok(!items.some(item => item.id === 'builtin:toggle-bold'), 'hidden group is skipped');
    assert.ok(!items.some(item => item.id === 'builtin:toggle-italic'), 'hidden group skips all buttons');
  }

  {
    resetEditor();
    const settings = createDefaultConfig();
    const home = findTab(settings, 'home');
    assert.ok(home);
    home.hidden = true;
    const items = buildPaletteItems(makePlugin(settings) as never, view, ['home', 'insert']);
    assert.ok(!items.some(item => item.id === 'builtin:toggle-bold'), 'hidden tab is skipped even if listed');
    assert.ok(!items.some(item => item.id === 'builtin:open-settings'), 'hidden tab skips its groups');
  }

  // Dedupe: the first tab wins.
  {
    resetEditor();
    const settings = createDefaultConfig();
    settings.tabs.unshift({
      id: 'favorites',
      name: 'Favorites',
      hidden: false,
      groups: [
        {
          id: 'favorites.group',
          name: 'Quick',
          hidden: false,
          buttons: [
            {
              id: 'favorites.bold',
              kind: 'builtin',
              builtinId: BUILTIN_IDS.toggleBold,
              icon: 'bold',
              label: 'Ж',
              size: 'small',
              hidden: false,
            },
          ],
        },
      ],
    });

    const items = buildPaletteItems(makePlugin(settings) as never, view, ribbonTabIds(settings));
    const boldItems = items.filter(item => item.id === 'builtin:toggle-bold');
    assert.equal(boldItems.length, 1, 'duplicate actions are collapsed');
    assert.equal(boldItems[0].label, 'Ж', 'first occurrence label wins');
    assert.ok(boldItems[0].breadcrumb.startsWith('Favorites'), 'first occurrence breadcrumb wins');
    assert.ok(boldItems[0].searchText.includes('ж'));
    assert.ok(boldItems[0].searchText.includes('bold'));
    assert.ok(boldItems[0].searchText.includes('favorites'));
    assert.ok(boldItems[0].searchText.includes('quick'));

    for (const translation of translationsFor('button.bold')) {
      assert.ok(
        boldItems[0].searchText.includes(translation.toLowerCase()),
        `search text includes translation ${translation}`,
      );
    }
  }

  // A hidden duplicate does not shadow the same action on a visible tab.
  {
    resetEditor();
    const settings = createDefaultConfig();
    settings.tabs.unshift({
      id: 'hidden-favorites',
      name: 'Hidden favorites',
      hidden: true,
      groups: [{
        id: 'hidden-favorites.group',
        hidden: false,
        buttons: [{
          id: 'hidden-favorites.bold',
          kind: 'builtin',
          builtinId: BUILTIN_IDS.toggleBold,
          icon: 'bold',
          label: 'Hidden bold',
          size: 'small',
          hidden: false,
        }],
      }],
    });
    const items = buildPaletteItems(
      makePlugin(settings) as never,
      view,
      ['hidden-favorites', ...ribbonTabIds(settings)],
    );
    const bold = items.find(item => item.id === 'builtin:toggle-bold');
    assert.ok(bold);
    assert.notEqual(bold.label, 'Hidden bold');
    assert.ok(bold.breadcrumb.startsWith(defaultTabName('home')));
  }

  // Missing command stays visible if it has a custom label; unknown builtin is dropped.
  {
    resetEditor();
    const settings = createDefaultConfig();
    const fontGroup = findGroup(settings, 'home', 'home.font');
    assert.ok(fontGroup);
    fontGroup.buttons.push({
      id: 'home.font.missing',
      kind: 'command',
      commandId: 'missing:command',
      icon: 'command',
      label: 'Missing action',
      size: 'small',
      hidden: false,
    });
    fontGroup.buttons.push({
      id: 'home.font.unknownBuiltin',
      kind: 'builtin',
      builtinId: 'not-a-builtin',
      icon: 'command',
      size: 'small',
      hidden: false,
    });

    const items = buildPaletteItems(makePlugin(settings) as never, view, ribbonTabIds(settings));
    const missing = items.find(item => item.id === 'command:missing:command');
    assert.ok(missing, 'missing command with a custom label is kept');
    assert.equal(missing.label, 'Missing action');
    assert.ok(missing.searchText.includes('missing:command'));
    assert.ok(!items.some(item => item.id === 'builtin:not-a-builtin'), 'unknown builtin is dropped');
  }

  // Tab visibility comes from the ribbon snapshot, not from cursor detection.
  {
    const settings = createDefaultConfig();
    const plugin = makePlugin(settings) as never;
    const persistent = ribbonTabIds(settings);
    const withTable = ribbonTabIds(settings, true);

    resetEditor();
    const outside = buildPaletteItems(plugin, view, persistent);
    assert.ok(!outside.some(item => item.breadcrumb.startsWith('Table')));

    const forcedVisible = buildPaletteItems(plugin, view, withTable);
    assert.ok(
      forcedVisible.some(item => item.breadcrumb.startsWith('Table')),
      'snapshot includes Table even outside a table',
    );
    const forcedAlign = forcedVisible.find(item => item.id === 'builtin:table-align-default');
    assert.equal(forcedAlign?.available, false);
    assert.equal(forcedAlign?.unavailableReason, 'table');

    resetEditor('| H |\n| --- |\n| a |', { line: 2, ch: 2 });
    const snapshotWithoutTable = buildPaletteItems(plugin, view, persistent);
    assert.ok(
      !snapshotWithoutTable.some(item => item.breadcrumb.startsWith('Table')),
      'snapshot excludes Table inside a table',
    );
    const inside = buildPaletteItems(plugin, view, withTable);
    assert.ok(inside.some(item => item.breadcrumb.startsWith('Table')), 'table tab appears when snapshot includes it');
    const alignDefault = inside.find(item => item.id === 'builtin:table-align-default');
    assert.ok(alignDefault, 'table action item is present');
    assert.ok(alignDefault.available, 'table action is available in a table');

    const reversed = buildPaletteItems(plugin, view, [...persistent].reverse());
    const lastTabId = persistent[persistent.length - 1];
    assert.ok(reversed[0]?.breadcrumb.startsWith(defaultTabName(lastTabId)), 'snapshot order drives item order');
    assert.equal(
      buildPaletteItems(plugin, view, [...persistent, ...persistent, 'missing-tab']).length,
      outside.length,
      'unknown and duplicate tab IDs are ignored',
    );
    assert.deepEqual(buildPaletteItems(plugin, view, []), [], 'an empty snapshot produces no items');

    const hiddenTable = findTab(settings, 'table');
    assert.ok(hiddenTable);
    hiddenTable.hidden = true;
    const hiddenSnapshot = buildPaletteItems(plugin, view, withTable);
    assert.ok(
      !hiddenSnapshot.some(item => item.breadcrumb.startsWith('Table')),
      'hidden table tab is skipped even if the snapshot lists it',
    );
    hiddenTable.hidden = false;

    const hiddenHome = findTab(settings, 'home');
    assert.ok(hiddenHome);
    hiddenHome.hidden = true;
    const hiddenHomeItems = buildPaletteItems(plugin, view, ['home', 'insert']);
    assert.ok(!hiddenHomeItems.some(item => item.id === 'builtin:toggle-bold'));
    hiddenHome.hidden = false;
  }

  // Availability: builtin flags, command requiresText, reason priority.
  {
    resetEditor('');
    const settings = createDefaultConfig();
    let items = buildPaletteItems(makePlugin(settings) as never, view, ribbonTabIds(settings));
    const fontColor = items.find(item => item.id === 'builtin:font-color');
    assert.ok(fontColor);
    assert.equal(fontColor.available, false);
    assert.equal(fontColor.unavailableReason, 'text');

    const clear = items.find(item => item.id === 'builtin:clear-formatting');
    assert.ok(clear);
    assert.equal(clear.available, false);
    assert.equal(clear.unavailableReason, 'selection');

    resetEditor('hello', { line: 0, ch: 2 });
    items = buildPaletteItems(makePlugin(settings) as never, view, ribbonTabIds(settings));
    assert.equal(items.find(item => item.id === 'builtin:font-color')?.available, true);

    editor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 5 });
    items = buildPaletteItems(makePlugin(settings) as never, view, ribbonTabIds(settings));
    assert.equal(items.find(item => item.id === 'builtin:clear-formatting')?.available, true);

    const context = {
      editor: view.editor,
      hasText: false,
      hasSelection: false,
      inTable: false,
    };
    assert.equal(
      evaluateAvailability(BUILTIN_IDS.tableAlignDefault, false, context).reason,
      'table',
    );
    assert.equal(
      evaluateAvailability(BUILTIN_IDS.tableAlignDefault, false, { ...context, editor: null }).reason,
      'editor',
    );
    assert.equal(
      evaluateAvailability(BUILTIN_IDS.clearFormatting, false, context).reason,
      'selection',
    );
    assert.equal(
      evaluateAvailability(undefined, true, context).reason,
      'text',
    );
    assert.equal(evaluateAvailability(undefined, false, context).available, true);
  }

  // Search and ordering.
  {
    resetEditor();
    const settings = createDefaultConfig();
    const items = buildPaletteItems(makePlugin(settings) as never, view, ribbonTabIds(settings));

    const all = filterPaletteItems(items, '', searchFactory);
    assert.deepEqual(all.map(item => item.id), items.map(item => item.id), 'empty query keeps order');

    const headings = filterPaletteItems(items, 'heading', searchFactory);
    assert.ok(headings.length > 0, 'heading query finds items');
    assert.ok(headings.every(item => item.searchText.includes('heading')));

    const favoritesSettings = createDefaultConfig();
    favoritesSettings.tabs.unshift({
      id: 'favorites',
      name: 'Favorites',
      hidden: false,
      groups: [
        {
          id: 'favorites.group',
          name: 'Quick',
          hidden: false,
          buttons: [
            {
              id: 'favorites.bold',
              kind: 'builtin',
              builtinId: BUILTIN_IDS.toggleBold,
              icon: 'bold',
              size: 'small',
              hidden: false,
            },
          ],
        },
      ],
    });
    const favoritesItems = buildPaletteItems(
      makePlugin(favoritesSettings) as never,
      view,
      ribbonTabIds(favoritesSettings),
    );
    const favorites = filterPaletteItems(favoritesItems, 'favorites', searchFactory);
    assert.ok(favorites.length > 0, 'favorites query finds items');
    assert.ok(favorites.every(item => item.searchText.includes('favorites')));

    const none = filterPaletteItems(items, 'no-such-thing', searchFactory);
    assert.deepEqual(none, [], 'unknown query returns no items');

    const allSameScore = filterPaletteItems(
      items,
      'x',
      () => () => ({ score: 0, matches: [] }),
    );
    assert.deepEqual(
      allSameScore.map(item => item.order),
      items.map(item => item.order),
      'equal scores keep source order',
    );
  }

  assert.equal(paletteSearchText(['Bold', 'Home', null, undefined]), 'bold home');
  assert.equal(
    paletteBreadcrumb('Home', 'Font', 'More'),
    'Home · Font · More',
  );

  // Modal rendering, filtering, disabled selection, and focus restoration.
  {
    resetEditor('hello', { line: 0, ch: 2 });
    const modalSettings = createDefaultConfig();
    const modal = new ToolbarSearchModal(
      app as never,
      makePlugin(modalSettings) as never,
      view,
      {
        visibleTabIds: ribbonTabIds(modalSettings),
        onChoose: () => {},
      },
    );
    modal.open();

    const all = modal.getSuggestions('');
    assert.ok(all.length > 20, 'modal exposes palette items');
    const headings = modal.getSuggestions('heading');
    assert.ok(headings.length > 0, 'modal filters by query');

    const bold = all.find(item => item.id === 'builtin:toggle-bold');
    assert.ok(bold);
    const row = doc.createElement('div');
    modal.renderSuggestion(bold, row);
    assert.ok(row.querySelector('.crt-toolbar-search-label'));
    assert.ok(row.querySelector('.crt-toolbar-search-breadcrumb'));
    assert.ok(row.querySelector('.crt-toolbar-search-hotkey'));
    assert.equal(row.getAttribute('aria-disabled'), 'false');

    const chosen: string[] = [];
    const chooseSettings = createDefaultConfig();
    const chooseModal = new ToolbarSearchModal(
      app as never,
      makePlugin(chooseSettings) as never,
      view,
      {
        visibleTabIds: ribbonTabIds(chooseSettings),
        onChoose: item => chosen.push(item.id),
      },
    );
    chooseModal.open();
    const available = chooseModal
      .getSuggestions('')
      .find(item => item.id === 'builtin:toggle-bold');
    assert.ok(available);
    editor.focusCount = 0;
    chooseModal.selectSuggestion(available, new win.MouseEvent('click'));
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.deepEqual(chosen, ['builtin:toggle-bold'], 'available item is chosen');
    assert.ok(editor.focusCount > 0, 'closing the modal restores editor focus');

    resetEditor('');
    const disabledSettings = createDefaultConfig();
    const disabledModal = new ToolbarSearchModal(
      app as never,
      makePlugin(disabledSettings) as never,
      view,
      {
        visibleTabIds: ribbonTabIds(disabledSettings),
        onChoose: item => chosen.push(item.id),
      },
    );
    disabledModal.open();
    const disabled = disabledModal
      .getSuggestions('')
      .find(item => item.id === 'builtin:font-color');
    assert.ok(disabled);
    assert.equal(disabled.available, false);
    chosen.length = 0;
    Notice.messages.length = 0;
    disabledModal.selectSuggestion(disabled, new win.MouseEvent('click'));
    assert.deepEqual(chosen, [], 'disabled item is not chosen');
    assert.ok(Notice.messages.length > 0, 'disabled item shows a reason');
  }

  // Execution adapter.
  {
    resetEditor('hello', { line: 0, ch: 2 });
    const executionSettings = createDefaultConfig();
    const plugin = makePlugin(executionSettings) as never;
    const visibleTabIds = ribbonTabIds(executionSettings);

    executed.length = 0;
    runPaletteItem(plugin, view, paletteItem());
    assert.deepEqual(executed, ['editor:undo'], 'command item executes the command');

    Notice.messages.length = 0;
    runPaletteItem(plugin, view, paletteItem({
      id: 'command:missing',
      commandId: undefined,
      label: 'Missing action',
    }));
    assert.ok(
      Notice.messages.some(message => message.includes('Missing action')),
      'missing command id shows a notice',
    );

    resetEditor('');
    executed.length = 0;
    Notice.messages.length = 0;
    runPaletteItem(plugin, view, paletteItem({ requiresText: true }));
    assert.deepEqual(executed, [], 'requiresText guard blocks execution without text');
    assert.ok(Notice.messages.length > 0);

    resetEditor('hello');
    editor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 5 });
    const boldItems = buildPaletteItems(plugin, view, visibleTabIds);
    const bold = boldItems.find(item => item.id === 'builtin:toggle-bold');
    assert.ok(bold);
    runPaletteItem(plugin, view, bold);
    assert.equal(editor.text, '**hello**', 'builtin action executes');

    resetEditor('hello');
    const headingItems = buildPaletteItems(plugin, view, visibleTabIds);
    const heading = headingItems.find(item => item.id === 'builtin:heading-2');
    assert.ok(heading);
    runPaletteItem(plugin, view, heading);
    assert.equal(editor.text, '## hello', 'flattened menu item executes');

    resetEditor('hello', { line: 0, ch: 2 });
    const colorItems = buildPaletteItems(plugin, view, visibleTabIds);
    const fontColor = colorItems.find(item => item.id === 'builtin:font-color');
    assert.ok(fontColor);
    runPaletteItem(plugin, view, fontColor);
    assert.ok(doc.querySelector('.crt-color-popover'), 'builtin without commandId opens its UI');
    closeColorPicker();
    assert.equal(doc.querySelector('.crt-color-popover'), null);

    Notice.messages.length = 0;
    runPaletteItem(plugin, view, paletteItem({
      id: 'builtin:not-a-builtin',
      kind: 'builtin',
      commandId: undefined,
      builtinId: 'not-a-builtin',
      label: 'Unknown builtin',
    }));
    assert.ok(Notice.messages.length > 0, 'unknown builtin shows a notice');

    const originalExecute = app.commands.executeCommandById;
    app.commands.executeCommandById = () => false;
    Notice.messages.length = 0;
    runPaletteItem(plugin, view, paletteItem({
      id: 'command:editor:missing-exec',
      commandId: 'editor:missing-exec',
      label: 'Missing exec',
    }));
    assert.ok(
      Notice.messages.some(message => message.includes('editor:missing-exec')),
      'failed command shows commandUnavailable',
    );
    app.commands.executeCommandById = originalExecute;
  }

  console.log('ALL PALETTE TESTS PASS');
}

void main().catch(error => {
  console.error(error);
  process.exit(1);
});

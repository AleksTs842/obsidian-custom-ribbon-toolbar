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
    KeyboardEvent: win.KeyboardEvent,
    MouseEvent: win.MouseEvent,
    MutationObserver: win.MutationObserver,
  });

  const proto = win.HTMLElement.prototype as unknown as Record<string, unknown>;
  proto.addClass = function (this: HTMLElement, cls: string): void { this.classList.add(cls); };
  proto.empty = function (this: HTMLElement): void { this.replaceChildren(); };

  const {
    hotkeyLabelsForCommand,
    openHotkeySettingsForCommand,
    commandHotkeyLabel,
  } = await import('../src/utils/hotkeys');
  const { SearchSettingsPage } = await import('../src/settings/search-page');
  const { toolbarSearchCommandId } = await import('../src/palette/constants');

  const fullId = toolbarSearchCommandId('custom-ribbon-toolbar');
  assert.equal(fullId, 'custom-ribbon-toolbar:open-toolbar-search');

  const calls: string[] = [];
  const app = {
    setting: {
      open: () => calls.push('open'),
      openTabById: (id: string) => {
        calls.push(id);
        return {
          setQuery: (query: string) => calls.push(query),
        };
      },
    },
    hotkeyManager: {
      customKeys: {
        [fullId]: [
          { modifiers: ['Mod', 'Shift'], key: 'p' },
          { modifiers: ['Mod', 'Alt'], key: 'k' },
        ],
      },
      defaultKeys: {},
    },
    commands: {
      listCommands: () => [],
      executeCommandById: () => true,
    },
  };

  assert.deepEqual(
    hotkeyLabelsForCommand(app as never, fullId),
    ['Ctrl+Shift+P', 'Ctrl+Alt+K'],
  );
  assert.equal(commandHotkeyLabel(app as never, fullId), 'Ctrl+Shift+P');

  assert.equal(openHotkeySettingsForCommand(app as never, fullId), true);
  assert.deepEqual(calls, ['open', 'hotkeys', fullId]);

  const fallbackApp = {
    ...app,
    setting: {
      open: () => {},
      openTabById: () => ({}),
    },
  };
  assert.equal(openHotkeySettingsForCommand(fallbackApp as never, fullId), false);

  assert.equal(
    openHotkeySettingsForCommand({ hotkeyManager: app.hotkeyManager } as never, fullId),
    false,
  );

  const noHotkeysApp = {
    ...app,
    hotkeyManager: {
      customKeys: { [fullId]: [] },
      defaultKeys: {},
    },
  };
  assert.deepEqual(hotkeyLabelsForCommand(noHotkeysApp as never, fullId), []);

  const host = {
    app,
    manifest: { id: 'custom-ribbon-toolbar', name: 'Custom Ribbon Toolbar' },
    settings: {},
    saveSettings: async () => true,
    refreshBars: () => {},
    refreshActiveStates: () => {},
  };

  const page = new SearchSettingsPage(host as never);
  page.display();
  assert.equal(page.title, 'Ribbon toolbar search');
  assert.ok(page.containerEl.children.length >= 5, 'search page renders hint and settings rows');
  assert.equal(page.containerEl.querySelectorAll('.crt-hint-desc').length, 2);

  console.log('ALL SEARCH SETTINGS TESTS PASS');
}

void main().catch(error => {
  console.error(error);
  process.exit(1);
});

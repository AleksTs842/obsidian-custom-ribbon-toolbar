import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import type { ButtonConfig, PluginHost } from '../src/types';
import { installDomFactories } from './obsidian-dom';

interface TestEditor {
  text: string;
  cursor: { line: number; ch: number };
  setCursor(pos: { line: number; ch: number }): void;
  setSelection(from: { line: number; ch: number }, to: { line: number; ch: number }): void;
}

async function main(): Promise<void> {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    pretendToBeVisual: true,
    url: 'http://localhost/',
  });
  const win = dom.window as unknown as Window & typeof globalThis;
  installDomFactories(win);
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
  });

  const { createDefaultConfig } = await import('../src/config/defaults');
  const { createButton, updateButtonStates } = await import('../src/bar/button');
  const { MarkdownView } = await import('obsidian');

  const executed: string[] = [];
  const app = {
    commands: {
      executeCommandById: (id: string) => {
        executed.push(id);
        return true;
      },
      listCommands: () => [],
    },
    workspace: {},
  };
  const plugin = {
    app,
    manifest: { id: 'custom-ribbon-toolbar', name: 'Custom Ribbon Toolbar', version: '0.1.0' },
    settings: createDefaultConfig(),
    saveSettings: async () => true,
    refreshBars: () => {},
    refreshActiveStates: () => {},
  } as unknown as PluginHost;

  const view = new MarkdownView(app as never);
  const editor = view.editor as unknown as TestEditor;
  const container = doc.createElement('div');
  doc.body.appendChild(container);

  const addButton = (config: ButtonConfig): HTMLButtonElement => createButton(container, {
    plugin,
    view: view as never,
    config,
  });

  const bold = addButton({
    id: 'test.bold',
    kind: 'builtin',
    builtinId: 'toggle-bold',
    icon: 'bold',
    size: 'small',
    hidden: false,
  });
  const command = addButton({
    id: 'test.command',
    kind: 'command',
    commandId: 'editor:toggle-bold',
    icon: 'bold',
    size: 'small',
    hidden: false,
    requiresText: true,
  });
  const always = addButton({
    id: 'test.always',
    kind: 'command',
    commandId: 'editor:paste',
    icon: 'clipboard-paste',
    size: 'small',
    hidden: false,
  });

  const isDisabled = (button: HTMLButtonElement): boolean => (
    button.classList.contains('is-disabled')
    && button.getAttribute('aria-disabled') === 'true'
  );

  editor.text = '';
  editor.setCursor({ line: 0, ch: 0 });
  updateButtonStates(container, view as never);
  assert.equal(isDisabled(bold), true);
  assert.equal(isDisabled(command), true);
  assert.equal(isDisabled(always), false);
  assert.equal(bold.dataset.disabledReason, 'text');

  command.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.deepEqual(executed, []);

  editor.text = 'hello  world';
  editor.setCursor({ line: 0, ch: 0 });
  updateButtonStates(container, view as never);
  assert.equal(isDisabled(bold), false);
  assert.equal(isDisabled(command), false);

  editor.setCursor({ line: 0, ch: 6 });
  updateButtonStates(container, view as never);
  assert.equal(isDisabled(bold), true);

  editor.setSelection({ line: 0, ch: 5 }, { line: 0, ch: 6 });
  updateButtonStates(container, view as never);
  assert.equal(isDisabled(bold), true);

  editor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 5 });
  updateButtonStates(container, view as never);
  assert.equal(isDisabled(bold), false);
  assert.equal(isDisabled(command), false);

  editor.setCursor({ line: 0, ch: 6 });
  updateButtonStates(container, view as never);
  assert.equal(isDisabled(bold), true);
  command.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.deepEqual(executed, []);

  editor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 5 });
  updateButtonStates(container, view as never);
  command.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.deepEqual(executed, ['editor:toggle-bold']);

  // Reading view exposes no editor to availability or cleanup actions.
  const cleanupButton = addButton({
    id: 'test.cleanup',
    kind: 'builtin',
    builtinId: 'cleanup-trailing-spaces',
    icon: 'eraser',
    size: 'small',
    hidden: false,
  });
  const propertiesButton = addButton({
    id: 'test.properties',
    kind: 'builtin',
    builtinId: 'properties-popover',
    icon: 'info',
    size: 'small',
    hidden: false,
  });
  const settingsButton = addButton({
    id: 'test.settings',
    kind: 'builtin',
    builtinId: 'open-settings',
    icon: 'settings',
    size: 'small',
    hidden: false,
  });
  const { editorForView } = await import('../src/utils/view-state');
  editor.text = 'one  ';
  editor.setCursor({ line: 0, ch: 0 });
  view.setMode('preview');
  assert.equal(editorForView(view as never), null);
  updateButtonStates(container, view as never);
  assert.equal(isDisabled(cleanupButton), true);
  assert.equal(cleanupButton.dataset.disabledReason, 'editor');
  assert.equal(isDisabled(propertiesButton), false);
  assert.equal(isDisabled(settingsButton), false);
  cleanupButton.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
  assert.equal(editor.text, 'one  ');

  view.setMode('source', false);
  assert.equal(editorForView(view as never), editor as never);
  updateButtonStates(container, view as never);
  assert.equal(isDisabled(cleanupButton), false);
  cleanupButton.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
  assert.equal(editor.text, 'one');

  editor.text = 'two  ';
  view.setMode('source', true);
  assert.equal(editorForView(view as never), editor as never);
  updateButtonStates(container, view as never);
  assert.equal(isDisabled(cleanupButton), false);
  cleanupButton.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
  assert.equal(editor.text, 'two');

  // A mouse click restores its captured selection once; a later keyboard click uses the current selection.
  editor.text = 'one two';
  editor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 3 });
  bold.dispatchEvent(new win.MouseEvent('mousedown', { bubbles: true, cancelable: true, detail: 1 }));
  bold.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
  assert.equal(editor.text, '**one** two');
  const twoStart = editor.text.indexOf('two');
  editor.setSelection({ line: 0, ch: twoStart }, { line: 0, ch: twoStart + 3 });
  bold.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, detail: 0 }));
  assert.equal(editor.text, '**one** **two**');
  const boldTwoStart = editor.text.indexOf('two');
  editor.setSelection({ line: 0, ch: boldTwoStart }, { line: 0, ch: boldTwoStart + 3 });
  bold.dispatchEvent(new win.MouseEvent('mousedown', { bubbles: true, cancelable: true, detail: 1 }));
  bold.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
  assert.equal(editor.text, '**one** two');

  const { hasTextTarget } = await import('../src/actions/format');
  assert.equal(hasTextTarget(editor as never), true);
  editor.text = '   ';
  editor.setCursor({ line: 0, ch: 1 });
  assert.equal(hasTextTarget(editor as never), false);

  const { renderButtonRow } = await import('../src/settings/button-row');
  const { Menu } = await import('obsidian');
  const rowHost = doc.createElement('div');
  doc.body.appendChild(rowHost);
  let rowChanges = 0;
  const rowConfig: ButtonConfig = {
    id: 'test.row',
    kind: 'command',
    commandId: 'editor:toggle-bold',
    icon: 'bold',
    size: 'small',
    hidden: false,
  };
  renderButtonRow(rowHost, plugin, rowConfig, {
    canMoveUp: false,
    canMoveDown: false,
    onChange: () => {
      rowChanges += 1;
    },
    onChangeAction: () => {},
    onEditMenu: () => {},
    onEditHint: () => {},
    onDelete: () => {},
    onMove: () => {},
  });
  const manage = rowHost.querySelector<HTMLButtonElement>('.crt-commands-icon-button');
  assert.ok(manage);
  manage.click();
  const requiresTextItem = Menu.last?.items.find(item => item.title === 'Enable only with selected text or the cursor on a word');
  assert.ok(requiresTextItem);
  requiresTextItem.click?.();
  assert.equal(rowConfig.requiresText, true);
  assert.equal(rowChanges, 1);

  manage.click();
  const clearItem = Menu.last?.items.find(item => item.title === 'Enable only with selected text or the cursor on a word');
  clearItem?.click?.();
  assert.equal(rowConfig.requiresText, undefined);
  assert.equal(rowChanges, 2);
}

main().then(
  () => console.log('ALL AVAILABILITY TESTS PASS'),
  error => {
    console.error(error);
    process.exitCode = 1;
  },
);

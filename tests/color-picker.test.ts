import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import type { Editor } from 'obsidian';
import type { PluginHost } from '../src/types';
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
    requestAnimationFrame: (callback: FrameRequestCallback) => win.setTimeout(() => callback(Date.now()), 0),
    cancelAnimationFrame: (id: number) => win.clearTimeout(id),
  });

  let showPickerCalls = 0;
  Object.defineProperty(win.HTMLInputElement.prototype, 'showPicker', {
    configurable: true,
    value(this: HTMLInputElement): void {
      if (this.classList.contains('crt-color-native')) showPickerCalls += 1;
    },
  });

  const { createDefaultConfig } = await import('../src/config/defaults');
  const { setLanguage } = await import('../src/i18n');
  const { closeColorPicker, openColorPicker } = await import('../src/actions/color-picker');

  setLanguage('en');

  const plugin = {
    settings: createDefaultConfig(),
    saveSettings: async () => true,
    refreshBars: () => {},
  } as unknown as PluginHost;

  const makeEditor = (text: string): Editor => ({
    somethingSelected: () => false,
    getCursor: () => ({ line: 0, ch: 0 }),
    getLine: () => text,
    getValue: () => text,
    posToOffset: (pos: { ch: number }) => pos.ch,
    offsetToPos: (offset: number) => ({ line: 0, ch: offset }),
    focus: () => {},
  }) as unknown as Editor;

  const anchor = doc.createElement('button');
  doc.body.appendChild(anchor);

  openColorPicker({ plugin, editor: makeEditor(''), anchor, kind: 'font' });
  assert.equal(doc.querySelector('.crt-color-popover'), null);

  const editor = makeEditor('hello');
  openColorPicker({ plugin, editor, anchor, kind: 'font' });

  const popover = doc.querySelector('.crt-color-popover');
  assert.ok(popover);
  assert.equal(doc.querySelector('.crt-color-well'), null);
  assert.ok(doc.querySelector('.crt-color-native'));

  const more = popover.querySelector<HTMLButtonElement>('.crt-color-more');
  assert.ok(more);
  assert.equal(more.getAttribute('aria-label'), 'More colors…');
  assert.equal(more.textContent?.includes('More colors…'), true);

  more.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.equal(showPickerCalls, 1);
  assert.equal(anchor.classList.contains('is-popover-open'), true);

  closeColorPicker();
  assert.equal(anchor.classList.contains('is-popover-open'), false);
  assert.equal(doc.querySelector('.crt-color-popover'), null);
}

main().then(
  () => console.log('ALL COLOR PICKER TESTS PASS'),
  error => {
    console.error(error);
    process.exitCode = 1;
  },
);

import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';

async function main(): Promise<void> {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    pretendToBeVisual: true,
    url: 'http://localhost/',
  });

  const win = dom.window as unknown as Window & typeof globalThis;
  const doc = win.document;
  const style = doc.createElement('style');
  style.textContent = readFileSync('styles.css', 'utf8');
  doc.head.appendChild(style);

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
  proto.createEl = function (
    this: HTMLElement,
    tag: string,
    options?: { cls?: string; text?: string },
  ): HTMLElement {
    const element = this.ownerDocument.createElement(tag);
    if (options?.cls) element.className = options.cls;
    if (options?.text) element.textContent = options.text;
    this.appendChild(element);
    return element;
  };
  proto.createDiv = function (
    this: HTMLElement,
    options?: { cls?: string; text?: string },
  ): HTMLElement {
    return (this as unknown as {
      createEl(tag: string, opts?: { cls?: string; text?: string }): HTMLElement;
    }).createEl('div', options);
  };

  const { createDefaultConfig } = await import('../src/config/defaults');
  const { setLanguage } = await import('../src/i18n');
  const { MarkdownView, Menu } = await import('obsidian');
  const { FloatingBar } = await import('../src/bar/floating');
  const {
    placeFloatingBar,
    selectAnchorRects,
  } = await import('../src/bar/floating-geometry');
  const { showMenuAt } = await import('../src/utils/menu');

  setLanguage('en');

  const host = {
    top: 0,
    left: 0,
    right: 800,
    bottom: 600,
    width: 800,
    height: 600,
  };
  const above = { top: 200, left: 100, right: 300, bottom: 220, width: 200, height: 20 };
  const below = { top: 500, left: 100, right: 300, bottom: 520, width: 200, height: 20 };
  const panel = { width: 200, height: 40 };

  const aboveResult = placeFloatingBar({
    above,
    below,
    panel,
    host,
    placement: 'auto',
  });
  assert.ok(aboveResult);
  assert.equal(aboveResult.side, 'above');
  assert.equal(aboveResult.left, 100);
  assert.equal(aboveResult.top, 152);

  const belowResult = placeFloatingBar({
    above,
    below,
    panel,
    host,
    placement: 'below',
  });
  assert.ok(belowResult);
  assert.equal(belowResult.side, 'below');
  assert.equal(belowResult.top, 528);

  const noRoomAbove = { ...above, top: 10, bottom: 30 };
  const noRoomBelow = { ...below, top: 590, bottom: 595 };
  assert.equal(placeFloatingBar({
    above: noRoomAbove,
    below: noRoomBelow,
    panel,
    host,
    placement: 'auto',
  }), null);

  const leftClamp = placeFloatingBar({
    above: { ...above, left: 0, right: 20, width: 20 },
    below,
    panel,
    host,
    placement: 'auto',
  });
  assert.ok(leftClamp);
  assert.equal(leftClamp.left, 8);

  const rightClamp = placeFloatingBar({
    above: { ...above, left: 780, right: 800, width: 20 },
    below,
    panel,
    host,
    placement: 'auto',
  });
  assert.ok(rightClamp);
  assert.equal(rightClamp.left, 592);

  const anchors = selectAnchorRects([
    { top: -40, left: 0, right: 10, bottom: 0, width: 10, height: 40 },
    { top: 100, left: 0, right: 10, bottom: 120, width: 10, height: 20 },
    { top: 300, left: 0, right: 10, bottom: 320, width: 10, height: 20 },
    { top: 700, left: 0, right: 10, bottom: 720, width: 10, height: 20 },
  ], host);
  assert.ok(anchors);
  assert.equal(anchors.above.top, 100);
  assert.equal(anchors.below.top, 300);

  const menuAnchorA = doc.createElement('button');
  const menuAnchorB = doc.createElement('button');
  doc.body.append(menuAnchorA, menuAnchorB);
  const firstMenu = new Menu();
  const secondMenu = new Menu();
  showMenuAt(firstMenu, menuAnchorA);
  assert.equal(firstMenu.hidden, false);
  showMenuAt(secondMenu, menuAnchorB);
  assert.equal(firstMenu.hidden, true);
  assert.equal(secondMenu.hidden, false);

  const view = new MarkdownView();
  doc.body.appendChild(view.containerEl);
  const settings = createDefaultConfig();
  settings.floating.enabled = true;
  const plugin = {
    app: {
      workspace: {
        getActiveViewOfType: () => view,
      },
      commands: {
        listCommands: () => [],
        executeCommandById: () => true,
      },
      hotkeyManager: {
        defaultKeys: {},
        customKeys: {},
      },
    },
    manifest: { id: 'custom-ribbon-toolbar', name: 'Custom Ribbon Toolbar' },
    settings,
    saveSettings: async () => true,
    refreshBars: () => {},
    refreshActiveStates: () => {},
  };

  const bar = new FloatingBar(plugin as never, view as never);
  bar.refresh();
  assert.ok(view.contentEl.classList.contains('crt-floating-host'));
  assert.equal(win.getComputedStyle(bar.root).display, 'none');
  assert.equal(view.contentEl.querySelectorAll('.crt-floating-row').length, 1);
  assert.equal(view.contentEl.querySelectorAll('.crt-floating .crt-btn').length, 17);
  assert.equal(view.contentEl.querySelectorAll('.crt-floating .crt-btn-small').length, 17);

  settings.floating.buttons[2].breakAfter = true;
  bar.refresh();
  assert.equal(view.contentEl.querySelectorAll('.crt-floating-row').length, 2);

  settings.floating.buttons[0].hidden = true;
  bar.refresh();
  assert.equal(view.contentEl.querySelectorAll('.crt-floating .crt-btn').length, 16);

  settings.floating.buttons[1].size = 'large';
  settings.floating.buttons[2].size = 'largeLabel';
  bar.refresh();
  assert.equal(view.contentEl.querySelectorAll('.crt-floating .crt-btn-large, .crt-floating .crt-btn-large-label').length, 0);
  assert.equal(view.contentEl.querySelectorAll('.crt-floating .crt-btn-label').length, 0);

  settings.floating.buttons = [];
  bar.refresh();
  assert.equal(view.contentEl.querySelectorAll('.crt-floating .crt-btn').length, 0);

  settings.floating.buttons = createDefaultConfig().floating.buttons;
  settings.floating.enabled = true;
  const editorEl = doc.createElement('div');
  editorEl.className = 'cm-editor';
  view.contentEl.appendChild(editorEl);
  const selectionRect = {
    top: 200, left: 100, right: 300, bottom: 220, width: 200, height: 20,
  } as DOMRect;
  const hostRect = {
    top: 0, left: 0, right: 800, bottom: 600, width: 800, height: 600,
  } as DOMRect;
  view.contentEl.getBoundingClientRect = () => hostRect;
  bar.root.getBoundingClientRect = () => ({
    top: 0, left: 0, right: 200, bottom: 40, width: 200, height: 40,
  } as DOMRect);
  doc.getSelection = (() => ({
    isCollapsed: false,
    rangeCount: 1,
    getRangeAt: () => ({
      commonAncestorContainer: editorEl,
      getClientRects: () => [selectionRect],
      getBoundingClientRect: () => selectionRect,
    }),
  })) as never;
  view.editor.text = 'hello';
  view.editor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 5 });
  bar.refresh();
  (bar as unknown as { update(): void }).update();
  assert.ok(bar.root.classList.contains('is-visible'));
  assert.equal(win.getComputedStyle(bar.root).display, 'flex');
  assert.equal(win.getComputedStyle(bar.root).visibility, 'visible');
  assert.equal(bar.root.style.left, '100px');
  assert.equal(bar.root.style.top, '152px');

  bar.destroy();
  assert.equal(view.contentEl.querySelector('.crt-floating'), null);
  assert.equal(view.contentEl.classList.contains('crt-floating-host'), false);

  console.log('ALL FLOATING TESTS PASS');
}

void main();

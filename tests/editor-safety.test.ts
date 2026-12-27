import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { Notice, TFile } from 'obsidian';
import { cutSelection, pastePlainText } from '../src/actions/clipboard';
import { runTransform, type TransformActionDefinition } from '../src/actions/run-transform';
import { runWrap } from '../src/actions/wrap';
import { extractMatchesAction } from '../src/actions/extract';
import { runChain, runChainPicker } from '../src/chains/run';
import type { ChainConfig } from '../src/chains/types';
import { openParamModal } from '../src/modals/params';
import { openWrapModal } from '../src/modals/wrap';
import { showPreview } from '../src/modals/preview';
import { actionFixture } from './action-context';
import { MockEditor, select } from './editor-stub';
import { installDomFactories } from './obsidian-dom';
import { t } from '../src/i18n';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

function clipboard(value: Partial<Clipboard>): void {
  Object.defineProperty(window.navigator, 'clipboard', {
    configurable: true,
    value,
  });
}

function confirm(selector: string): void {
  const button = document.querySelector<HTMLButtonElement>(`${selector} .mod-cta`);
  assert.ok(button, `confirmation button in ${selector}`);
  button.click();
}

const uppercase: TransformActionDefinition = {
  builtinId: 'test-uppercase',
  labelKey: 'button.uppercase',
  descriptionKey: 'desc.uppercase',
  icon: 'case-upper',
  commandId: 'test-uppercase',
  params: [{ name: 'prefix', type: 'text', labelKey: 'param.prefix', defaultValue: '' }],
  defaults: { prefix: '' },
  scope: 'selection',
  protection: {},
  transform: scope => ({
    ok: true, changed: true, text: scope.text.toUpperCase(), stats: { count: 1 },
  }),
};

const chain: ChainConfig = {
  id: 'test-chain', name: 'Wrap', scope: 'selection-or-block', preview: true,
  steps: [{ id: 'wrap', builtinId: 'wrap-lines', params: { prefix: '[', suffix: ']' } }],
};

async function main(): Promise<void> {
  const dom = new JSDOM('<!doctype html><html><body></body></html>');
  const win = dom.window as unknown as Window & typeof globalThis;
  installDomFactories(win);
  Object.assign(globalThis, { window: win, document: win.document });
  win.HTMLElement.prototype.addClass = function (...classes: string[]): void {
    this.classList.add(...classes);
  };
  win.HTMLElement.prototype.setText = function (text: string): void { this.textContent = text; };

  // Shared MockEditor preserves selection boundaries and counts one change per replacement.
  {
    const mock = new MockEditor('one\ntwo\nthree');
    mock.setSelection({ line: 1, ch: 0 }, { line: 1, ch: 3 });
    assert.deepEqual(mock.getCursor('from'), { line: 1, ch: 0 });
    assert.deepEqual(mock.getCursor('to'), { line: 1, ch: 3 });
    assert.equal(mock.somethingSelected(), true);
    mock.replaceSelection('TWO');
    assert.equal(mock.text, 'one\nTWO\nthree');
    assert.equal(mock.replaceCalls, 1);
    assert.equal(mock.selection, null);
    assert.equal(mock.somethingSelected(), false);
    assert.deepEqual(mock.getCursor('from'), { line: 1, ch: 3 });
    assert.deepEqual(mock.getCursor('to'), { line: 1, ch: 3 });

    assert.equal(mock.focusCount, 0);
    assert.equal(mock.focuses, 0);
    mock.focus();
    assert.equal(mock.focusCount, 1);
    assert.equal(mock.focuses, 1);

    mock.select(0, 3);
    assert.deepEqual(mock.getCursor('from'), { line: 0, ch: 0 });
    assert.deepEqual(mock.getCursor('to'), { line: 0, ch: 3 });
    assert.equal(mock.getSelection(), 'one');

    mock.setLine(2, 'THREE');
    assert.equal(mock.text, 'one\nTWO\nTHREE');
    assert.equal(mock.replaceCalls, 2);
    mock.scrollIntoView();
  }

  // Cut must delete the text that reached the clipboard, even if selection moves.
  {
    const mock = new MockEditor('alpha beta');
    select(mock, 0, 5);
    const { ctx } = actionFixture(mock);
    const write = deferred<void>();
    let copied = '';
    clipboard({ writeText: text => { copied = text; return write.promise; } });
    const pending = cutSelection(ctx);
    select(mock, 6, 10);
    write.resolve();
    await pending;
    assert.equal(copied, 'alpha');
    assert.equal(mock.text, ' beta');
    assert.equal(mock.replaceCalls, 1);
  }

  // Paste replaces the captured range and places the cursor after multiline text.
  {
    const mock = new MockEditor('alpha beta');
    select(mock, 0, 5);
    const { ctx } = actionFixture(mock);
    const read = deferred<string>();
    clipboard({ readText: () => read.promise });
    const pending = pastePlainText(ctx);
    select(mock, 6, 10);
    read.resolve('X\nY');
    await pending;
    assert.equal(mock.text, 'X\nY beta');
    assert.deepEqual(mock.getCursor(), { line: 1, ch: 1 });
    assert.equal(mock.replaceCalls, 1);
  }

  // A pending paste into an empty note also retains its original position.
  {
    const mock = new MockEditor('');
    const { ctx } = actionFixture(mock);
    clipboard({ readText: async () => 'hello' });
    await pastePlainText(ctx);
    assert.equal(mock.text, 'hello');
    assert.equal(mock.replaceCalls, 1);
  }

  for (const action of [cutSelection, pastePlainText]) {
    for (const conflict of ['text', 'file', 'deleted', 'closed', 'mode', 'editor', 'unload']) {
      const mock = new MockEditor('alpha beta');
      select(mock, 0, 5);
      const { ctx, file, files, view, plugin } = actionFixture(mock);
      const done = deferred<string>();
      clipboard({ readText: () => done.promise, writeText: () => done.promise.then(() => {}) });
      Notice.messages.length = 0;
      const pending = action(ctx);
      if (conflict === 'text') mock.text = 'NEW alpha beta';
      if (conflict === 'file') view.file = Object.assign(new TFile(), { path: 'other.md' });
      if (conflict === 'deleted') files.delete(file.path);
      if (conflict === 'closed') view.containerEl.remove();
      if (conflict === 'mode') view.getMode = () => 'preview';
      if (conflict === 'editor') view.editor = {} as never;
      if (conflict === 'unload') plugin.onunload();
      const before = mock.text;
      done.resolve('clipboard');
      await pending;
      assert.equal(mock.text, before, `${action.name}: ${conflict}`);
      assert.equal(mock.replaceCalls, 0, `${action.name}: ${conflict}`);
      assert.deepEqual(Notice.messages, conflict === 'unload' ? [] : [t('notice.editCancelled')]);
    }
  }

  for (const action of [cutSelection, pastePlainText]) {
    const mock = new MockEditor('alpha');
    select(mock, 0, 5);
    const { ctx } = actionFixture(mock);
    const done = deferred<never>();
    clipboard({ readText: () => done.promise, writeText: () => done.promise });
    Notice.messages.length = 0;
    const pending = action(ctx);
    done.reject(new Error('Clipboard denied'));
    await pending;
    assert.equal(mock.text, 'alpha');
    assert.equal(mock.replaceCalls, 0);
    assert.deepEqual(Notice.messages, [t('notice.clipboardUnavailable')]);
  }

  // Param dialogs and chain previews must reject stale documents before writing.
  for (const kind of ['transform', 'wrap', 'chain']) {
    for (const conflict of ['none', 'selection', 'text', 'outside-range', 'file', 'deleted', 'closed', 'unload', 'confirm-then-unload']) {
      const mock = new MockEditor('alpha beta');
      select(mock, 0, 5);
      const { ctx, file, files, view, plugin } = actionFixture(mock);
      plugin.settings.wrap.recent = [{ prefix: '[', suffix: ']' }];
      Notice.messages.length = 0;
      const pending = kind === 'transform'
        ? runTransform(ctx, uppercase)
        : kind === 'wrap' ? runWrap(ctx) : runChain(ctx, chain);
      const selector = kind === 'transform' ? '.crt-param-modal' : kind === 'wrap' ? '.crt-wrap-modal' : '.crt-preview-modal';
      if (kind === 'chain') await new Promise(resolve => setTimeout(resolve, 0));
      assert.ok(document.querySelector(selector));
      if (conflict === 'selection') select(mock, 6, 10);
      if (conflict === 'text') mock.text = 'NEW alpha beta';
      if (conflict === 'outside-range') mock.text = 'alpha CHANGED';
      if (conflict === 'file') view.file = Object.assign(new TFile(), { path: 'other.md' });
      if (conflict === 'deleted') files.delete(file.path);
      if (conflict === 'closed') view.containerEl.remove();
      if (conflict === 'unload') plugin.onunload();
      else confirm(selector);
      if (conflict === 'confirm-then-unload') plugin.onunload();
      await pending;
      assert.equal(document.querySelector(selector), null, 'dialog is closed');
      if (conflict === 'none' || conflict === 'selection') {
        assert.equal(mock.text, kind === 'transform' ? 'ALPHA beta' : '[alpha] beta');
        assert.equal(mock.replaceCalls, 1);
      } else {
        const expected = conflict === 'text' ? 'NEW alpha beta' : conflict === 'outside-range' ? 'alpha CHANGED' : 'alpha beta';
        assert.equal(mock.text, expected, `${kind}: ${conflict}`);
        assert.equal(mock.replaceCalls, 0, `${kind}: ${conflict}`);
        assert.deepEqual(Notice.messages, conflict.includes('unload') ? [] : [t('notice.editCancelled')]);
      }
    }
  }

  // The custom extraction apply callback must also keep the original insertion point.
  {
    const mock = new MockEditor('https://example.com tail');
    mock.setCursor({ line: 0, ch: 0 });
    const { ctx } = actionFixture(mock);
    const pending = runTransform(ctx, {
      ...extractMatchesAction,
      defaults: { ...extractMatchesAction.defaults, preset: 'urls', output: 'insert' },
    });
    mock.setCursor({ line: 0, ch: mock.text.length });
    confirm('.crt-param-modal');
    await pending;
    assert.ok(mock.text.startsWith('https://example.comhttps://example.com'));
    assert.equal(mock.replaceCalls, 1);
  }

  // A chooser created before unload cannot start a fresh chain afterwards.
  {
    const mock = new MockEditor('alpha');
    select(mock, 0, 5);
    const { ctx, plugin } = actionFixture(mock);
    plugin.settings.chains = [{ ...chain, preview: false, scope: 'selection-or-block' }];
    runChainPicker(ctx);
    const row = document.querySelector<HTMLButtonElement>('.crt-picker-item');
    assert.ok(row);
    plugin.onunload();
    assert.equal(document.querySelector('.crt-picker-modal'), null);
    row.click();
    assert.equal(mock.replaceCalls, 0);
  }

  // Already-aborted signals do not open a dialog or leave an unresolved promise.
  {
    const controller = new AbortController();
    controller.abort();
    const { app } = actionFixture(new MockEditor('')).ctx;
    assert.equal(await openParamModal({ app, signal: controller.signal, titleKey: 'button.uppercase', specs: [], values: {} }), null);
    assert.equal(await openWrapModal({ app, signal: controller.signal, prefix: '[', suffix: ']', recent: [], onClearRecent: async () => true }), null);
    assert.equal(await showPreview({ app, signal: controller.signal, titleKey: 'preview.title', before: '', after: '', stats: { count: 0 } }), false);
    assert.equal(document.querySelector('.crt-param-modal, .crt-wrap-modal, .crt-preview-modal'), null);
  }

  dom.window.close();
  console.log('ALL EDITOR SAFETY TESTS PASS');
}

void main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

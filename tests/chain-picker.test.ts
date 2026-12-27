import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { Notice } from 'obsidian';
import type { ChainConfig } from '../src/chains/types';
import '../src/actions/builtin';
import { getBuiltin } from '../src/actions/builtin';
import { chainIssue } from '../src/chains/validate';
import { ChainPickerModal } from '../src/modals/chain-picker';
import { installDomFactories } from './obsidian-dom';

function chain(
  id: string,
  name: string,
  steps: ChainConfig['steps'],
  scope: ChainConfig['scope'] = 'selection-or-block',
): ChainConfig {
  return { id, name, scope, steps };
}

const valid = chain('chain-valid', 'Alpha cleanup', [
  { id: 'step-1', builtinId: 'cleanup-trailing-spaces', params: {} },
  { id: 'step-2', builtinId: 'transliterate', params: {} },
]);

const empty = chain('chain-empty', 'Empty chain', []);
const unknown = chain('chain-unknown', 'Unknown step', [
  { id: 'step-3', builtinId: 'missing-step', params: {} },
]);
const invalidParams = chain('chain-invalid', 'Invalid params', [
  { id: 'step-4', builtinId: 'wrap-lines', params: { prefix: '', suffix: '' } },
]);

async function main(): Promise<void> {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    pretendToBeVisual: true,
    url: 'http://localhost/',
  });
  const win = dom.window as unknown as Window & typeof globalThis;
  installDomFactories(win);
  Object.assign(globalThis, {
    window: win,
    document: win.document,
    Node: win.Node,
    Element: win.Element,
    HTMLElement: win.HTMLElement,
    Event: win.Event,
    MouseEvent: win.MouseEvent,
  });
  const proto = win.HTMLElement.prototype as unknown as Record<string, unknown>;
  proto.addClass = function (this: HTMLElement, cls: string): void { this.classList.add(cls); };
  proto.removeClass = function (this: HTMLElement, cls: string): void { this.classList.remove(cls); };
  proto.toggleClass = function (this: HTMLElement, cls: string, value?: boolean): void { this.classList.toggle(cls, value); };
  proto.empty = function (this: HTMLElement): void { this.replaceChildren(); };
  proto.setText = function (this: HTMLElement, text: string): void { this.textContent = text; };
  proto.appendText = function (this: HTMLElement, text: string): void { this.appendChild(this.ownerDocument.createTextNode(text)); };

  assert.equal(chainIssue(valid), null);
  assert.equal(chainIssue(empty), 'empty');
  assert.equal(chainIssue(unknown), 'unknown-step');
  assert.equal(chainIssue(invalidParams), 'invalid-params');

  const action = getBuiltin('run-chain');
  assert.ok(action, 'run-chain builtin is registered');
  assert.equal(action.chainable, undefined);
  Notice.messages.length = 0;
  action.run({
    app: {} as never,
    plugin: { settings: { chains: [] } } as never,
    view: {} as never,
    editor: null,
    button: {} as never,
  });
  assert.ok(Notice.messages.includes('No chains configured yet.'));

  const selected: string[] = [];
  const modal = new ChainPickerModal({} as never, {
    chains: [valid, empty, unknown, invalidParams],
    onSelect: item => selected.push(item.id),
  });
  modal.open();

  const rows = Array.from(document.querySelectorAll<HTMLButtonElement>('.crt-picker-item'));
  assert.equal(rows.length, 4);
  assert.equal(rows[0].disabled, false);
  assert.equal(rows[0].querySelector('.crt-picker-item-name')?.textContent, 'Alpha cleanup');
  assert.ok(rows[0].querySelector('.crt-picker-item-id')?.textContent?.includes('Steps: 2'));
  assert.equal(rows[1].disabled, true);
  assert.equal(rows[2].disabled, true);
  assert.equal(rows[3].disabled, true);
  assert.ok(rows[3].getAttribute('aria-label') === null);

  rows[0].click();
  assert.deepEqual(selected, ['chain-valid']);
  assert.equal(document.querySelector('.crt-picker-item'), null);

  const filtered = new ChainPickerModal({} as never, {
    chains: [valid, empty, unknown, invalidParams],
    onSelect: item => selected.push(item.id),
  });
  filtered.open();
  const search = document.querySelector<HTMLInputElement>('.crt-picker-search');
  assert.ok(search);
  search.value = 'alpha';
  search.dispatchEvent(new Event('input'));
  const filteredRows = Array.from(document.querySelectorAll<HTMLButtonElement>('.crt-picker-item'));
  assert.equal(filteredRows.length, 1);
  assert.equal(filteredRows[0].querySelector('.crt-picker-item-name')?.textContent, 'Alpha cleanup');
  filtered.close();

  console.log('ALL CHAIN PICKER TESTS PASS');
}

void main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

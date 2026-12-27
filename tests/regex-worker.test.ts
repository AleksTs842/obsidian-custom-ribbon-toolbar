import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { Notice } from 'obsidian';
import { scanRegex } from '../src/regex/run';
import {
  MAX_REGEX_MATCHES,
  MAX_REGEX_PATTERN_LENGTH,
  REGEX_TIMEOUT_MS,
} from '../src/regex/protocol';
import { MAX_OUTPUT_LENGTH, MAX_REGEX_INPUT_LENGTH, type TransformScope } from '../src/actions/transform';
import { replaceText, replaceTextAction } from '../src/actions/replace';
import { extractMatchesText } from '../src/actions/extract';
import { runTransform } from '../src/actions/run-transform';
import { runChain, runChainSteps } from '../src/chains/run';
import { ChainEditorModal } from '../src/modals/chain-editor';
import type { ChainConfig } from '../src/chains/types';
import { actionFixture } from './action-context';
import { MockEditor, select } from './editor-stub';
import { installRegexWorkerHost, RegexWorkerHost } from './regex-worker-host';
import { installDomFactories } from './obsidian-dom';
import { t } from '../src/i18n';

function doc(text: string): TransformScope {
  return { kind: 'selection', text, fullText: text, from: 0, to: text.length };
}

const badText = `${'a'.repeat(40)}!`;
const badParams = { target: 'all', mode: 'regex', find: '(a+)+$', replace: 'x' };
const chain: ChainConfig = {
  id: 'regex-chain', name: 'Regex chain', scope: 'selection-or-block',
  steps: [
    { id: 'first', builtinId: 'replace-text', params: { target: 'all', find: 'a', replace: 'aa' } },
    { id: 'second', builtinId: 'replace-text', params: badParams },
  ],
};

async function main(): Promise<void> {
  const dom = new JSDOM('<!doctype html><html><body></body></html>');
  const win = dom.window as unknown as Window & typeof globalThis;
  installDomFactories(win);
  Object.assign(globalThis, { window: win, document: win.document });
  win.HTMLElement.prototype.addClass = function (...classes: string[]): void { this.classList.add(...classes); };
  win.HTMLElement.prototype.setText = function (text: string): void { this.textContent = text; };
  installRegexWorkerHost();

  // Track every Blob URL: success, rejection, cancellation and startup failure must release it.
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  const urls = new Set<string>();
  URL.createObjectURL = blob => { const url = originalCreate(blob); urls.add(url); return url; };
  URL.revokeObjectURL = url => { urls.delete(url); originalRevoke(url); };
  try {
    const scanned = await scanRegex({ pattern: '(?<word>a)(z)?', flags: 'g', texts: ['ba', 'a'] });
    assert.ok(scanned.ok);
    assert.deepEqual(scanned.matches.map(chunk => chunk[0].index), [1, 0]);
    assert.deepEqual(scanned.matches[0][0].captures, ['a', 'a', undefined]);
    assert.equal(scanned.matches[0][0].groups?.word, 'a');
    assert.equal('input' in scanned.matches[0][0], false);
    assert.equal((await replaceText(doc('a'), { target: 'all', mode: 'regex', find: '(?<word>a)', replace: '$<toString>$<missing>$<word>' })).text, 'a');

    assert.equal((await replaceText(doc('a'), { target: 'all', mode: 'regex', find: '(?=)', replace: 'X' })).text, 'XaX');
    assert.equal((await replaceText(doc('a\nb'), { target: 'all', mode: 'regex', find: 'a.b', replace: 'X', dotAll: true })).text, 'X');
    assert.equal((await replaceText(doc('a\na'), { target: 'all', mode: 'regex', find: '^a', replace: 'X', multiline: true })).text, 'X\nX');
    assert.equal((await replaceText(doc('Ab'), { target: 'all', mode: 'regex', find: '(a)(z)?', replace: '$2$1', ignoreCase: true })).text, 'Ab');
    assert.equal((await extractMatchesText(doc('a `a` a'), { preset: 'custom', regex: true, pattern: 'a', dedupe: false })).text, 'a\na');

    const created = RegexWorkerHost.created;
    assert.equal((await scanRegex({ pattern: 'a', flags: 'g', texts: ['a'.repeat(MAX_REGEX_INPUT_LENGTH + 1)] })).ok, false);
    assert.equal((await scanRegex({ pattern: 'a'.repeat(MAX_REGEX_PATTERN_LENGTH + 1), flags: 'g', texts: ['a'] })).ok, false);
    const alreadyAborted = new AbortController();
    alreadyAborted.abort();
    assert.deepEqual(await scanRegex({ pattern: 'a', flags: 'g', texts: ['a'] }, alreadyAborted.signal), { ok: false, error: 'cancelled' });
    assert.equal(RegexWorkerHost.created, created, 'invalid requests do not start a worker');

    const tooMany = await scanRegex({ pattern: '(?=)', flags: 'g', texts: ['a'.repeat(MAX_REGEX_MATCHES)] });
    assert.deepEqual(tooMany, { ok: false, error: 'output-too-large' });
    // Repeated lookaheads duplicate captured text without increasing the input size.
    assert.deepEqual(await scanRegex({ pattern: '(?=(a+))'.repeat(30), flags: 'g', texts: ['a'.repeat(100000)] }), { ok: false, error: 'output-too-large' });
    const expanded = await replaceText(doc('a'.repeat(100000)), { target: 'all', mode: 'regex', find: 'a+', replace: '$&'.repeat(100) });
    assert.equal(expanded.error?.code, 'output-too-large');
    const literalExpanded = await replaceText(doc('a'.repeat(1000)), { target: 'all', find: 'a', replace: 'x'.repeat(1024) });
    assert.equal(literalExpanded.error?.code, 'output-too-large');

    const boundedChain = await runChainSteps(doc('a'.repeat(MAX_OUTPUT_LENGTH / 2 + 1)), {
      ...chain,
      steps: [
        { id: 'expand', builtinId: 'replace-text', params: { target: 'all', find: 'a', replace: 'aa' } },
        { id: 'later', builtinId: 'transliterate', params: {} },
      ],
    });
    assert.equal(boundedChain.ok, false);
    assert.equal(boundedChain.changed, false);
    assert.equal(boundedChain.errorStepId, 'expand');
    assert.equal(boundedChain.text, 'a'.repeat(MAX_OUTPUT_LENGTH / 2 + 1));

    const wrappedInput = 'a\n'.repeat(10000);
    const oversizedStep = await runChainSteps(doc(wrappedInput), {
      ...chain,
      steps: [
        { id: 'expand', builtinId: 'wrap-lines', params: { prefix: 'x'.repeat(64), suffix: '' } },
        { id: 'later', builtinId: 'transliterate', params: {} },
      ],
    });
    assert.equal(oversizedStep.error?.code, 'output-too-large');
    assert.equal(oversizedStep.errorStepId, 'expand');
    assert.equal(oversizedStep.changed, false);
    assert.equal(oversizedStep.text, wrappedInput);

    // A timer in the UI thread runs while both hostile expressions are still working.
    let finished = false;
    const pending = Promise.all([
      replaceText(doc(badText), badParams),
      extractMatchesText(doc(badText), { preset: 'custom', regex: true, pattern: '(a+)+$' }),
    ]).then(results => { finished = true; return results; });
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(finished, false, 'main event loop stays responsive during a regex');
    for (const result of await pending) {
      assert.equal(result.error?.code, 'regex-timeout');
      assert.equal(result.changed, false);
    }
    assert.equal(RegexWorkerHost.active.size, 0);
    assert.equal(urls.size, 0);

    const controller = new AbortController();
    const cancelled = replaceText(doc(badText), badParams, controller.signal);
    await new Promise(resolve => setTimeout(resolve, 30));
    const abortTime = Date.now();
    controller.abort();
    assert.equal((await cancelled).error?.code, 'cancelled');
    assert.ok(Date.now() - abortTime < REGEX_TIMEOUT_MS / 2, 'abort does not wait for the regex timeout');
    assert.equal(RegexWorkerHost.active.size, 0);
    assert.equal(urls.size, 0);

    // Even a successful first step is not written when the next step times out.
    const failedEditor = new MockEditor(badText);
    select(failedEditor, 0, badText.length);
    Notice.messages.length = 0;
    await runChain(actionFixture(failedEditor).ctx, chain);
    assert.equal(failedEditor.replaceCalls, 0);
    assert.equal(failedEditor.text, badText);
    assert.ok(Notice.messages.some(message => message.includes(t('notice.regexTimeout'))));

    const cancelledEditor = new MockEditor(badText);
    select(cancelledEditor, 0, badText.length);
    const cancelledFixture = actionFixture(cancelledEditor);
    const cancelledChain = runChain(cancelledFixture.ctx, chain);
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.ok(RegexWorkerHost.active.size > 0);
    cancelledFixture.plugin.onunload();
    await cancelledChain;
    assert.equal(cancelledEditor.replaceCalls, 0);
    assert.equal(cancelledEditor.text, badText);
    assert.equal(RegexWorkerHost.active.size, 0);

    const successEditor = new MockEditor('alpha');
    select(successEditor, 0, 5);
    await runChain(actionFixture(successEditor).ctx, {
      ...chain,
      steps: [
        { id: 'first', builtinId: 'replace-text', params: { target: 'all', find: 'alpha', replace: 'beta' } },
        { id: 'second', builtinId: 'replace-text', params: { target: 'all', mode: 'regex', find: '(?<word>beta)', replace: '$<word>!' } },
      ],
    });
    assert.equal(successEditor.text, 'beta!');
    assert.equal(successEditor.replaceCalls, 1);

    // Async matching must preserve the editor guards introduced in stage 2.
    for (const invalidate of ['edit', 'unload']) {
      const editor = new MockEditor('alpha');
      select(editor, 0, 5);
      const { ctx, plugin } = actionFixture(editor);
      const task = runTransform(ctx, {
        ...replaceTextAction, params: [],
        defaults: { target: 'all', mode: 'regex', find: 'alpha', replace: 'beta' },
      });
      if (invalidate === 'edit') editor.text = 'new text';
      else plugin.onunload();
      await task;
      assert.equal(editor.replaceCalls, 0);
      assert.equal(editor.text, invalidate === 'edit' ? 'new text' : 'alpha');
    }

    // Closing the chain editor cancels a pending preview instead of reopening a modal later.
    const editor = new MockEditor(badText);
    const { ctx, plugin } = actionFixture(editor);
    ctx.app.workspace = { getActiveViewOfType: () => ctx.view } as never;
    for (const closeBy of ['dialog', 'unload']) {
      const modal = new ChainEditorModal({ app: ctx.app, signal: plugin.unloadSignal, chain, onSave() {} });
      modal.open();
      const preview = Array.from(modal.contentEl.querySelectorAll('button')).find(button => button.textContent === 'Preview');
      assert.ok(preview);
      preview.click();
      await new Promise(resolve => setTimeout(resolve, 30));
      assert.ok(RegexWorkerHost.active.size > 0);
      if (closeBy === 'dialog') modal.close();
      else plugin.onunload();
      await new Promise(resolve => setTimeout(resolve, 0));
      assert.equal(RegexWorkerHost.active.size, 0);
      assert.equal(document.querySelector('.crt-preview-modal'), null);
      assert.equal(editor.replaceCalls, 0);
    }

    const installed = globalThis.Worker;
    Object.assign(globalThis, { Worker: class { constructor() { throw new Error('Worker disabled'); } } });
    const originalError = console.error;
    console.error = () => {};
    try {
      const result = await replaceText(doc(badText), badParams);
      assert.equal(result.error?.code, 'worker-unavailable');
      assert.equal(result.changed, false);
      assert.equal(urls.size, 0, 'startup failure releases the Blob URL');
    } finally {
      console.error = originalError;
      Object.assign(globalThis, { Worker: installed });
    }
    assert.equal(RegexWorkerHost.active.size, 0);
    assert.equal(urls.size, 0);
  } finally {
    for (const worker of RegexWorkerHost.active) worker.terminate();
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
    dom.window.close();
  }
  console.log('ALL REGEX WORKER TESTS PASS');
}

void main().catch(error => { console.error(error); process.exitCode = 1; });

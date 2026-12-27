import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { Notice } from 'obsidian';
import type { BuiltinContext } from '../src/actions/builtin';
import type { ChainConfig, ChainStepConfig } from '../src/chains/types';
import type { TransformScope } from '../src/actions/transform';
import '../src/actions/builtin';
import { runChain, runChainSteps } from '../src/chains/run';
import { parseChainsFile, serializeChains } from '../src/chains/transfer';
import { chainIssue } from '../src/chains/validate';
import { MockEditor, select } from './editor-stub';
import { actionFixture } from './action-context';
import { installDomFactories } from './obsidian-dom';

function step(builtinId: string, params: Record<string, string | number | boolean> = {}): ChainStepConfig {
  return { id: `step-${builtinId}`, builtinId, params };
}

function chain(
  steps: ChainStepConfig[],
  scope: ChainConfig['scope'] = 'selection-or-block',
): ChainConfig {
  return { id: 'chain-1', name: 'Test chain', scope, steps };
}

function scope(
  text: string,
  kind: TransformScope['kind'] = 'document-body',
): TransformScope {
  return { kind, fullText: text, from: 0, to: text.length, text };
}

function context(mock: MockEditor): BuiltinContext {
  return actionFixture(mock).ctx;
}

async function main(): Promise<void> {
  // Later steps must see the new selection length in its original document context.
  {
    const fullText = 'before\n\nhello,world\n\n```\nsecret,date\n```';
    const from = fullText.indexOf('hello');
    const selected: TransformScope = {kind:'selection', fullText, from, to:from+11, text:'hello,world'};
    const result = await runChainSteps(selected, chain([
      step('wrap-lines', {prefix:'Long prefix ', suffix:''}),
      step('typography-space-after-punctuation'),
    ]));
    assert.equal(result.text, 'Long prefix hello, world');
  }
  {
    const fullText = '```\nhello,world\n```';
    const selected: TransformScope = {kind:'selection', fullText, from:4, to:15, text:'hello,world'};
    const result = await runChainSteps(selected, chain([
      step('replace-text', {target:'all', find:'hello', replace:'much longer hello'}),
      step('typography-space-after-punctuation'),
    ]));
    assert.equal(result.text, 'much longer hello,world');
  }
  {
    const result = await runChainSteps(scope('- Same\n  - First\n- Same\n  - Second'), chain([step('dedupe-lines')]));
    assert.equal(result.changed, false);
  }
  {
    const result = await runChainSteps(scope('[label]( https://example.com) https://bare.test'), chain([step('cleanup-bare-urls')]));
    assert.equal(result.text, '[label]( https://example.com) [https://bare.test](https://bare.test)');
  }
  {
    const imported = parseChainsFile(serializeChains([{
      id: 'numeric-replace',
      name: 'Numeric replace',
      scope: 'selection-or-block',
      steps: [{
        id: 'replace-x',
        builtinId: 'replace-text',
        params: { find: 'x', replace: 42 },
      }],
    }], '0.9.2'));
    assert.equal(imported.ok, true);
    if (!imported.ok) throw new Error('numeric replace chain must import as a draft');
    assert.equal(imported.repaired, false);
    const importedChain = imported.chains[0];
    assert.equal(importedChain.steps[0].params.replace, 42);
    assert.equal(chainIssue(importedChain), 'invalid-params');
    const result = await runChainSteps(scope('keep x here'), importedChain);
    assert.equal(result.ok, false);
    assert.equal(result.changed, false);
    assert.equal(result.text, 'keep x here');
    assert.equal(result.error?.code, 'invalid-params');
    assert.equal(result.error?.messageKey, 'notice.invalidParams');
    assert.equal(result.errorStepId, importedChain.steps[0].id);
    assert.equal(result.steps.length, 0);
  }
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

{
  const result = await runChainSteps(
    scope('12.01.2026 Привет'),
    chain([
      step('normalize-dates', { format: 'yyyy-MM-dd' }),
      step('transliterate'),
    ]),
  );
  assert.equal(result.ok, true);
  assert.equal(result.text, '2026-01-12 Privet');
  assert.equal(result.changed, true);
  assert.equal(result.steps.length, 2);
  assert.equal(result.stats.count, 7);
}

{
  const result = await runChainSteps(
    scope('a\nb\n12.01.2026'),
    chain([
      step('dedupe-lines', { ignoreCase: false }),
      step('normalize-dates', { format: 'yyyy-MM-dd' }),
    ]),
  );
  assert.equal(result.ok, true);
  assert.equal(result.text, 'a\nb\n2026-01-12');
  assert.equal(result.steps[0].changed, false);
  assert.equal(result.steps[1].changed, true);
}

{
  const result = await runChainSteps(
    scope('b\na'),
    chain([
      step('sort-lines'),
      step('wrap-lines', { prefix: '- ', suffix: '' }),
    ]),
  );
  assert.equal(result.ok, true);
  assert.equal(result.text, '- a\n- b');
}

{
  const result = await runChainSteps(
    scope('Outside 2026-01-12\n\n| 2026-01-12 |\n| --- |'),
    chain([
      step('normalize-dates', { target: 'tables', format: 'dd.MM.yyyy' }),
    ]),
  );
  assert.equal(result.ok, true);
  assert.equal(result.text, 'Outside 2026-01-12\n\n| 12.01.2026 |\n| --- |');
}

{
  const original = '# H\n12.01.2026';
  const result = await runChainSteps(
    scope(original),
    chain([
      step('normalize-dates', { format: 'yyyy-MM-dd' }),
      step('join-lines', { separator: ', ', trimItems: true, skipEmpty: true }),
    ]),
  );
  assert.equal(result.ok, false);
  assert.equal(result.text, original);
  assert.equal(result.changed, false);
  assert.equal(result.errorStepId, 'step-join-lines');
  assert.equal(result.steps.length, 2);
  assert.equal(result.steps[1].ok, false);
}

{
  const result = await runChainSteps(scope('text'), chain([step('unknown-step')]));
  assert.equal(result.ok, false);
  assert.equal(result.text, 'text');
  assert.equal(result.errorStepId, 'step-unknown-step');
  assert.equal(result.steps.length, 0);
}

{
  const mock = new MockEditor('text');
  Notice.messages.length = 0;
  await runChain(
    context(mock),
    chain([step('unknown-step')], 'selection-or-document-body'),
  );
  assert.ok(Notice.messages.some(message => message.includes('1: unknown-step')));
}

{
  const result = await runChainSteps(
    scope('text'),
    chain([step('wrap-lines', { prefix: '', suffix: '' })]),
  );
  assert.equal(result.ok, false);
  assert.equal(result.errorStepId, 'step-wrap-lines');
  assert.equal(result.error?.messageKey, 'param.error.wrapEmpty');
  assert.equal(result.steps.length, 0);
}

{
  const mock = new MockEditor('12.01.2026');
  const result = await (async () => {
    await runChain(context(mock), chain(
      [step('normalize-dates', { format: 'yyyy-MM-dd' })],
      'selection-or-document-body',
    ));
  })();
  assert.equal(result, undefined);
  assert.equal(mock.text, '2026-01-12');
  assert.equal(mock.replaceCalls, 1);
}

{
  const mock = new MockEditor('12.01.2026');
  const result = await runChainSteps(
    { kind: 'selection', fullText: mock.text, from: 0, to: mock.text.length, text: mock.text },
    chain([step('normalize-dates', { format: 'yyyy-MM-dd' })]),
  );
  assert.equal(result.text, '2026-01-12');
}

{
  const mock = new MockEditor('# H\n12.01.2026');
  Notice.messages.length = 0;
  await runChain(context(mock), chain([
    step('normalize-dates', { format: 'yyyy-MM-dd' }),
    step('join-lines', { separator: ', ', trimItems: true, skipEmpty: true }),
  ], 'selection-or-document-body'));
  assert.equal(mock.text, '# H\n12.01.2026');
  assert.equal(mock.replaceCalls, 0);
  assert.ok(Notice.messages.some(message => message.includes('2:')));
}

{
  const mock = new MockEditor('a\nb');
  select(mock, 0, 3);
  await runChain(context(mock), chain(
    [step('transliterate')],
    'selection-or-block',
  ));
  assert.equal(mock.text, 'a\nb');
  assert.equal(mock.replaceCalls, 0);
}

{
  const mock = new MockEditor('Привет');
  select(mock, 0, 6);
  Notice.messages.length = 0;
  await runChain(context(mock), chain(
    [step('transliterate')],
    'selection-or-block',
  ));
  assert.equal(mock.text, 'Privet');
  assert.equal(mock.getSelection(), 'Privet');
  assert.equal(mock.replaceCalls, 1);
}

{
  const mock = new MockEditor('12.01.2026');
  const pending = runChain(context(mock), {
    ...chain(
      [step('normalize-dates', { format: 'yyyy-MM-dd' })],
      'selection-or-document-body',
    ),
    preview: true,
  });
  await new Promise(resolve => setTimeout(resolve, 0));
  const cancel = document.querySelector('.crt-modal-button:not(.mod-cta)');
  assert.ok(cancel, 'preview cancel button');
  (cancel as HTMLElement).click();
  await pending;
  assert.equal(mock.text, '12.01.2026');
  assert.equal(mock.replaceCalls, 0);
}

{
  const mock = new MockEditor('12.01.2026');
  const pending = runChain(context(mock), {
    ...chain(
      [step('normalize-dates', { format: 'yyyy-MM-dd' })],
      'selection-or-document-body',
    ),
    preview: true,
  });
  await new Promise(resolve => setTimeout(resolve, 0));
  const apply = document.querySelector('.crt-modal-button.mod-cta');
  assert.ok(apply, 'preview apply button');
  (apply as HTMLElement).click();
  await pending;
  assert.equal(mock.text, '2026-01-12');
  assert.equal(mock.replaceCalls, 1);
}

console.log('ALL CHAINS RUN TESTS PASS');
}

void main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

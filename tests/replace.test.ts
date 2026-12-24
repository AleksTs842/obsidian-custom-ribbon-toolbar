import assert from 'node:assert/strict';
import type { TransformScope } from '../src/actions/transform';
import type { ChainConfig } from '../src/chains/types';
import '../src/actions/builtin';
import {
  DEFAULT_REPLACE_PARAMS,
  replacePrefillFind,
  replaceText,
  replaceTextAction,
} from '../src/actions/replace';
import { runChainSteps } from '../src/chains/run';
import { asEditor, MockEditor, select } from './editor-stub';
import { installRegexWorkerHost } from './regex-worker-host';

function doc(text: string): TransformScope {
  return { kind: 'document-body', fullText: text, from: 0, to: text.length, text };
}

function replace(
  text: string,
  params: Record<string, string | number | boolean>,
): ReturnType<typeof replaceText> {
  return replaceText(doc(text), { ...DEFAULT_REPLACE_PARAMS, ...params });
}

async function main(): Promise<void> {
installRegexWorkerHost();
{
  const result = await replace('hello world hello', {
    find: 'hello',
    replace: 'hi',
  });
  assert.equal(result.ok, true);
  assert.equal(result.text, 'hi world hi');
  assert.equal(result.stats.count, 2);
}

{
  const result = await replace('Hello hello', {
    find: 'hello',
    replace: 'hi',
    ignoreCase: true,
  });
  assert.equal(result.text, 'hi hi');
}

{
  const result = await replace('строка Строка СТРОКА', {
    find: 'строка',
    replace: 'столбец',
    ignoreCase: true,
    preserveCase: true,
  });
  assert.equal(result.text, 'столбец Столбец СТОЛБЕЦ');
}

{
  const result = await replace('Новая строка и СТАРАЯ СТРОКА', {
    find: 'строка',
    replace: 'колонка',
    ignoreCase: true,
    preserveCase: true,
  });
  assert.equal(result.text, 'Новая колонка и СТАРАЯ КОЛОНКА');
}

{
  const result = await replace('Строка', {
    find: 'строка',
    replace: 'новый столбец',
    ignoreCase: true,
    preserveCase: true,
  });
  assert.equal(result.text, 'Новый столбец');
}

{
  const result = await replace('СтРока', {
    find: 'строка',
    replace: 'СТОЛБЕЦ',
    ignoreCase: true,
    preserveCase: true,
  });
  assert.equal(result.text, 'СТОЛБЕЦ');
}

{
  const result = await replace('Строка', {
    find: 'Строка',
    replace: 'столбец',
    ignoreCase: false,
    preserveCase: true,
  });
  assert.equal(result.text, 'столбец');
}

{
  const result = await replace('строка Строка СТРОКА', {
    mode: 'regex',
    find: 'строка',
    replace: 'столбец',
    ignoreCase: true,
    preserveCase: true,
  });
  assert.equal(result.text, 'столбец Столбец СТОЛБЕЦ');
}

{
  const result = await replace('| Заголовок |\n| --- |\n| Строка |', {
    target: 'tables',
    find: 'строка',
    replace: 'столбец',
    ignoreCase: true,
    preserveCase: true,
  });
  assert.equal(result.text, '| Заголовок |\n| --- |\n| Столбец |');
}

{
  const result = await replace('`Строка`', {
    target: 'code',
    find: 'строка',
    replace: 'столбец',
    ignoreCase: true,
    preserveCase: true,
  });
  assert.equal(result.text, '`Столбец`');
}

{
  const result = await replace('кот котёнок кот', {
    find: 'кот',
    replace: 'пёс',
    wholeWord: true,
  });
  assert.equal(result.text, 'пёс котёнок пёс');
}

{
  const result = await replace('cat scatter cat', {
    find: 'cat',
    replace: 'dog',
    wholeWord: true,
  });
  assert.equal(result.text, 'dog scatter dog');
}

{
  const result = await replace('a', { find: 'a', replace: '$1' });
  assert.equal(result.text, '$1');
}

{
  const result = await replace('john@example', {
    mode: 'regex',
    find: '(\\w+)@(\\w+)',
    replace: '$2@$1',
  });
  assert.equal(result.text, 'example@john');
}

{
  const result = await replace('john@example.com', {
    mode: 'regex',
    find: '(?<user>[\\w.]+)@(?<host>[\\w.]+)',
    replace: '$<host>/$<user>',
  });
  assert.equal(result.text, 'example.com/john');
}

{
  const result = await replace('a', { mode: 'regex', find: 'a', replace: '[$&]' });
  assert.equal(result.text, '[a]');
}

{
  const result = await replace('a', { mode: 'regex', find: 'a', replace: '$$' });
  assert.equal(result.text, '$');
}

{
  const result = await replace('hello', { find: 'hello', replace: '' });
  assert.equal(result.text, '');
  assert.equal(result.stats.count, 1);
}

{
  const result = await replace('foo', {
    mode: 'regex',
    find: '(?=o)',
    replace: 'x',
  });
  assert.equal(result.text, 'fxoxo');
  assert.equal(result.stats.count, 2);
}

{
  const text = '---\ntitle: hello\n---\nhello `hello` hello\n```\nhello\n```';
  const result = await replace(text, { find: 'hello', replace: 'hi' });
  assert.equal(
    result.text,
    '---\ntitle: hello\n---\nhi `hello` hi\n```\nhello\n```',
  );
  assert.equal(result.stats.count, 2);
}

{
  const text = 'hello [hello](https://hello.example) hello';
  const result = await replace(text, { find: 'hello', replace: 'hi' });
  assert.equal(result.text, 'hi [hi](https://hello.example) hi');
  assert.equal(result.stats.count, 3);
}

{
  const text = 'hello [hello](https://hello.example) hello';
  const result = await replace(text, {
    target: 'text',
    find: 'hello',
    replace: 'hi',
  });
  assert.equal(result.text, 'hi [hello](https://hello.example) hi');
  assert.equal(result.stats.count, 2);
}

{
  const text = 'hello [hello](https://hello.example) hello';
  const result = await replace(text, {
    target: 'all',
    find: 'hello',
    replace: 'hi',
  });
  assert.equal(result.text, 'hi [hi](https://hi.example) hi');
  assert.equal(result.stats.count, 4);
}

{
  const text = [
    'hello [hello](https://example.com) hello',
    '',
    '| hello | x |',
    '| --- | --- |',
    '| hello | y |',
    '',
    '> [!note] hello',
    '> hello',
  ].join('\n');
  const result = await replace(text, { find: 'hello', replace: 'hi' });
  assert.equal(result.text, [
    'hi [hi](https://example.com) hi',
    '',
    '| hi | x |',
    '| --- | --- |',
    '| hi | y |',
    '',
    '> [!note] hi',
    '> hi',
  ].join('\n'));
  assert.equal(result.stats.count, 7);
}

{
  const text = [
    'hello [hello](https://example.com) hello',
    '',
    '| hello | x |',
    '| --- | --- |',
    '',
    '> [!note] hello',
    '> hello',
  ].join('\n');
  const result = await replace(text, {
    target: 'text',
    find: 'hello',
    replace: 'hi',
  });
  assert.equal(result.text, [
    'hi [hello](https://example.com) hi',
    '',
    '| hello | x |',
    '| --- | --- |',
    '',
    '> [!note] hello',
    '> hello',
  ].join('\n'));
}

{
  const text = '---\ntitle: hello\n---\nhello [hello](https://hello.example) hello\n```\nhello\n```';
  const result = await replace(text, {
    target: 'all',
    find: 'hello',
    replace: 'hi',
  });
  assert.equal(
    result.text,
    '---\ntitle: hi\n---\nhi [hi](https://hi.example) hi\n```\nhi\n```',
  );
  assert.equal(result.stats.count, 6);
}

{
  const text = [
    'Outside hello',
    '',
    '| hello | outside |',
    '| --- | --- |',
    '',
    '> [!note] hello',
    '> hello',
    '> | hello |',
    '> | --- |',
    '> | hello |',
    '> ```',
    '> hello',
    '> ```',
  ].join('\n');
  const result = await replace(text, {
    target: 'callouts',
    find: 'hello',
    replace: 'hi',
  });
  assert.equal(result.text, [
    'Outside hello',
    '',
    '| hello | outside |',
    '| --- | --- |',
    '',
    '> [!note] hi',
    '> hi',
    '> | hi |',
    '> | --- |',
    '> | hi |',
    '> ```',
    '> hello',
    '> ```',
  ].join('\n'));
  assert.equal(result.stats.count, 4);
}

{
  const text = [
    '---',
    'title: hello',
    '---',
    'hello `hello` hello',
    '```',
    'hello',
    '```',
    '> [!note]',
    '> ```',
    '> hello',
    '> ```',
  ].join('\n');
  const result = await replace(text, {
    target: 'code',
    find: 'hello',
    replace: 'hi',
  });
  assert.equal(result.text, [
    '---',
    'title: hello',
    '---',
    'hello `hi` hello',
    '```',
    'hi',
    '```',
    '> [!note]',
    '> ```',
    '> hi',
    '> ```',
  ].join('\n'));
  assert.equal(result.stats.count, 3);
}

{
  const text = [
    'Outside hello',
    '',
    '| hello |',
    '| --- |',
    '| hello |',
    '',
    '> [!note] hello',
    '> hello',
  ].join('\n');
  const result = await replace(text, {
    target: 'tables',
    find: 'hello',
    replace: 'hi',
  });
  assert.equal(result.text, [
    'Outside hello',
    '',
    '| hi |',
    '| --- |',
    '| hi |',
    '',
    '> [!note] hello',
    '> hello',
  ].join('\n'));
  assert.equal(result.stats.count, 2);
}

{
  const text = '| a | b |\n| --- | --- |\n| a | c |';
  const result = await replace(text, {
    target: 'tables',
    find: 'a',
    replace: 'x|y',
  });
  assert.equal(result.text, '| x\\|y | b |\n| --- | --- |\n| x\\|y | c |');
}

{
  const text = '| [[Note|Alias]] | b |\n| --- | --- |';
  const result = await replace(text, {
    target: 'tables',
    find: 'Alias',
    replace: 'Alias2',
  });
  assert.equal(result.text, '| [[Note|Alias2]] | b |\n| --- | --- |');
}

{
  const text = '> [!note]\n> | hello |\n> | --- |\n> | hello |';
  const result = await replace(text, {
    target: 'tables',
    find: 'hello',
    replace: 'hi',
  });
  assert.equal(result.text, '> [!note]\n> | hi |\n> | --- |\n> | hi |');
}

{
  const text = '| a |\n| --- |\n| a |';
  const result = await replace(text, {
    target: 'tables',
    mode: 'regex',
    find: '---',
    replace: 'x',
  });
  assert.equal(result.text, text);
  assert.equal(result.changed, false);
}

{
  const text = '| a |\n| --- |\n| a |';
  const result = await replace(text, {
    target: 'tables',
    find: 'a',
    replace: 'x\ny',
  });
  assert.equal(result.ok, false);
  assert.equal(result.error?.messageKey, 'param.error.targetNewline');
}

{
  const result = await replace('hello', {
    target: 'tables',
    find: 'hello',
    replace: 'hi',
  });
  assert.equal(result.ok, true);
  assert.equal(result.changed, false);
  assert.equal(result.emptyReason, 'no-matches');
}

{
  const text = '```\n| hello |\n| --- |\n| hello |\n```';
  const result = await replace(text, {
    target: 'tables',
    find: 'hello',
    replace: 'hi',
  });
  assert.equal(result.text, text);
  assert.equal(result.changed, false);
}

{
  const text = '```\n> [!note] hello\n> hello\n```';
  const result = await replace(text, {
    target: 'callouts',
    find: 'hello',
    replace: 'hi',
  });
  assert.equal(result.text, text);
  assert.equal(result.changed, false);
}

{
  const result = await replace('hello', {
    target: 'callouts',
    find: 'hello',
    replace: 'x\ny',
  });
  assert.equal(result.ok, false);
  assert.equal(result.error?.messageKey, 'param.error.targetNewline');
}

{
  const result = await replace('hello', {
    target: 'code',
    find: 'hello',
    replace: 'x\ny',
  });
  assert.equal(result.ok, false);
  assert.equal(result.error?.messageKey, 'param.error.targetNewline');
}

{
  const text = 'a | b\n--- | ---\n| c |';
  const result = await replace(text, { find: '|', replace: 'X' });
  assert.equal(result.text, text);
  assert.equal(result.changed, false);
}

{
  const result = await replace('a\n---\nb', { find: '---', replace: 'X' });
  assert.equal(result.text, 'a\n---\nb');
  assert.equal(result.changed, false);
}

{
  const result = await replace('hello', {
    mode: 'regex',
    find: '(',
    replace: 'x',
  });
  assert.equal(result.ok, false);
  assert.equal(result.error?.code, 'invalid-regex');
}

{
  const result = await replace('hello', { find: 'missing', replace: 'x' });
  assert.equal(result.ok, true);
  assert.equal(result.changed, false);
  assert.equal(result.emptyReason, 'no-matches');
}

{
  const mock = new MockEditor('  alpha  ');
  select(mock, 0, mock.text.length);
  const text = mock.getSelection();
  assert.equal(
    replacePrefillFind(asEditor(mock), {
      kind: 'selection',
      fullText: mock.text,
      from: 0,
      to: mock.text.length,
      text,
    }),
    'alpha',
  );
}

{
  const mock = new MockEditor('alpha beta');
  mock.setCursor({ line: 0, ch: 2 });
  assert.equal(replacePrefillFind(asEditor(mock), doc(mock.text)), 'alpha');
}

{
  const mock = new MockEditor('alpha\nbeta');
  select(mock, 0, mock.text.length);
  assert.equal(
    replacePrefillFind(asEditor(mock), {
      kind: 'selection',
      fullText: mock.text,
      from: 0,
      to: mock.text.length,
      text: mock.getSelection(),
    }),
    '',
  );
}

{
  const mock = new MockEditor('x'.repeat(1025));
  select(mock, 0, mock.text.length);
  assert.equal(
    replacePrefillFind(asEditor(mock), {
      kind: 'selection',
      fullText: mock.text,
      from: 0,
      to: mock.text.length,
      text: mock.getSelection(),
    }),
    '',
  );
}

{
  const mock = new MockEditor('   ');
  select(mock, 0, mock.text.length);
  assert.equal(
    replacePrefillFind(asEditor(mock), {
      kind: 'selection',
      fullText: mock.text,
      from: 0,
      to: mock.text.length,
      text: mock.getSelection(),
    }),
    '',
  );
}

{
  const mock = new MockEditor('   ');
  mock.setCursor({ line: 0, ch: 1 });
  assert.equal(replacePrefillFind(asEditor(mock), doc(mock.text)), '');
}

{
  const errors = replaceTextAction.validate?.({
    ...DEFAULT_REPLACE_PARAMS,
    mode: 'regex',
    find: '(',
  });
  assert.deepEqual(errors, [{ name: 'find', messageKey: 'notice.invalidRegex' }]);
}

{
  const errors = replaceTextAction.validate?.({
    ...DEFAULT_REPLACE_PARAMS,
    target: 'tables',
    find: 'a',
    replace: 'x\ny',
  });
  assert.deepEqual(errors, [{ name: 'replace', messageKey: 'param.error.targetNewline' }]);
}

{
  const chain: ChainConfig = {
    id: 'chain-replace',
    name: 'Replace',
    scope: 'selection-or-block',
    steps: [
      {
        id: 'step-1',
        builtinId: 'replace-text',
        params: { target: 'tables', find: 'hello', replace: 'hi' },
      },
      { id: 'step-2', builtinId: 'cleanup-blank-lines', params: {} },
    ],
  };
  const result = await runChainSteps(doc('hello\n\n| hello |\n| --- |\n\n\nhello'), chain);
  assert.equal(result.ok, true);
  assert.equal(result.text, 'hello\n\n| hi |\n| --- |\n\nhello');
  assert.equal(result.steps.length, 2);
}

for (const text of ['**bold**', '***bold***', '_italic_', '__bold__', '~~strike~~', '==highlight==', '**bold *italic* bold**']) {
  for (const marker of ['*', '_', '~', '=']) {
    assert.equal((await replace(text, {find:marker, replace:''})).text, text, text);
  }
}
assert.equal((await replace('**bold**', {find:'bold', replace:'strong'})).text, '**strong**');
assert.equal((await replace('**bold**', {target:'all', find:'*', replace:''})).text, 'bold');
assert.equal((await replace('a*b and snake_case', {find:'*', replace:' times '})).text, 'a times b and snake_case');
for (const target of ['markdown', 'tables', 'callouts']) {
  const text = '> [!note]\n> | a \\| b |\n> | --- |';
  assert.equal((await replace(text, {target, find:'\\|', replace:'X'})).text, text);
  assert.equal((await replace(text, {target, mode:'regex', find:'\\|', replace:'X'})).text, text);
}
for (const fullText of ['```\nhello\n```', '    hello', '---\ntitle: hello\n---', '`hello`', '[label]( hello)']) {
  const from = fullText.indexOf('hello');
  const selected: TransformScope = {kind:'selection', fullText, from, to:from+5, text:'hello'};
  assert.equal((await replaceText(selected, {find:'hello', replace:'hi'})).text, 'hello', fullText);
  assert.equal((await replaceText(selected, {target:'all', find:'hello', replace:'hi'})).text, 'hi');
}
for (const [fullText, target] of [
  ['| Head |\n| --- |\n| hello |', 'tables'],
  ['> [!note]\n> hello', 'callouts'],
  ['```\nhello\n```', 'code'],
]) {
  const from = fullText.indexOf('hello');
  assert.equal((await replaceText({kind:'selection', fullText, from, to:from+5, text:'hello'}, {target, find:'hello', replace:'hi'})).text, 'hi');
}
assert.equal((await replace('    hello\n\nhello', {find:'hello', replace:'hi'})).text, '    hello\n\nhi');
assert.equal((await replace('**hello**', {mode:'regex', find:'(?=\\*)', replace:'X'})).text, '**hello**');
assert.equal((await replace('hello', {target:'all', mode:'regex', find:'$', replace:'!'})).text, 'hello!');

console.log('ALL REPLACE TESTS PASS');
}

void main().catch(error => { console.error(error); process.exitCode = 1; });

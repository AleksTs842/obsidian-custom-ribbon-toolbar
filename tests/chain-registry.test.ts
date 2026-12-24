import assert from 'node:assert/strict';
import type { TransformScope } from '../src/actions/transform';
import '../src/actions/builtin';
import {
  getChainableTransform,
  getChainableTransforms,
} from '../src/chains/registry';

function doc(text: string): TransformScope {
  return { kind: 'document-body', fullText: text, from: 0, to: text.length, text };
}

function run(builtinId: string, text: string, params: Record<string, string | number | boolean> = {}) {
  const transform = getChainableTransform(builtinId);
  assert.ok(transform, `missing chainable transform: ${builtinId}`);
  return transform.transform(doc(text), { ...transform.defaults, ...params });
}

async function main(): Promise<void> {
const ids = getChainableTransforms().map(transform => transform.builtinId).sort();
assert.deepEqual(ids, [
  'bulleted-list',
  'cleanup-bare-urls',
  'cleanup-blank-lines',
  'cleanup-bullets',
  'cleanup-emphasis',
  'cleanup-invisible',
  'cleanup-trailing-spaces',
  'dedupe-lines',
  'join-lines',
  'markdown-links-to-wiki',
  'normalize-dates',
  'numbered-list',
  'replace-text',
  'reverse-lines',
  'sort-lines',
  'sort-lines-desc',
  'split-lines-by-separator',
  'transliterate',
  'typography-collapse-spaces',
  'typography-hyphen-to-em-dash',
  'typography-normalize-em-dash',
  'typography-quotes',
  'typography-space-after-punctuation',
  'typography-space-before-punctuation',
  'typography-tabs-to-spaces',
  'wiki-links-to-markdown',
  'wrap-lines',
].sort());

assert.equal(getChainableTransform('extract-matches'), undefined);
assert.equal(getChainableTransform('table-sort-asc'), undefined);
assert.equal(getChainableTransform('toggle-bold'), undefined);
assert.equal(getChainableTransform('run-chain'), undefined);

for (const transform of getChainableTransforms()) {
  assert.ok(Array.isArray(transform.params), `${transform.builtinId}: params`);
  assert.equal(typeof transform.defaults, 'object', `${transform.builtinId}: defaults`);
  assert.equal(typeof transform.transform, 'function', `${transform.builtinId}: transform`);
}

{
  const wrap = getChainableTransform('wrap-lines');
  assert.ok(wrap);
  assert.deepEqual(wrap.validate?.({ prefix: '', suffix: '' }), [
    { name: 'prefix', messageKey: 'param.error.wrapEmpty' },
  ]);
  assert.deepEqual(wrap.validate?.({ prefix: '<div>', suffix: '</div>' }), []);
}

{
  const quotes = getChainableTransform('typography-quotes');
  assert.ok(quotes);
  assert.deepEqual(quotes.defaults, { from: 'straight', to: 'guillemets' });
  assert.deepEqual(quotes.params.map(param => param.name), ['from', 'to']);
  const result = await run('typography-quotes', '„Hallo“', { from: 'de-DE', to: 'guillemets' });
  assert.equal(result.text, '«Hallo»');
  const straight = await run('typography-quotes', '"Hallo"', {});
  assert.equal(straight.text, '«Hallo»');
}

{
  const result = await run('cleanup-trailing-spaces', 'a  \n```\ncode  \n```');
  assert.equal(result.text, 'a\n```\ncode  \n```');
  assert.equal(result.stats.count, 1);
}

{
  const result = await run('cleanup-blank-lines', 'a\n\n\nb');
  assert.equal(result.text, 'a\n\nb');
}

{
  const result = await run('cleanup-invisible', 'a\u200bb\u00a0c');
  assert.equal(result.text, 'ab c');
}

{
  const result = await run('cleanup-invisible', '```\na\u200bb\n```');
  assert.equal(result.text, '```\na\u200bb\n```');
}

{
  const result = await run('cleanup-bullets', '+ a\n* b\n```\n+ code\n```');
  assert.equal(result.text, '- a\n- b\n```\n+ code\n```');
}

{
  const result = await run('cleanup-emphasis', '__bold__ and _italic_ and `__code__`');
  assert.equal(result.text, '**bold** and *italic* and `__code__`');
}

{
  const result = await run('cleanup-bare-urls', 'see https://example.com.');
  assert.equal(result.text, 'see [https://example.com](https://example.com).');
}

{
  const result = await run('sort-lines', 'b\na\nc');
  assert.equal(result.text, 'a\nb\nc');
  assert.equal(result.changed, true);
  assert.equal(result.stats.count, 2);
}

{
  const result = await run('sort-lines', 'b\na\n\n```\nb\na\n```');
  assert.equal(result.text, 'a\nb\n\n```\nb\na\n```');
}

{
  const result = await run('sort-lines', '---\nz: 1\na: 2\n---\nb\na');
  assert.equal(result.text, '---\nz: 1\na: 2\n---\na\nb');
}

{
  const result = await run('sort-lines', '* b\n  child\n* a');
  assert.equal(result.text, '* a\n* b\n  child');
}

{
  const result = await run('sort-lines', 'a\nb');
  assert.equal(result.changed, false);
}

{
  const result = await run('sort-lines-desc', 'a\nc\nb');
  assert.equal(result.text, 'c\nb\na');
  assert.equal(result.changed, true);
  assert.equal(result.stats.count, 3);
}

{
  const result = await run('sort-lines-desc', '* a\n* b\n  child');
  assert.equal(result.text, '* b\n  child\n* a');
}

{
  const result = await run('reverse-lines', 'a\nb\nc');
  assert.equal(result.text, 'c\nb\na');
}

{
  const result = await run('reverse-lines', '* a\n  child\n* b');
  assert.equal(result.text, '* b\n* a\n  child');
}

{
  const result = await run('reverse-lines', 'a\nb\n```\nc\nd\n```');
  assert.equal(result.text, 'b\na\n```\nc\nd\n```');
}

{
  const result = await run('bulleted-list', 'a\nb');
  assert.equal(result.text, '- a\n- b');
}

{
  const result = await run('bulleted-list', '- a\n- b');
  assert.equal(result.text, 'a\nb');
}

{
  const result = await run('bulleted-list', '- a\n  - nested\n  continuation\n\nb');
  assert.equal(result.text, '- a\n  - nested\n  continuation\n\n- b');
}

{
  const result = await run('bulleted-list', '- [ ] task');
  assert.equal(result.text, 'task');
}

{
  const result = await run('numbered-list', 'a\nb');
  assert.equal(result.text, '1. a\n2. b');
}

{
  const result = await run('numbered-list', '- a\n  - nested\nb');
  assert.equal(result.text, '1. a\n  1. nested\n2. b');
}

{
  const result = await run('numbered-list', '1. a\n2. b');
  assert.equal(result.text, 'a\nb');
}

{
  const result = await run('numbered-list', 'a\n```\n1. code\n```');
  assert.equal(result.text, '1. a\n```\n1. code\n```');
}

{
  const result = await run('bulleted-list', '---\na: 1\n---\nb');
  assert.equal(result.text, '---\na: 1\n---\n- b');
}

console.log('ALL CHAIN REGISTRY TESTS PASS');
}

void main().catch(error => { console.error(error); process.exitCode = 1; });

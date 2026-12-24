import assert from 'node:assert/strict';
import type { TransformScope } from '../src/actions/transform';
import { promoteWrapRecent, wrapLinesText } from '../src/actions/wrap';

function doc(text: string): TransformScope {
  return { kind: 'document-body', fullText: text, from: 0, to: text.length, text };
}

function run(text: string, prefix: string, suffix: string) {
  return wrapLinesText(doc(text), { prefix, suffix });
}

{
  const result = run('a\nb', '<div>', '</div>');
  assert.equal(result.text, '<div>a</div>\n<div>b</div>');
  assert.equal(result.stats.count, 2);
}

{
  const result = run('a\n\n```\ncode\n```\n| x |', '> ', '');
  assert.equal(result.text, '> a\n\n```\ncode\n```\n| x |');
}

{
  const result = run('- item', '<span>', '</span>');
  assert.equal(result.text, '<span>- item</span>');
}

{
  const result = run('a', '', ';');
  assert.equal(result.text, 'a;');
}

{
  const result = run('a', '> ', '');
  assert.equal(result.text, '> a');
}

{
  const result = run('a', '', '');
  assert.equal(result.ok, false);
  assert.equal(result.error?.messageKey, 'notice.invalidParams');
}

{
  const result = run('', '> ', '');
  assert.equal(result.changed, false);
  assert.equal(result.emptyReason, 'no-changes');
}

assert.deepEqual(
  promoteWrapRecent([], '<div>', '</div>'),
  [{ prefix: '<div>', suffix: '</div>' }],
);
assert.deepEqual(
  promoteWrapRecent(
    [{ prefix: '<b>', suffix: '</b>' }, { prefix: '<div>', suffix: '</div>' }],
    '<div>',
    '</div>',
  ),
  [{ prefix: '<div>', suffix: '</div>' }, { prefix: '<b>', suffix: '</b>' }],
);
assert.deepEqual(
  promoteWrapRecent(
    Array.from({ length: 10 }, (_, index) => ({ prefix: `<${index}>`, suffix: `</${index}>` })),
    '<new>',
    '</new>',
  ).length,
  10,
);
assert.equal(
  promoteWrapRecent([], ' ', ' ')[0].prefix,
  ' ',
);

console.log('ALL WRAP TESTS PASS');

import assert from 'node:assert/strict';
import type { TransformScope } from '../src/actions/transform';
import {
  collectProtectedRanges,
  isOffsetProtected,
  mapUnprotected,
  protectedLineFlags,
  type ProtectedRange,
} from '../src/utils/markdown-ranges';

function scope(text: string, from = 0, to = text.length): TransformScope {
  return {
    kind: from === 0 && to === text.length ? 'document-body' : 'selection',
    fullText: text,
    from,
    to,
    text: text.slice(from, to),
  };
}

function kinds(text: string): string[] {
  return collectProtectedRanges(scope(text)).map(range => range.kind);
}

function referenceProtectedLineFlags(text: string, ranges: readonly ProtectedRange[]): boolean[] {
  let start = 0;
  return text.split('\n').map(line => {
    const end = start + line.length;
    const endWithNewline = end < text.length ? end + 1 : end;
    const protectedLine = ranges.some(range => start < range.to && endWithNewline > range.from);
    start = end + 1;
    return protectedLine;
  });
}

assert.ok(kinds('---\ntitle: x\n---\nbody').includes('frontmatter'));
assert.ok(kinds('---\ntitle: x\n...\nbody').includes('frontmatter'));
assert.ok(kinds('---\ntitle: x\nbody').includes('frontmatter'));

{
  const text = 'a\n```\ncode\n```\nb';
  const ranges = collectProtectedRanges(scope(text));
  assert.ok(ranges.some(range => range.kind === 'fenced-code'));
  const mapped = mapUnprotected(text, ranges, chunk => chunk.toUpperCase());
  assert.equal(mapped, 'A\n```\ncode\n```\nB');
}

{
  const text = 'a\n~~~\ncode\n~~~\nb';
  const ranges = collectProtectedRanges(scope(text));
  assert.ok(ranges.some(range => range.kind === 'fenced-code'));
}

{
  const text = 'before\n> ```\n> 2026-01-12\n> ```\nafter';
  const ranges = collectProtectedRanges(scope(text));
  assert.ok(ranges.some(range => range.kind === 'fenced-code'));
  assert.equal(
    mapUnprotected(text, ranges, chunk => chunk.toUpperCase()),
    'BEFORE\n> ```\n> 2026-01-12\n> ```\nAFTER',
  );
}

{
  const text = 'a\n```\ncode\nb';
  const ranges = collectProtectedRanges(scope(text));
  assert.ok(ranges.some(range => range.kind === 'fenced-code' && range.to === text.length));
}

{
  const text = 'a `code` b';
  const ranges = collectProtectedRanges(scope(text));
  assert.ok(ranges.some(range => range.kind === 'inline-code'));
  assert.equal(mapUnprotected(text, ranges, chunk => chunk.replace(/a|b/gu, 'x')), 'x `code` x');
}

{
  const text = 'a $x$ b $$y$$ c';
  const ranges = collectProtectedRanges(scope(text));
  assert.equal(ranges.filter(range => range.kind === 'math').length, 2);
}

{
  const text = 'a %%note%% b';
  const ranges = collectProtectedRanges(scope(text));
  assert.ok(ranges.some(range => range.kind === 'comment'));
}

{
  const text = '[[link]] and [text](url)';
  const ranges = collectProtectedRanges(scope(text));
  assert.equal(ranges.filter(range => range.kind === 'link').length, 2);
}

{
  const text = 'see https://example.com/path and more';
  const ranges = collectProtectedRanges(scope(text));
  assert.ok(ranges.some(range => range.kind === 'url'));
}

{
  const text = '| a | b |\n| --- | --- |\nbody';
  const ranges = collectProtectedRanges(scope(text));
  assert.ok(ranges.some(range => range.kind === 'table-row'));
  const flags = protectedLineFlags(text, ranges);
  assert.deepEqual(flags, [true, true, false]);
}

{
  const text = '| [[link]] | 2026-01-12 |';
  const ranges = collectProtectedRanges(scope(text));
  assert.equal(ranges.filter(range => range.kind === 'table-row').length, 1);
  assert.equal(mapUnprotected(text, ranges, chunk => chunk.toUpperCase()), text);
}

{
  const text = '`code` [[link]]';
  const ranges = collectProtectedRanges(scope(text), { links: false });
  assert.equal(ranges.some(range => range.kind === 'link'), false);
  assert.equal(ranges.some(range => range.kind === 'inline-code'), true);
}

{
  const text = '---\ntitle: x\n---\nbody';
  const ranges = collectProtectedRanges(scope(text), { frontmatter: false });
  assert.equal(ranges.some(range => range.kind === 'frontmatter'), false);
}

{
  const text = 'a `x` b';
  const ranges = collectProtectedRanges(scope(text));
  assert.equal(isOffsetProtected(ranges, 2), true);
  assert.equal(isOffsetProtected(ranges, 1), false);
}

{
  const text = 'a `x` b';
  const ranges = collectProtectedRanges(scope(text));
  const mapped = mapUnprotected(text, ranges, chunk => `[${chunk}]`);
  assert.equal(mapped, '[a ]`x`[ b]');
}

// Nested and equal ranges keep the merged outer/first range and exact boundaries.
{
  const markdownLink = '[label `code`](https://example.com)';
  assert.deepEqual(collectProtectedRanges(scope(markdownLink)), [
    { kind: 'link', from: 0, to: markdownLink.length },
  ]);
  const wikiLink = '[[wiki `code`]]';
  assert.deepEqual(collectProtectedRanges(scope(wikiLink)), [
    { kind: 'link', from: 0, to: wikiLink.length },
  ]);
  const comment = '%%note `code`%%';
  assert.deepEqual(collectProtectedRanges(scope(comment)), [
    { kind: 'comment', from: 0, to: comment.length },
  ]);
  const equalBounds = '    | a |\nbody';
  assert.deepEqual(collectProtectedRanges(scope(equalBounds)), [
    { kind: 'indented-code', from: 0, to: '    | a |\n'.length },
  ]);
  const frontmatter = '---\ntitle: `code` [[link]]\n```\n| a | b |\n```\n---\nbody';
  assert.deepEqual(collectProtectedRanges(scope(frontmatter)), [
    { kind: 'frontmatter', from: 0, to: frontmatter.indexOf('body') },
  ]);
}

// A selection must retain the syntax context that lies outside its boundaries.
for (const text of [
  '```\nsecret\n```\noutside',
  '~~~\nsecret\n~~~\noutside',
  '> [!note]\n> ```\n> secret\n> ```\noutside',
  'before `secret` after',
  '---\nname: secret\n---\nbody',
  'before %%secret%% after',
  'before [label]( secret) after',
  'before [label `code`]( secret) after',
  '    secret\n\noutside',
  '>     secret\n\noutside',
]) {
  const from = text.indexOf('secret');
  const selected = scope(text, from, from + 6);
  assert.equal(mapUnprotected(selected.text, collectProtectedRanges(selected), chunk => chunk.toUpperCase()), 'secret', text);
}

{
  const text = '    code\n\n    more\n\nbody\n    paragraph continuation\n\n- list\n    continuation\n    - child';
  const ranges = collectProtectedRanges(scope(text), { tableRows: false, links: false });
  assert.equal(mapUnprotected(text, ranges, chunk => chunk.toUpperCase()),
    '    code\n\n    more\n\nBODY\n    PARAGRAPH CONTINUATION\n\n- LIST\n    CONTINUATION\n    - CHILD');
}
{
  const original = 'before\n```\nsecret\n```\nafter';
  const from = original.indexOf('secret');
  const selected = { ...scope(original, from, from + 6), text: 'much longer secret' };
  assert.equal(mapUnprotected(selected.text, collectProtectedRanges(selected), chunk => chunk.toUpperCase()), selected.text);
}

// Moving line scan matches the simple reference implementation on deterministic ranges.
{
  const protect = (from: number, to: number): ProtectedRange => ({ kind: 'inline-code', from, to });
  const cases: Array<{
    name: string;
    text: string;
    ranges: ProtectedRange[];
    expected: boolean[];
  }> = [
    {
      name: 'adjacent ranges',
      text: 'aa\nbb\ncc',
      ranges: [protect(0, 3), protect(3, 6)],
      expected: [true, true, false],
    },
    {
      name: 'empty document',
      text: '',
      ranges: [],
      expected: [false],
    },
    {
      name: 'zero-length range on empty document',
      text: '',
      ranges: [protect(0, 0)],
      expected: [false],
    },
    {
      name: 'newline after range',
      text: 'a\nb',
      ranges: [protect(0, 1)],
      expected: [true, false],
    },
    {
      name: 'range ending at line boundary',
      text: 'a\nb',
      ranges: [protect(0, 2)],
      expected: [true, false],
    },
    {
      name: 'multi-line span',
      text: 'aa\nbb\ncc\ndd',
      ranges: [protect(1, 8)],
      expected: [true, true, true, false],
    },
    {
      name: 'unordered ranges',
      text: 'aa\nbb\ncc\ndd',
      ranges: [protect(6, 9), protect(0, 3), protect(3, 6)],
      expected: [true, true, true, false],
    },
    {
      name: 'nested ranges',
      text: 'aa\nbb\ncc',
      ranges: [protect(0, 6), protect(1, 2), protect(4, 5)],
      expected: [true, true, false],
    },
    {
      name: 'trailing empty line after newline range',
      text: 'a\n',
      ranges: [protect(0, 2)],
      expected: [true, false],
    },
  ];
  for (const item of cases) {
    assert.deepEqual(protectedLineFlags(item.text, item.ranges), item.expected, item.name);
    assert.deepEqual(
      protectedLineFlags(item.text, item.ranges),
      referenceProtectedLineFlags(item.text, item.ranges),
      `${item.name} matches reference`,
    );
  }
}

console.log('ALL MARKDOWN RANGES TESTS PASS');

import assert from 'node:assert/strict';
import type { Editor } from 'obsidian';
import {
  duplicateLineOrSelection,
  mergeBlockLines,
  mergeSelectedLines,
  moveListItem,
  moveSection,
  moveSelectedLines,
  renumberListLines,
  renumberLists,
  reverseBlockLines,
  reverseSelectedLines,
  sortBlockLines,
  sortSelectedLines,
  sortSelectedLinesDesc,
  splitBlockLines,
  splitSelectedLines,
} from '../src/actions/lines';
import { MockEditor, asEditor, select } from './editor-stub';

function selectAll(mock: MockEditor): void {
  select(mock, 0, mock.text.length);
}

// Pure line transforms
assert.deepEqual(sortBlockLines(['b', 'a', 'c']), ['a', 'b', 'c']);
assert.deepEqual(
  sortBlockLines(['- b', '  - b1', '- a', '  - a1']),
  ['- a', '  - a1', '- b', '  - b1'],
);
assert.deepEqual(
  sortBlockLines(['2. Beta', '   9. b1', '1. Alpha', '   9. a1']),
  ['1. Alpha', '   1. a1', '2. Beta', '   1. b1'],
);

assert.deepEqual(reverseBlockLines(['a', 'b', 'c']), ['c', 'b', 'a']);
assert.deepEqual(
  reverseBlockLines(['- a', '  - a1', '- b', '  - b1']),
  ['- b', '  - b1', '- a', '  - a1'],
);

assert.deepEqual(mergeBlockLines(['first', 'second', 'third']), ['first second third']);
assert.deepEqual(
  mergeBlockLines(['- first', '  continuation', '- second']),
  ['- first continuation', '- second'],
);

assert.deepEqual(
  splitBlockLines(['First. Second. Third.']),
  ['First.', 'Second.', 'Third.'],
);
assert.deepEqual(splitBlockLines(['- First. Second.']), ['- First.', '  Second.']);
assert.deepEqual(splitBlockLines(['no punctuation here']), ['no punctuation here']);
assert.deepEqual(
  splitBlockLines(['A. B. C?']),
  ['A.', 'B.', 'C?'],
);

assert.deepEqual(
  renumberListLines(['1. one', '7. two', '   9. child', '   4. child 2', '3. three']),
  ['1. one', '2. two', '   1. child', '   2. child 2', '3. three'],
);
assert.deepEqual(
  renumberListLines(['1. one', '   3. child', '- bullet', '   8. child 2']),
  ['1. one', '   1. child', '- bullet', '   1. child 2'],
);

// Sorting works per contiguous block and leaves code fences untouched
{
  const mock = new MockEditor('b\na\n\nc\nd');
  selectAll(mock);
  assert.equal(sortSelectedLines(asEditor(mock)), true);
  assert.equal(mock.text, 'a\nb\n\nc\nd');
  assert.equal(mock.replaceCalls, 1);
}
{
  const mock = new MockEditor('b\na\n```\nz\ny\n```\nc\nd');
  selectAll(mock);
  assert.equal(sortSelectedLines(asEditor(mock)), true);
  assert.equal(mock.text, 'a\nb\n```\nz\ny\n```\nc\nd');
  assert.equal(mock.replaceCalls, 1);
}

// Reverse and merge also respect block boundaries
{
  const mock = new MockEditor('a\nb\n\nc\nd');
  selectAll(mock);
  assert.equal(reverseSelectedLines(asEditor(mock)), true);
  assert.equal(mock.text, 'b\na\n\nd\nc');
  assert.equal(mock.replaceCalls, 1);
}
{
  const mock = new MockEditor('first\nsecond\n\nthird');
  selectAll(mock);
  assert.equal(mergeSelectedLines(asEditor(mock)), true);
  assert.equal(mock.text, 'first second\n\nthird');
  assert.equal(mock.replaceCalls, 1);
}

// Split by the most common punctuation
{
  const mock = new MockEditor('First. Second. Third.');
  selectAll(mock);
  assert.equal(splitSelectedLines(asEditor(mock)), true);
  assert.equal(mock.text, 'First.\nSecond.\nThird.');
  assert.equal(mock.replaceCalls, 1);
}

// Run transforms protect frontmatter, fenced code and table rows
type LineTransform = (editor: Editor) => boolean;

function expectSelectedTransform(
  name: string,
  transform: LineTransform,
  source: string,
  expected: string,
): void {
  const mock = new MockEditor(source);
  selectAll(mock);
  assert.equal(transform(asEditor(mock)), true, `${name}: transforms selected text`);
  assert.equal(mock.text, expected, `${name}: exact result`);
  assert.equal(mock.replaceCalls, 1, `${name}: one replacement`);
}

const yamlTransforms: Array<[string, LineTransform, string, string]> = [
  [
    'sort asc with YAML',
    sortSelectedLines,
    '---\ntitle: Z\n---\nZ\nA',
    '---\ntitle: Z\n---\nA\nZ',
  ],
  [
    'sort desc with YAML',
    sortSelectedLinesDesc,
    '---\ntitle: Z\n---\nA\nZ',
    '---\ntitle: Z\n---\nZ\nA',
  ],
  [
    'reverse with YAML',
    reverseSelectedLines,
    '---\ntitle: Z\n---\nZ\nA',
    '---\ntitle: Z\n---\nA\nZ',
  ],
  [
    'merge with YAML',
    mergeSelectedLines,
    '---\ntitle: Note\n---\nZ\nA',
    '---\ntitle: Note\n---\nZ A',
  ],
  [
    'split with YAML',
    splitSelectedLines,
    '---\ntitle: Note\n---\nFirst. Second.',
    '---\ntitle: Note\n---\nFirst.\nSecond.',
  ],
  [
    'renumber with YAML',
    renumberLists,
    '---\ntitle: Note\n---\n3. one\n7. two',
    '---\ntitle: Note\n---\n1. one\n2. two',
  ],
];
for (const [name, transform, source, expected] of yamlTransforms) {
  expectSelectedTransform(name, transform, source, expected);
  const inYaml = new MockEditor(source);
  inYaml.cursor = { line: 1, ch: 3 };
  assert.equal(transform(asEditor(inYaml)), false, `${name}: cursor inside YAML is a no-op`);
  assert.equal(inYaml.text, source);
  assert.equal(inYaml.replaceCalls, 0);
  const empty = new MockEditor('');
  assert.equal(transform(asEditor(empty)), false, `${name}: empty document is a no-op`);
  assert.equal(empty.replaceCalls, 0);
}

const fencedTransforms: Array<[string, LineTransform, string, string]> = [
  [
    'sort asc with fenced code',
    sortSelectedLines,
    'b\na\n```\nz\ny\n```\nb\na',
    'a\nb\n```\nz\ny\n```\na\nb',
  ],
  [
    'sort desc with fenced code',
    sortSelectedLinesDesc,
    'a\nb\n```\ny\nz\n```\na\nb',
    'b\na\n```\ny\nz\n```\nb\na',
  ],
  [
    'reverse with fenced code',
    reverseSelectedLines,
    'b\na\n```\nz\ny\n```\nb\na',
    'a\nb\n```\nz\ny\n```\na\nb',
  ],
  [
    'merge with fenced code',
    mergeSelectedLines,
    'b\na\n```\nz\ny\n```\nb\na',
    'b a\n```\nz\ny\n```\nb a',
  ],
  [
    'split with fenced code',
    splitSelectedLines,
    'First. Second.\n```\nKeep. One.\n```\nFirst. Second.',
    'First.\nSecond.\n```\nKeep. One.\n```\nFirst.\nSecond.',
  ],
  [
    'renumber with fenced code',
    renumberLists,
    '3. one\n7. two\n```\n5. keep\n9. code\n```\n3. one\n7. two',
    '1. one\n2. two\n```\n5. keep\n9. code\n```\n1. one\n2. two',
  ],
];
for (const [name, transform, source, expected] of fencedTransforms) {
  expectSelectedTransform(name, transform, source, expected);
}

const tableTransforms: Array<[string, LineTransform, string, string]> = [
  [
    'sort asc with table',
    sortSelectedLines,
    '---\ntitle: Note\n---\nz\na\n\n| b | a |\n| --- | --- |\n| 2 | 1 |',
    '---\ntitle: Note\n---\na\nz\n\n| b | a |\n| --- | --- |\n| 2 | 1 |',
  ],
  [
    'sort desc with table',
    sortSelectedLinesDesc,
    '---\ntitle: Note\n---\na\nz\n\n| b | a |\n| --- | --- |\n| 2 | 1 |',
    '---\ntitle: Note\n---\nz\na\n\n| b | a |\n| --- | --- |\n| 2 | 1 |',
  ],
  [
    'reverse with table',
    reverseSelectedLines,
    '---\ntitle: Note\n---\nz\na\n\n| b | a |\n| --- | --- |\n| 2 | 1 |',
    '---\ntitle: Note\n---\na\nz\n\n| b | a |\n| --- | --- |\n| 2 | 1 |',
  ],
  [
    'merge with table',
    mergeSelectedLines,
    '---\ntitle: Note\n---\nz\na\n\n| b | a |\n| --- | --- |\n| 2 | 1 |',
    '---\ntitle: Note\n---\nz a\n\n| b | a |\n| --- | --- |\n| 2 | 1 |',
  ],
  [
    'split with table',
    splitSelectedLines,
    '---\ntitle: Note\n---\nFirst. Second.\n\n| Keep. One. |\n| --- |',
    '---\ntitle: Note\n---\nFirst.\nSecond.\n\n| Keep. One. |\n| --- |',
  ],
  [
    'renumber with table',
    renumberLists,
    '---\ntitle: Note\n---\n3. one\n7. two\n\n| 3. keep |\n| --- |',
    '---\ntitle: Note\n---\n1. one\n2. two\n\n| 3. keep |\n| --- |',
  ],
];
for (const [name, transform, source, expected] of tableTransforms) {
  expectSelectedTransform(name, transform, source, expected);
}

// Duplicate line below the cursor
{
  const mock = new MockEditor('alpha\nbeta');
  mock.cursor = { line: 0, ch: 2 };
  assert.equal(duplicateLineOrSelection(asEditor(mock)), true);
  assert.equal(mock.text, 'alpha\nalpha\nbeta');
  assert.equal(mock.cursor.line, 1);
  assert.equal(mock.cursor.ch, 2);
  assert.equal(mock.replaceCalls, 1);
}

// Duplicate selection right after itself
{
  const mock = new MockEditor('hello world');
  select(mock, 0, 5);
  assert.equal(duplicateLineOrSelection(asEditor(mock)), true);
  assert.equal(mock.text, 'hellohello world');
  assert.equal(mock.getSelection(), 'hello');
  assert.equal(mock.replaceCalls, 1);
}

// Renumber ordered lists while keeping nesting
{
  const mock = new MockEditor('1. one\n7. two\n   9. child');
  mock.cursor = { line: 0, ch: 0 };
  assert.equal(renumberLists(asEditor(mock)), true);
  assert.equal(mock.text, '1. one\n2. two\n   1. child');
  assert.equal(mock.replaceCalls, 1);
}

// Move the current line or selected lines one line up or down
{
  const mock = new MockEditor('alpha\nbeta\ngamma');
  mock.cursor = { line: 1, ch: 3 };
  assert.equal(moveSelectedLines(asEditor(mock), 'up'), true);
  assert.equal(mock.text, 'beta\nalpha\ngamma');
  assert.equal(mock.cursor.line, 0);
  assert.equal(mock.cursor.ch, 3);
  assert.equal(mock.replaceCalls, 1);
}
{
  const mock = new MockEditor('alpha\nbeta\ngamma');
  mock.cursor = { line: 1, ch: 2 };
  assert.equal(moveSelectedLines(asEditor(mock), 'down'), true);
  assert.equal(mock.text, 'alpha\ngamma\nbeta');
  assert.equal(mock.cursor.line, 2);
  assert.equal(mock.replaceCalls, 1);
}
{
  const mock = new MockEditor('alpha\nbeta\ngamma\ndelta');
  select(mock, 6, 16);
  assert.equal(moveSelectedLines(asEditor(mock), 'down'), true);
  assert.equal(mock.text, 'alpha\ndelta\nbeta\ngamma');
  assert.equal(mock.getSelection(), 'beta\ngamma');
  assert.equal(mock.selection?.from.line, 2);
  assert.equal(mock.replaceCalls, 1);
}
{
  const mock = new MockEditor('alpha\nbeta\ngamma');
  mock.cursor = { line: 0, ch: 0 };
  assert.equal(moveSelectedLines(asEditor(mock), 'up'), false);
  assert.equal(mock.replaceCalls, 0);
}
{
  const mock = new MockEditor('alpha\nbeta\n');
  mock.cursor = { line: 1, ch: 0 };
  assert.equal(moveSelectedLines(asEditor(mock), 'down'), false);
  assert.equal(mock.replaceCalls, 0);
}

// Move list items together with their children
{
  const mock = new MockEditor('- a\n- b\n  - b1\n- c');
  mock.cursor = { line: 1, ch: 2 };
  assert.equal(moveListItem(asEditor(mock), 'up'), true);
  assert.equal(mock.text, '- b\n  - b1\n- a\n- c');
  assert.equal(mock.cursor.line, 0);
  assert.equal(mock.replaceCalls, 1);
}
{
  const mock = new MockEditor('- a\n- b\n  - b1\n- c');
  mock.cursor = { line: 1, ch: 2 };
  assert.equal(moveListItem(asEditor(mock), 'down'), true);
  assert.equal(mock.text, '- a\n- c\n- b\n  - b1');
  assert.equal(mock.cursor.line, 2);
  assert.equal(mock.replaceCalls, 1);
}
{
  const mock = new MockEditor('- a\n- b');
  mock.cursor = { line: 0, ch: 2 };
  assert.equal(moveListItem(asEditor(mock), 'up'), false);
  assert.equal(mock.replaceCalls, 0);
}

// Move heading sections together with their bodies
{
  const mock = new MockEditor('## A\nbody A\n\n## B\nbody B\n\n## C\nbody C');
  mock.cursor = { line: 3, ch: 0 };
  assert.equal(moveSection(asEditor(mock), 'up'), true);
  assert.equal(mock.text, '## B\nbody B\n\n## A\nbody A\n\n## C\nbody C');
  assert.equal(mock.cursor.line, 0);
  assert.equal(mock.replaceCalls, 1);
}
{
  const mock = new MockEditor('## A\nbody A\n\n## B\nbody B\n\n## C\nbody C');
  mock.cursor = { line: 3, ch: 0 };
  assert.equal(moveSection(asEditor(mock), 'down'), true);
  assert.equal(mock.text, '## A\nbody A\n\n## C\nbody C\n\n## B\nbody B');
  assert.equal(mock.cursor.line, 6);
  assert.equal(mock.replaceCalls, 1);
}
{
  const mock = new MockEditor('## A\nbody A\n\n## B\nbody B');
  mock.cursor = { line: 0, ch: 0 };
  assert.equal(moveSection(asEditor(mock), 'up'), false);
  assert.equal(mock.replaceCalls, 0);
}

// Headings inside code fences are not sections
{
  const mock = new MockEditor('## A\n```\n## not a heading\n```\n## B\nbody B');
  mock.cursor = { line: 0, ch: 0 };
  assert.equal(moveSection(asEditor(mock), 'down'), true);
  assert.equal(mock.text, '## B\nbody B\n\n## A\n```\n## not a heading\n```');
  assert.equal(mock.replaceCalls, 1);
}

console.log('ALL LINES TESTS PASS');

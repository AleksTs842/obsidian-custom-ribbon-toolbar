import assert from 'node:assert/strict';
import {
  CLEANUP_ACTIONS,
  collapseBlankLines,
  convertBareUrls,
  linkBareUrls,
  normalizeBulletStyle,
  normalizeEmphasis,
  removeInvisibleCharacters,
  removeTrailingSpaces,
} from '../src/actions/cleanup';
import type { Editor } from 'obsidian';
import type { TransformFn, TransformResult } from '../src/actions/transform';
import { MockEditor, asEditor } from './editor-stub';

// Trailing spaces, including whole-note mode and fenced code.
{
  const editor = new MockEditor([
    'line  ',
    '```',
    'code  ',
    '```',
    'tail\t',
    'x `code `   ',
  ].join('\n'));
  assert.equal(removeTrailingSpaces(asEditor(editor)), true);
  assert.equal(editor.text, [
    'line',
    '```',
    'code  ',
    '```',
    'tail',
    'x `code `',
  ].join('\n'));
  assert.equal(editor.replaceCalls, 1);
  assert.equal(removeTrailingSpaces(asEditor(editor)), false);
}

// Selection scope: content outside the selection is untouched.
{
  const editor = new MockEditor('left  \nselected  \nright  ');
  editor.select(editor.posToOffset({ line: 1, ch: 0 }), editor.posToOffset({ line: 1, ch: 10 }));
  assert.equal(removeTrailingSpaces(asEditor(editor)), true);
  assert.equal(editor.text, 'left  \nselected\nright  ');
  assert.equal(editor.replaceCalls, 1);
}

// Blank lines collapse outside code fences only.
{
  const editor = new MockEditor([
    'a',
    '',
    '',
    '',
    'b',
    '',
    '```',
    '',
    '',
    '```',
    '',
    'c',
  ].join('\n'));
  assert.equal(collapseBlankLines(asEditor(editor)), true);
  assert.equal(editor.text, [
    'a',
    '',
    'b',
    '',
    '```',
    '',
    '',
    '```',
    '',
    'c',
  ].join('\n'));
  assert.equal(editor.replaceCalls, 1);
  assert.equal(collapseBlankLines(asEditor(editor)), false);
}

// Bare URLs become Markdown links.
{
  const editor = new MockEditor([
    'See https://example.com/a, and (https://example.com/b).',
    '[already](https://example.com/c) <https://example.com/d>',
    '`https://example.com/e`',
    '```',
    'https://example.com/f',
    '```',
  ].join('\n'));
  assert.equal(convertBareUrls(asEditor(editor)), true);
  assert.equal(editor.text, [
    'See [https://example.com/a](https://example.com/a), and (https://example.com/b).',
    '[already](https://example.com/c) <https://example.com/d>',
    '`https://example.com/e`',
    '```',
    'https://example.com/f',
    '```',
  ].join('\n'));
  assert.equal(editor.replaceCalls, 1);
  assert.equal(convertBareUrls(asEditor(editor)), false);
}

// A fence that started before the selection still protects its content.
{
  const editor = new MockEditor([
    '```',
    'https://code.test',
    '```',
    'https://bare.test',
  ].join('\n'));
  editor.select(editor.posToOffset({ line: 1, ch: 0 }), editor.posToOffset({ line: 3, ch: 17 }));
  assert.equal(convertBareUrls(asEditor(editor)), true);
  assert.equal(editor.text, [
    '```',
    'https://code.test',
    '```',
    '[https://bare.test](https://bare.test)',
  ].join('\n'));
  assert.equal(editor.replaceCalls, 1);
}

// Underscore emphasis normalizes to asterisks, code stays untouched.
{
  const editor = new MockEditor('__bold__ and _italic_ and `__code__`');
  assert.equal(normalizeEmphasis(asEditor(editor)), true);
  assert.equal(editor.text, '**bold** and *italic* and `__code__`');
  assert.equal(editor.replaceCalls, 1);
  assert.equal(normalizeEmphasis(asEditor(editor)), false);
}
{
  const editor = new MockEditor('__****__');
  assert.equal(normalizeEmphasis(asEditor(editor)), false);
  assert.equal(editor.text, '__****__');
}

// Bullet markers normalize to dashes outside code.
{
  const editor = new MockEditor([
    '* one',
    '+ two',
    '  * three',
    '*italic*',
    '```',
    '* code',
    '```',
  ].join('\n'));
  assert.equal(normalizeBulletStyle(asEditor(editor)), true);
  assert.equal(editor.text, [
    '- one',
    '- two',
    '  - three',
    '*italic*',
    '```',
    '* code',
    '```',
  ].join('\n'));
  assert.equal(editor.replaceCalls, 1);
  assert.equal(normalizeBulletStyle(asEditor(editor)), false);
}

// Invisible characters are removed, normal spaces are kept, code is untouched.
{
  const editor = new MockEditor('a\u200bb\u00adc\u2060d\ufeffe\u00a0f g `x\u200by`');
  assert.equal(removeInvisibleCharacters(asEditor(editor)), true);
  assert.equal(editor.text, 'abcde f g `x\u200by`');
  assert.equal(editor.replaceCalls, 1);
  assert.equal(removeInvisibleCharacters(asEditor(editor)), false);
}

// Cleanup actions leave frontmatter byte-for-byte intact, including selected YAML.
type CleanupOperation = (editor: Editor) => boolean;

interface CleanupYamlCase {
  name: string;
  run: CleanupOperation;
  yaml: string;
  body: string;
  expectedBody: string;
  yamlSelection: string;
}

function verifyCleanupYaml(cases: readonly CleanupYamlCase[]): void {
  for (const { name, run, yaml, body, expectedBody, yamlSelection } of cases) {
    const source = `${yaml}\n${body}`;
    {
      const editor = new MockEditor(source);
      assert.equal(run(asEditor(editor)), true, `${name}: transforms matching body text`);
      assert.equal(editor.text, `${yaml}\n${expectedBody}`, `${name}: keeps YAML byte-for-byte`);
      assert.equal(editor.text.slice(0, yaml.length), yaml, `${name}: YAML prefix unchanged`);
      assert.equal(editor.replaceCalls, 1, `${name}: single replacement`);
    }
    {
      const editor = new MockEditor(source);
      const from = yaml.indexOf(yamlSelection);
      assert.ok(from >= 0, `${name}: selection fixture exists in YAML`);
      editor.select(from, from + yamlSelection.length);
      assert.equal(run(asEditor(editor)), false, `${name}: selection inside YAML is untouched`);
      assert.equal(editor.text, source);
      assert.equal(editor.replaceCalls, 0);
    }
  }
}

verifyCleanupYaml([
  {
    name: 'removeTrailingSpaces',
    run: removeTrailingSpaces,
    yaml: ['---', 'title: Note  ', 'tags: [a]\t', '---'].join('\n'),
    body: 'body  \ntail\t',
    expectedBody: 'body\ntail',
    yamlSelection: 'title: Note  ',
  },
  {
    name: 'collapseBlankLines',
    run: collapseBlankLines,
    yaml: ['---', 'title: Note', '', '', 'description: Note', '---'].join('\n'),
    body: 'body\n\n\ntail',
    expectedBody: 'body\n\ntail',
    yamlSelection: 'title: Note\n\n\n',
  },
  {
    name: 'normalizeBulletStyle',
    run: normalizeBulletStyle,
    yaml: ['---', 'note: |', '  * draft', '  + other', '---'].join('\n'),
    body: '* body\n+ second',
    expectedBody: '- body\n- second',
    yamlSelection: '  * draft',
  },
  {
    name: 'normalizeEmphasis',
    run: normalizeEmphasis,
    yaml: ['---', 'title: _draft_', 'subtitle: __bold__', '---'].join('\n'),
    body: '_draft_ and __bold__',
    expectedBody: '*draft* and **bold**',
    yamlSelection: 'title: _draft_',
  },
  {
    name: 'removeInvisibleCharacters',
    run: removeInvisibleCharacters,
    yaml: ['---', 'title: a\u200bb\u00adc', 'note: d\u2060e\ufefff\u00a0g', '---'].join('\n'),
    body: 'a\u200bb\u00adc\nnote d\u2060e\ufefff\u00a0g',
    expectedBody: 'abc\nnote def g',
    yamlSelection: 'title: a\u200bb\u00adc',
  },
]);

// The same guarantees hold for multiline YAML block scalars.
verifyCleanupYaml([
  {
    name: 'removeTrailingSpaces block scalar',
    run: removeTrailingSpaces,
    yaml: ['---', 'description: |', '  first line  ', '  second line\t', '---'].join('\n'),
    body: 'body  \ntail\t',
    expectedBody: 'body\ntail',
    yamlSelection: '  first line  ',
  },
  {
    name: 'collapseBlankLines block scalar',
    run: collapseBlankLines,
    yaml: ['---', 'description: |', '  first line', '', '', '  second line', '---'].join('\n'),
    body: 'body\n\n\ntail',
    expectedBody: 'body\n\ntail',
    yamlSelection: '  first line\n\n\n',
  },
  {
    name: 'normalizeBulletStyle block scalar',
    run: normalizeBulletStyle,
    yaml: ['---', 'description: |', '  * one', '  + two', '  more', '---'].join('\n'),
    body: '* body\n+ second',
    expectedBody: '- body\n- second',
    yamlSelection: '  * one',
  },
  {
    name: 'normalizeEmphasis block scalar',
    run: normalizeEmphasis,
    yaml: ['---', 'description: |', '  _draft_', '  __bold__', 'title: _draft_', '---'].join('\n'),
    body: '_draft_ and __bold__',
    expectedBody: '*draft* and **bold**',
    yamlSelection: '  _draft_',
  },
  {
    name: 'removeInvisibleCharacters block scalar',
    run: removeInvisibleCharacters,
    yaml: ['---', 'description: |', '  a\u200bb\u00adc', '  d\u2060e\ufefff\u00a0g', '---'].join('\n'),
    body: 'a\u200bb\u00adc\nnote d\u2060e\ufefff\u00a0g',
    expectedBody: 'abc\nnote def g',
    yamlSelection: '  a\u200bb\u00adc',
  },
]);

// Inline cleanup actions protect complete recognized links in normal and chain modes.
const linkFixture = [
  '[open _draft_\u200b](folder/_draft_/file.md)',
  '[[Note/_draft_|_draft_\u200b alias]]',
  '![_draft_\u200b alt](folder/_draft_/image.png)',
  'https://example.com/_draft_\u200b/file.md',
  '_draft_ and a\u200bb',
].join('\n');
const linkEmphasisExpected = [
  '[open _draft_\u200b](folder/_draft_/file.md)',
  '[[Note/_draft_|_draft_\u200b alias]]',
  '![_draft_\u200b alt](folder/_draft_/image.png)',
  'https://example.com/_draft_\u200b/file.md',
  '*draft* and a\u200bb',
].join('\n');
const linkInvisibleExpected = [
  '[open _draft_\u200b](folder/_draft_/file.md)',
  '[[Note/_draft_|_draft_\u200b alias]]',
  '![_draft_\u200b alt](folder/_draft_/image.png)',
  'https://example.com/_draft_\u200b/file.md',
  '_draft_ and ab',
].join('\n');

function chainCleanupTransform(id: string): TransformFn {
  const action = CLEANUP_ACTIONS.find(item => item.id === id);
  if (!action?.chainable) throw new Error(`missing chainable cleanup: ${id}`);
  return action.chainable.transform;
}

function runChainCleanup(id: string, source: string): TransformResult {
  const result = chainCleanupTransform(id)({
    kind: 'document-body',
    fullText: source,
    text: source,
    from: 0,
    to: source.length,
  }, {});
  if (result instanceof Promise) throw new Error(`${id}: cleanup chain transform must be synchronous`);
  return result;
}

for (const [id, run, expected] of [
  ['cleanup-emphasis', normalizeEmphasis, linkEmphasisExpected],
  ['cleanup-invisible', removeInvisibleCharacters, linkInvisibleExpected],
] as const) {
  const editor = new MockEditor(linkFixture);
  assert.equal(run(asEditor(editor)), true, `${id}: editor action changes unprotected text`);
  assert.equal(editor.text, expected, `${id}: editor action preserves links`);
  assert.equal(editor.replaceCalls, 1);
  const result = runChainCleanup(id, linkFixture);
  assert.equal(result.ok, true, `${id}: chain transform succeeds`);
  assert.equal(result.changed, true, `${id}: chain transform changes unprotected text`);
  assert.equal(result.text, expected, `${id}: chain transform preserves links`);
}

{
  const source = '[open](folder/_draft_/file.md)\n_draft_';
  const expected = '[open](folder/_draft_/file.md)\n*draft*';
  const editor = new MockEditor(source);
  assert.equal(normalizeEmphasis(asEditor(editor)), true);
  assert.equal(editor.text, expected);
  assert.equal(runChainCleanup('cleanup-emphasis', source).text, expected);
}

// Editor actions and chain transforms share the same line-cleaning core and keep a final newline.
const sharedLineFixture = [
  '---',
  'title: Note  ',
  '---',
  'first  ',
  '',
  '',
  '* one',
  '+ two',
  '```',
  'code  ',
  '',
  '',
  '* kept',
  '```',
  'tail\t',
  '',
].join('\n');
for (const [id, run] of [
  ['cleanup-trailing-spaces', removeTrailingSpaces],
  ['cleanup-blank-lines', collapseBlankLines],
  ['cleanup-bullets', normalizeBulletStyle],
] as const) {
  const editor = new MockEditor(sharedLineFixture);
  assert.equal(run(asEditor(editor)), true, `${id}: editor action changes fixture`);
  assert.equal(editor.replaceCalls, 1, `${id}: editor action uses one replacement`);
  assert.equal(editor.text.endsWith('\n'), true, `${id}: final empty line is preserved`);
  const chainResult = runChainCleanup(id, sharedLineFixture);
  assert.equal(chainResult.ok, true, `${id}: chain transform succeeds`);
  assert.equal(chainResult.changed, true, `${id}: chain transform changes fixture`);
  assert.equal(editor.text, chainResult.text, `${id}: editor and chain produce the same result`);
}

// Every cleanup action is registered once.
assert.deepEqual(
  CLEANUP_ACTIONS.map(action => action.id),
  [
    'cleanup-trailing-spaces',
    'cleanup-blank-lines',
    'cleanup-bare-urls',
    'cleanup-emphasis',
    'cleanup-bullets',
    'cleanup-invisible',
  ],
);

// Complete existing links and HTML attributes remain intact, including spaced destinations.
for (const text of [
  '[label]( https://example.com)',
  '[nested [label]](https://example.com/a(b) "https://title.test")',
  '![image]( <https://example.com/a> )',
  '[label][ref]\n\n[ref]: https://example.com "title"',
  '<a href="https://example.com">label</a>',
  '[[Note|https://example.com]]',
]) {
  assert.equal(linkBareUrls(text), text);
  const editor = new MockEditor(text);
  assert.equal(convertBareUrls(asEditor(editor)), false);
}
{
  const text = '[label]( https://example.com) https://bare.test';
  const editor = new MockEditor(text);
  editor.select(text.indexOf('https'), text.length);
  convertBareUrls(asEditor(editor));
  assert.equal(editor.text, '[label]( https://example.com) [https://bare.test](https://bare.test)');
}
{
  const editor = new MockEditor('    https://code.test\n\nhttps://bare.test');
  convertBareUrls(asEditor(editor));
  assert.equal(editor.text, '    https://code.test\n\n[https://bare.test](https://bare.test)');
}

console.log('ALL CLEANUP TESTS PASS');

import assert from 'node:assert/strict';
import {
  CALLOUT_TYPES,
  applyHeading,
  calloutBlock,
  collectHeadings,
  formatDateTime,
  insertCallout,
  insertDateTime,
  insertTableOfContents,
  tableOfContents,
} from '../src/actions/insert';
import { MockEditor, asEditor, select } from './editor-stub';

const note = [
  '# Title',
  '',
  'Text.',
  '',
  '## Section',
  '### Subsection',
  '',
  '```md',
  '# Not a heading',
  '```',
  '',
  '~~~',
  '## Also not a heading',
  '~~~',
  '',
  '> [!note]',
  '> ## Quoted heading',
  '',
  '## Final ##',
].join('\n');

assert.deepEqual(collectHeadings(note), [
  { level: 1, text: 'Title' },
  { level: 2, text: 'Section' },
  { level: 3, text: 'Subsection' },
  { level: 2, text: 'Final' },
]);

assert.equal(
  tableOfContents(note),
  [
    '- [[#Title|Title]]',
    '- [[#Section|Section]]',
    '- [[#Subsection|Subsection]]',
    '- [[#Final|Final]]',
  ].join('\n'),
);

assert.equal(tableOfContents('## A | B'), '- [[#A \\| B|A \\| B]]');
assert.equal(tableOfContents('# \n##  \nplain text'), '');

// TOC insertion is one replacement and works at the cursor
{
  const mock = new MockEditor('# One\n## Two');
  mock.cursor = mock.offsetToPos(mock.text.length);
  assert.equal(insertTableOfContents(asEditor(mock)), true);
  assert.equal(
    mock.text,
    '# One\n## Two\n\n- [[#One|One]]\n- [[#Two|Two]]\n',
  );
  assert.equal(mock.replaceCalls, 1);
}

// No headings: no replacement
{
  const mock = new MockEditor('just text');
  assert.equal(insertTableOfContents(asEditor(mock)), false);
  assert.equal(mock.text, 'just text');
  assert.equal(mock.replaceCalls, 0);
}

// Date and time formatting
assert.equal(formatDateTime(new Date(2026, 11, 9, 14, 5)), '2026-12-09 14:05');
assert.equal(formatDateTime(new Date(2026, 0, 2, 3, 4)), '2026-01-02 03:04');
{
  const mock = new MockEditor('before ');
  mock.cursor = mock.offsetToPos(mock.text.length);
  assert.equal(insertDateTime(asEditor(mock), new Date(2026, 11, 9, 14, 5)), true);
  assert.equal(mock.text, 'before 2026-12-09 14:05');
  assert.equal(mock.replaceCalls, 1);
}

// Callout types and blocks
assert.deepEqual(
  CALLOUT_TYPES.map(type => type.id),
  [
    'note', 'abstract', 'info', 'todo', 'tip', 'success', 'question',
    'warning', 'failure', 'danger', 'bug', 'example', 'quote',
  ],
);
assert.equal(calloutBlock('note', 'Note'), '> [!note] Note\n> ');
assert.equal(
  calloutBlock('tip', 'Tip', 'First line\nSecond line'),
  '> [!tip] Tip\n> First line\n> Second line',
);

// Empty callout insertion leaves an empty line for text and uses one replacement
{
  const mock = new MockEditor('');
  assert.equal(insertCallout(asEditor(mock), 'note', 'Note'), true);
  assert.equal(mock.text, '> [!note] Note\n> \n');
  assert.equal(mock.cursor.ch, '> '.length);
  assert.equal(mock.replaceCalls, 1);
}

// A callout at the end of a line is inserted as a separate block
{
  const mock = new MockEditor('Text.');
  mock.cursor = mock.offsetToPos(mock.text.length);
  assert.equal(insertCallout(asEditor(mock), 'note', 'Note'), true);
  assert.equal(mock.text, 'Text.\n\n> [!note] Note\n> \n');
  assert.equal(mock.cursor.line, 3);
  assert.equal(mock.cursor.ch, 2);
  assert.equal(mock.replaceCalls, 1);
}

// Selected text becomes the callout body
{
  const mock = new MockEditor('body line 1\nbody line 2');
  select(mock, 0, mock.text.length);
  assert.equal(insertCallout(asEditor(mock), 'warning', 'Warning'), true);
  assert.equal(
    mock.text,
    '> [!warning] Warning\n> body line 1\n> body line 2',
  );
  assert.equal(mock.replaceCalls, 1);
}

// A selection ending at the start of the next line excludes that line
{
  const mock = new MockEditor('one\ntwo');
  mock.setSelection({ line: 0, ch: 0 }, { line: 1, ch: 0 });
  applyHeading(asEditor(mock), 2);
  assert.equal(mock.text, '## one\ntwo');
}

// A selection without a trailing newline formats its line
{
  const mock = new MockEditor('one\ntwo');
  mock.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 3 });
  applyHeading(asEditor(mock), 2);
  assert.equal(mock.text, '## one\ntwo');
}

// A multiline selection ending in a non-empty last line formats every touched line
{
  const mock = new MockEditor('one\ntwo\nthree');
  mock.setSelection({ line: 0, ch: 0 }, { line: 1, ch: 2 });
  applyHeading(asEditor(mock), 2);
  assert.equal(mock.text, '## one\n## two\nthree');
}

console.log('ALL INSERT TESTS PASS');

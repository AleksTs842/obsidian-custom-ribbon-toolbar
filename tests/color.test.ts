import assert from 'node:assert/strict';
import {
  applyColor,
  currentColor,
  normalizeColor,
  sameColor,
  shadeRows,
} from '../src/actions/color';
import { clearInlineFormatting } from '../src/actions/format';
import { MockEditor, asEditor, select } from './editor-stub';

function editorAt(text: string, ch: number): MockEditor {
  const mock = new MockEditor(text);
  mock.cursor = { line: 0, ch };
  return mock;
}

// Word under the cursor
{
  const mock = editorAt('hello world', 2);
  assert.equal(applyColor(asEditor(mock), 'font', '#C00000'), true);
  assert.equal(mock.text, '<span style="color: #C00000">hello</span> world');
  assert.equal(mock.getSelection(), '');
}

// Selection
{
  const mock = new MockEditor('hello world');
  select(mock, 0, 5);
  assert.equal(applyColor(asEditor(mock), 'font', '#C00000'), true);
  assert.equal(mock.text, '<span style="color: #C00000">hello</span> world');
  assert.equal(mock.getSelection(), 'hello');
}

// Change the color of an existing span without nesting
{
  const mock = new MockEditor('<span style="color: #C00000">hello</span>');
  select(mock, '<span style="color: #C00000">'.length, '<span style="color: #C00000">'.length + 5);
  assert.equal(applyColor(asEditor(mock), 'font', '#0070C0'), true);
  assert.equal(mock.text, '<span style="color: #0070C0">hello</span>');
  assert.equal(mock.getSelection(), 'hello');
}

// Whole wrapper selected
{
  const original = '<span style="color: #C00000">hello</span>';
  const mock = new MockEditor(original);
  select(mock, 0, original.length);
  assert.equal(applyColor(asEditor(mock), 'font', '#0070C0'), true);
  assert.equal(mock.text, '<span style="color: #0070C0">hello</span>');
  assert.equal(mock.getSelection(), 'hello');
}

// Background from default highlight
{
  const mock = new MockEditor('==hello==');
  select(mock, 2, 7);
  assert.equal(applyColor(asEditor(mock), 'background', '#FFD00066'), true);
  assert.equal(mock.text, '<span style="background-color: #FFD00066">hello</span>');
}

// Default highlight on plain text
{
  const mock = new MockEditor('hello');
  select(mock, 0, 5);
  assert.equal(applyColor(asEditor(mock), 'background', 'default'), true);
  assert.equal(mock.text, '==hello==');
}

// Font color on default highlight keeps the highlight
{
  const mock = new MockEditor('==hello==');
  select(mock, 2, 7);
  assert.equal(applyColor(asEditor(mock), 'font', '#C00000'), true);
  assert.equal(
    mock.text,
    '<span style="color: #C00000; background-color: var(--text-highlight-bg)">hello</span>',
  );
}

// Adding a font color to an existing background span uses one span
{
  const mock = new MockEditor('<span style="background-color: #FFD00066">hello</span>');
  select(mock, '<span style="background-color: #FFD00066">'.length, '<span style="background-color: #FFD00066">'.length + 5);
  assert.equal(applyColor(asEditor(mock), 'font', '#C00000'), true);
  assert.equal(
    mock.text,
    '<span style="color: #C00000; background-color: #FFD00066">hello</span>',
  );
}

// Removing one property keeps the other
{
  const open = '<span style="color: #C00000; background-color: #FFD00066">';
  const mock = new MockEditor(`${open}hello</span>`);
  select(mock, open.length, open.length + 5);
  assert.equal(applyColor(asEditor(mock), 'font', null), true);
  assert.equal(mock.text, '<span style="background-color: #FFD00066">hello</span>');
}
{
  const open = '<span style="color: #C00000; background-color: #FFD00066">';
  const mock = new MockEditor(`${open}hello</span>`);
  select(mock, open.length, open.length + 5);
  assert.equal(applyColor(asEditor(mock), 'background', null), true);
  assert.equal(mock.text, '<span style="color: #C00000">hello</span>');
}

// Removing the last property unwraps the span
{
  const open = '<span style="color: #C00000">';
  const mock = new MockEditor(`${open}hello</span>`);
  select(mock, open.length, open.length + 5);
  assert.equal(applyColor(asEditor(mock), 'font', null), true);
  assert.equal(mock.text, 'hello');
  assert.equal(mock.getSelection(), 'hello');
}

// Removing background from ==text==
{
  const mock = new MockEditor('==hello==');
  select(mock, 2, 7);
  assert.equal(applyColor(asEditor(mock), 'background', null), true);
  assert.equal(mock.text, 'hello');
}

// Legacy <font color>
{
  const open = '<font color="#C00000">';
  const mock = new MockEditor(`${open}hello</font>`);
  select(mock, open.length, open.length + 5);
  assert.equal(applyColor(asEditor(mock), 'font', '#0070C0'), true);
  assert.equal(mock.text, '<font color="#0070C0">hello</font>');
}

// Legacy <mark style="background: …">
{
  const open = '<mark style="background: #FFD00066">';
  const mock = new MockEditor(`${open}hello</mark>`);
  select(mock, open.length, open.length + 5);
  assert.equal(applyColor(asEditor(mock), 'background', '#448AFF59'), true);
  assert.equal(mock.text, '<mark style="background-color: #448AFF59">hello</mark>');
}

// Multi-line list keeps the markers outside the span
{
  const mock = new MockEditor('- one\n- two');
  select(mock, 0, mock.text.length);
  assert.equal(applyColor(asEditor(mock), 'font', '#C00000'), true);
  assert.equal(
    mock.text,
    '- <span style="color: #C00000">one</span>\n- <span style="color: #C00000">two</span>',
  );
}

// Heading prefix is preserved
{
  const mock = new MockEditor('## Title');
  select(mock, 0, mock.text.length);
  assert.equal(applyColor(asEditor(mock), 'font', '#C00000'), true);
  assert.equal(mock.text, '## <span style="color: #C00000">Title</span>');
}

// Code fences are left untouched
{
  const mock = new MockEditor('```\ncode\n```');
  select(mock, 0, mock.text.length);
  assert.equal(applyColor(asEditor(mock), 'font', '#C00000'), false);
  assert.equal(mock.text, '```\ncode\n```');
}

// Whole table rows are left untouched
{
  const mock = new MockEditor('| a | b |');
  select(mock, 0, mock.text.length);
  assert.equal(applyColor(asEditor(mock), 'font', '#C00000'), false);
  assert.equal(mock.text, '| a | b |');
}

// No word under the cursor
{
  const mock = editorAt('   ', 1);
  assert.equal(applyColor(asEditor(mock), 'font', '#C00000'), false);
  assert.equal(mock.text, '   ');
}

// Partial selection inside an existing span nests and keeps both colors
{
  const original = '<span style="color: #C00000">hello world</span>';
  const mock = new MockEditor(original);
  select(mock, original.indexOf('world'), original.indexOf('world') + 5);
  assert.equal(applyColor(asEditor(mock), 'font', '#0070C0'), true);
  assert.equal(
    mock.text,
    '<span style="color: #C00000">hello <span style="color: #0070C0">world</span></span>',
  );
}

// Default highlight on a multi-line list stays line-scoped
{
  const mock = new MockEditor('- one\n- two');
  select(mock, 0, mock.text.length);
  assert.equal(applyColor(asEditor(mock), 'background', 'default'), true);
  assert.equal(mock.text, '- ==one==\n- ==two==');
}

// Text inside a table cell can be colored without touching the pipes
{
  const mock = new MockEditor('| a | b |');
  select(mock, 2, 3);
  assert.equal(applyColor(asEditor(mock), 'font', '#C00000'), true);
  assert.equal(mock.text, '| <span style="color: #C00000">a</span> | b |');
}

// Removing a mark background keeps its other styles on a neutral span
{
  const open = '<mark style="background: #FFD00066; color: #123456">';
  const mock = new MockEditor(`${open}hello</mark>`);
  select(mock, open.length, open.length + 5);
  assert.equal(applyColor(asEditor(mock), 'background', null), true);
  assert.equal(mock.text, '<span style="color: #123456">hello</span>');
}

// A non-color style survives removing the font color
{
  const open = '<span style="color: #C00000; font-size: 20px">';
  const mock = new MockEditor(`${open}hello</span>`);
  select(mock, open.length, open.length + 5);
  assert.equal(applyColor(asEditor(mock), 'font', null), true);
  assert.equal(mock.text, '<span style="font-size: 20px">hello</span>');
}

// Current color detection
{
  const open = '<span style="color: #C00000">';
  const mock = new MockEditor(`${open}hello</span>`);
  select(mock, open.length, open.length + 5);
  assert.equal(currentColor(asEditor(mock), 'font'), '#C00000');
}
{
  const mock = new MockEditor('==hello==');
  select(mock, 2, 7);
  assert.equal(currentColor(asEditor(mock), 'background'), 'default');
}

// Color normalization and shades
assert.equal(normalizeColor('#abc', 'font'), '#AABBCC');
assert.equal(normalizeColor('rgb(192, 0, 0)', 'font'), '#C00000');
assert.equal(normalizeColor('#FFD00066', 'background'), '#FFD00066');
assert.equal(normalizeColor('#FFD000', 'background'), '#FFD000');
assert.equal(sameColor('#C00000', '#c00000'), true);
const rows = shadeRows(['#000000', '#C00000']);
assert.equal(rows.length, 4);
assert.equal(rows[0][0], '#D9D9D9');
assert.notEqual(rows[0][1], '#C00000');

// Clear formatting removes the generated span
{
  const mock = new MockEditor('hello');
  select(mock, 0, 5);
  applyColor(asEditor(mock), 'font', '#C00000');
  assert.equal(clearInlineFormatting(mock.text), 'hello');
}

console.log('ALL COLOR TESTS PASS');

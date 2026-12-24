import assert from 'node:assert/strict';
import { clearInlineFormatting, toggleInlineMark, type InlineMarkSpec } from '../src/actions/format';
import { applyAlignment } from '../src/actions/alignment';
import { clearFormattingInEditor } from '../src/actions/builtin';
import { MockEditor, asEditor, select } from './editor-stub';

function editorAt(text: string, ch: number): MockEditor {
  const mock = new MockEditor(text);
  mock.cursor = { line: 0, ch };
  return mock;
}

const bold: InlineMarkSpec = {
  id: 'bold',
  candidates: [
    { open: '***', close: '***', removeOpen: 2, removeClose: 2 },
    { open: '**', close: '**', removeOpen: 2, removeClose: 2, forbidAdjacent: '*' },
  ],
  insertOpen: '**',
  insertClose: '**',
};

const italic: InlineMarkSpec = {
  id: 'italic',
  candidates: [
    { open: '***', close: '***', removeOpen: 1, removeClose: 1 },
    { open: '*', close: '*', removeOpen: 1, removeClose: 1, forbidAdjacent: '*' },
  ],
  insertOpen: '*',
  insertClose: '*',
};

// Clear formatting
assert.equal(clearInlineFormatting('**bold**'), 'bold');
assert.equal(clearInlineFormatting('*italic*'), 'italic');
assert.equal(clearInlineFormatting('***both***'), 'both');
assert.equal(clearInlineFormatting('~~strike~~'), 'strike');
assert.equal(clearInlineFormatting('==highlight=='), 'highlight');
for (const marker of ['🔴', '🟥', '🟠', '🟧', '🟡', '🟨', '🟢', '🟩', '🔵', '🟦', '🟣', '🟪']) {
  assert.equal(clearInlineFormatting(`==${marker}Text==`), 'Text');
}
assert.equal(clearInlineFormatting('==🔴**bold**=='), 'bold');
assert.equal(clearInlineFormatting('🔴Text'), '🔴Text');
assert.equal(clearInlineFormatting('`code`'), 'code');
assert.equal(clearInlineFormatting('`__init__`'), '__init__');
assert.equal(clearInlineFormatting('`**bold**`'), '**bold**');
assert.equal(clearInlineFormatting('<code>__init__</code>'), '__init__');
assert.equal(clearInlineFormatting('<u>text</u>'), 'text');
assert.equal(clearInlineFormatting('<span style="color:red">text</span>'), 'text');
assert.equal(clearInlineFormatting('**bold** and <u>under</u>'), 'bold and under');
assert.equal(clearInlineFormatting('**bold *italic* bold**'), 'bold italic bold');
assert.equal(clearInlineFormatting('[text](url)'), '[text](url)');
assert.equal(clearInlineFormatting('[[note|alias]]'), '[[note|alias]]');
assert.equal(clearInlineFormatting('snake_case'), 'snake_case');
assert.equal(clearInlineFormatting('# heading'), '# heading');
assert.equal(clearInlineFormatting('- list'), '- list');
assert.equal(clearInlineFormatting('> quote'), '> quote');
assert.equal(clearInlineFormatting('## **Bold** heading'), '## Bold heading');
assert.equal(clearInlineFormatting('- **bold** item'), '- bold item');
assert.equal(clearInlineFormatting('```\n**bold**\n```'), '```\n**bold**\n```');
assert.equal(clearInlineFormatting('```\n`__init__`\n```'), '```\n`__init__`\n```');
assert.equal(clearInlineFormatting('| **bold** |'), '| **bold** |');
assert.equal(clearInlineFormatting('**a** | **b**'), '**a** | **b**');
assert.equal(clearInlineFormatting('\\*not italic\\*'), '\\*not italic\\*');
assert.equal(clearInlineFormatting('line<br>break'), 'line break');
assert.equal(clearInlineFormatting('**[text](url)**'), '[text](url)');
assert.equal(clearInlineFormatting('<p align="center">text</p>'), 'text');
assert.equal(clearInlineFormatting("<p align='left'><b>text</b></p>"), 'text');
assert.equal(clearInlineFormatting('<p class="x" align=right>text</p>'), 'text');
assert.equal(clearInlineFormatting('<p align="justify">**text**</p>'), 'text');
assert.equal(clearInlineFormatting('<p>text</p>'), '<p>text</p>');
assert.equal(
  clearInlineFormatting('<p data-align="center">text</p>'),
  '<p data-align="center">text</p>',
);
assert.equal(clearInlineFormatting('<font color="#2DC26B">text</font>'), 'text');
assert.equal(
  clearInlineFormatting('<font color="#2DC26B"><b>text</b></font>'),
  'text',
);
assert.equal(
  clearInlineFormatting('```\n<p align="center">text</p>\n```'),
  '```\n<p align="center">text</p>\n```',
);
assert.equal(
  clearInlineFormatting('`<p align="center">text</p>`'),
  '<p align="center">text</p>',
);

const underline: InlineMarkSpec = {
  id: 'underline',
  candidates: [{ open: '<u>', close: '</u>', removeOpen: 3, removeClose: 4 }],
  insertOpen: '<u>',
  insertClose: '</u>',
};

const highlight: InlineMarkSpec = {
  id: 'highlight',
  candidates: [{ open: '==', close: '==', removeOpen: 2, removeClose: 2 }],
  insertOpen: '==',
  insertClose: '==',
};

const code: InlineMarkSpec = {
  id: 'code',
  candidates: [{ open: '`', close: '`', removeOpen: 1, removeClose: 1, forbidAdjacent: '`' }],
  insertOpen: '`',
  insertClose: '`',
};

// Toggle bold on a word under the cursor
{
  const mock = editorAt('hello world', 2);
  toggleInlineMark(asEditor(mock), bold);
  assert.equal(mock.text, '**hello** world');
  toggleInlineMark(asEditor(mock), bold);
  assert.equal(mock.text, 'hello world');
}

// Toggle italic on a selection
{
  const mock = new MockEditor('hello world');
  mock.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 5 });
  toggleInlineMark(asEditor(mock), italic);
  assert.equal(mock.text, '*hello* world');
  toggleInlineMark(asEditor(mock), italic);
  assert.equal(mock.text, 'hello world');
}

// Bold inside italic and removing bold from bold+italic
{
  const mock = editorAt('*hello*', 2);
  toggleInlineMark(asEditor(mock), bold);
  assert.equal(mock.text, '***hello***');
  toggleInlineMark(asEditor(mock), bold);
  assert.equal(mock.text, '*hello*');
}

// Italic on bold produces bold+italic, then removes italic
{
  const mock = editorAt('**hello**', 3);
  toggleInlineMark(asEditor(mock), italic);
  assert.equal(mock.text, '***hello***');
  toggleInlineMark(asEditor(mock), italic);
  assert.equal(mock.text, '**hello**');
}

// Selecting the markers themselves should still toggle correctly
{
  const mock = new MockEditor('**hello**');
  mock.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 9 });
  toggleInlineMark(asEditor(mock), italic);
  assert.equal(mock.text, '***hello***');
  toggleInlineMark(asEditor(mock), italic);
  assert.equal(mock.text, '**hello**');
}
{
  const mock = new MockEditor('***hello***');
  mock.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 11 });
  toggleInlineMark(asEditor(mock), bold);
  assert.equal(mock.text, '*hello*');
  assert.equal(mock.getSelection(), 'hello');
}
{
  const mock = new MockEditor('***hello***');
  mock.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 11 });
  toggleInlineMark(asEditor(mock), italic);
  assert.equal(mock.text, '**hello**');
  assert.equal(mock.getSelection(), 'hello');
}
{
  const mock = new MockEditor('*hello*');
  mock.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 7 });
  toggleInlineMark(asEditor(mock), bold);
  assert.equal(mock.text, '***hello***');
  toggleInlineMark(asEditor(mock), bold);
  assert.equal(mock.text, '*hello*');
}

// No-op on whitespace
{
  const mock = editorAt('hello  world', 6);
  toggleInlineMark(asEditor(mock), bold);
  assert.equal(mock.text, 'hello  world');
}

// HTML marks and inline code
{
  const mock = editorAt('hello', 2);
  toggleInlineMark(asEditor(mock), underline);
  assert.equal(mock.text, '<u>hello</u>');
  toggleInlineMark(asEditor(mock), underline);
  assert.equal(mock.text, 'hello');
}
{
  const mock = editorAt('hello', 2);
  toggleInlineMark(asEditor(mock), highlight);
  assert.equal(mock.text, '==hello==');
  toggleInlineMark(asEditor(mock), highlight);
  assert.equal(mock.text, 'hello');
}
{
  const mock = editorAt('hello', 2);
  toggleInlineMark(asEditor(mock), code);
  assert.equal(mock.text, '`hello`');
  toggleInlineMark(asEditor(mock), code);
  assert.equal(mock.text, 'hello');
}

// HTML paragraph alignment
{
  const mock = editorAt('Hello', 0);
  applyAlignment(asEditor(mock), 'center');
  assert.equal(mock.text, '<p align="center"></p>Hello');
  assert.equal(mock.cursor.ch, '<p align="center">'.length);
}
{
  const mock = new MockEditor('Hello world');
  mock.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 5 });
  applyAlignment(asEditor(mock), 'left');
  assert.equal(mock.text, '<p align="left">Hello</p> world');
  assert.equal(mock.getSelection(), 'Hello');

  applyAlignment(asEditor(mock), 'left');
  assert.equal(mock.text, 'Hello world');
  assert.equal(mock.getSelection(), 'Hello');

  applyAlignment(asEditor(mock), 'center');
  assert.equal(mock.text, '<p align="center">Hello</p> world');
  applyAlignment(asEditor(mock), 'right');
  assert.equal(mock.text, '<p align="right">Hello</p> world');
  applyAlignment(asEditor(mock), 'justify');
  assert.equal(mock.text, '<p align="justify">Hello</p> world');
}

// Whole wrapper selected: change alignment without nesting
{
  const mock = new MockEditor('<p align="center">Hello</p>');
  select(mock, 0, mock.text.length);
  applyAlignment(asEditor(mock), 'right');
  assert.equal(mock.text, '<p align="right">Hello</p>');
  assert.equal(mock.getSelection(), 'Hello');
}

// Whole wrapper selected with the same alignment: remove it
{
  const mock = new MockEditor('<p align="center">Hello</p>');
  select(mock, 0, mock.text.length);
  applyAlignment(asEditor(mock), 'center');
  assert.equal(mock.text, 'Hello');
  assert.equal(mock.getSelection(), 'Hello');
}

// Single quotes and unquoted values are recognized
{
  const mock = new MockEditor("<p align='center'>Hello</p>");
  select(mock, 0, mock.text.length);
  applyAlignment(asEditor(mock), 'left');
  assert.equal(mock.text, '<p align="left">Hello</p>');
}
{
  const mock = new MockEditor('<p align=center>Hello</p>');
  select(mock, 0, mock.text.length);
  applyAlignment(asEditor(mock), 'justify');
  assert.equal(mock.text, '<p align="justify">Hello</p>');
}

// Nested wrappers are collapsed into one
{
  const nested = '<p align="left"><p align="center">Hello</p></p>';
  const mock = new MockEditor(nested);
  select(mock, 0, nested.length);
  applyAlignment(asEditor(mock), 'right');
  assert.equal(mock.text, '<p align="right">Hello</p>');
}

// Whitespace around the selected block is preserved
{
  const wrapper = '<p align="center">Hello</p>';
  const mock = new MockEditor(`${wrapper}\nNext`);
  select(mock, 0, wrapper.length + 1);
  applyAlignment(asEditor(mock), 'left');
  assert.equal(mock.text, '<p align="left">Hello</p>\nNext');
}

// Selection with a wrapper and surrounding text is normalized before wrapping
{
  const mock = new MockEditor('A <p align="center">Hello</p> B');
  select(mock, 0, mock.text.length);
  applyAlignment(asEditor(mock), 'right');
  assert.equal(mock.text, '<p align="right">A Hello B</p>');
}

// Clear formatting removes an alignment wrapper when the inner text is selected
{
  const prefix = '<p align="center">';
  const mock = new MockEditor(`${prefix}Hello</p>`);
  select(mock, prefix.length, prefix.length + 'Hello'.length);
  clearFormattingInEditor(asEditor(mock));
  assert.equal(mock.text, 'Hello');
  assert.equal(mock.getSelection(), 'Hello');
}

// A partial inner selection must not remove the surrounding alignment
{
  const prefix = '<p align="center">';
  const mock = new MockEditor(`${prefix}Hello world</p>`);
  select(mock, prefix.length, prefix.length + 'Hello'.length);
  clearFormattingInEditor(asEditor(mock));
  assert.equal(mock.text, `${prefix}Hello world</p>`);
  assert.equal(mock.getSelection(), 'Hello');
}

// Selecting the whole wrapper removes the tags and inline formatting
{
  const html = '<p align="right"><font color="#2DC26B"><b>text</b></font></p>';
  const mock = new MockEditor(html);
  select(mock, 0, html.length);
  clearFormattingInEditor(asEditor(mock));
  assert.equal(mock.text, 'text');
  assert.equal(mock.getSelection(), 'text');
}

// Clear formatting removes the color marker from Obsidian's colored highlight
{
  const text = '==🔴Text==';
  const mock = new MockEditor(text);
  select(mock, 0, text.length);
  clearFormattingInEditor(asEditor(mock));
  assert.equal(mock.text, 'Text');
  assert.equal(mock.getSelection(), 'Text');
}

console.log('ALL FORMAT TESTS PASS');

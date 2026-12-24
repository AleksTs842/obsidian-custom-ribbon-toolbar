import assert from 'node:assert/strict';
import { applySpanStyle, currentSpanStyle } from '../src/actions/span';
import { clearInlineFormatting } from '../src/actions/format';
import { MockEditor, asEditor, select } from './editor-stub';

function editorAt(text: string, ch: number): MockEditor {
  const mock = new MockEditor(text);
  mock.cursor = { line: 0, ch };
  return mock;
}

// Font size on the word under the cursor
{
  const mock = editorAt('hello world', 2);
  assert.equal(applySpanStyle(asEditor(mock), 'font-size', '1.25em'), true);
  assert.equal(mock.text, '<span style="font-size: 1.25em">hello</span> world');
  assert.equal(mock.getSelection(), '');
}

// Font size on a selection keeps it selected
{
  const mock = new MockEditor('hello world');
  select(mock, 0, 5);
  assert.equal(applySpanStyle(asEditor(mock), 'font-size', '2em'), true);
  assert.equal(mock.text, '<span style="font-size: 2em">hello</span> world');
  assert.equal(mock.getSelection(), 'hello');
}

// Updating an existing span does not create a nested wrapper
{
  const open = '<span style="color: #C00000">';
  const mock = new MockEditor(`${open}hello</span>`);
  select(mock, open.length, open.length + 5);
  assert.equal(applySpanStyle(asEditor(mock), 'font-size', '1.25em'), true);
  assert.equal(
    mock.text,
    '<span style="color: #C00000; font-size: 1.25em">hello</span>',
  );
}

// Applying size then family reuses one span
{
  const mock = new MockEditor('hello');
  select(mock, 0, 5);
  assert.equal(applySpanStyle(asEditor(mock), 'font-size', '1.5em'), true);
  select(mock, mock.text.indexOf('hello'), mock.text.indexOf('hello') + 5);
  assert.equal(applySpanStyle(asEditor(mock), 'font-family', 'Georgia, serif'), true);
  assert.equal(
    mock.text,
    '<span style="font-size: 1.5em; font-family: Georgia, serif">hello</span>',
  );
}

// A whole selected span is updated in place
{
  const original = '<span style="font-size: 1.25em">hello</span>';
  const mock = new MockEditor(original);
  select(mock, 0, original.length);
  assert.equal(applySpanStyle(asEditor(mock), 'font-size', '2em'), true);
  assert.equal(mock.text, '<span style="font-size: 2em">hello</span>');
  assert.equal(mock.getSelection(), 'hello');
}

// Updating the size replaces the old value
{
  const open = '<span style="font-size: 1.25em">';
  const mock = new MockEditor(`${open}hello</span>`);
  select(mock, open.length, open.length + 5);
  assert.equal(applySpanStyle(asEditor(mock), 'font-size', '3em'), true);
  assert.equal(mock.text, '<span style="font-size: 3em">hello</span>');
}

// Removing the size keeps the color
{
  const open = '<span style="color: #C00000; font-size: 1.25em">';
  const mock = new MockEditor(`${open}hello</span>`);
  select(mock, open.length, open.length + 5);
  assert.equal(applySpanStyle(asEditor(mock), 'font-size', null), true);
  assert.equal(mock.text, '<span style="color: #C00000">hello</span>');
}

// Removing the family keeps the size
{
  const open = '<span style="font-size: 1.25em; font-family: Georgia, serif">';
  const mock = new MockEditor(`${open}hello</span>`);
  select(mock, open.length, open.length + 5);
  assert.equal(applySpanStyle(asEditor(mock), 'font-family', null), true);
  assert.equal(mock.text, '<span style="font-size: 1.25em">hello</span>');
}

// Removing the last property unwraps the span
{
  const open = '<span style="font-family: Georgia, serif">';
  const mock = new MockEditor(`${open}hello</span>`);
  select(mock, open.length, open.length + 5);
  assert.equal(applySpanStyle(asEditor(mock), 'font-family', null), true);
  assert.equal(mock.text, 'hello');
  assert.equal(mock.getSelection(), 'hello');
}

// Removing a property that is not present is a no-op
{
  const open = '<span style="color: #C00000">';
  const mock = new MockEditor(`${open}hello</span>`);
  select(mock, open.length, open.length + 5);
  assert.equal(applySpanStyle(asEditor(mock), 'font-size', null), false);
  assert.equal(mock.text, `${open}hello</span>`);
}

// Removing a size from a bare legacy <mark> keeps its default highlight
{
  const open = '<mark style="font-size: 1.25em">';
  const mock = new MockEditor(`${open}hello</mark>`);
  select(mock, open.length, open.length + 5);
  assert.equal(applySpanStyle(asEditor(mock), 'font-size', null), true);
  assert.equal(mock.text, '<mark>hello</mark>');
}

// Font family with spaces and fallbacks
{
  const mock = new MockEditor('hello');
  select(mock, 0, 5);
  assert.equal(
    applySpanStyle(asEditor(mock), 'font-family', 'Times New Roman, Times, serif'),
    true,
  );
  assert.equal(
    mock.text,
    '<span style="font-family: Times New Roman, Times, serif">hello</span>',
  );
}

// Multi-line lists keep their markers outside the span
{
  const mock = new MockEditor('- one\n- two');
  select(mock, 0, mock.text.length);
  assert.equal(applySpanStyle(asEditor(mock), 'font-size', '1.25em'), true);
  assert.equal(
    mock.text,
    '- <span style="font-size: 1.25em">one</span>\n- <span style="font-size: 1.25em">two</span>',
  );
}

// Code fences are left untouched
{
  const mock = new MockEditor('```\ncode\n```');
  select(mock, 0, mock.text.length);
  assert.equal(applySpanStyle(asEditor(mock), 'font-size', '1.25em'), false);
  assert.equal(mock.text, '```\ncode\n```');
}

// Text inside a table cell can be styled without touching the pipes
{
  const mock = new MockEditor('| a | b |');
  select(mock, 2, 3);
  assert.equal(applySpanStyle(asEditor(mock), 'font-size', '1.25em'), true);
  assert.equal(mock.text, '| <span style="font-size: 1.25em">a</span> | b |');
}

// A highlight stays intact and gets a span inside
{
  const mock = new MockEditor('==hello==');
  select(mock, 2, 7);
  assert.equal(applySpanStyle(asEditor(mock), 'font-size', '1.25em'), true);
  assert.equal(mock.text, '==<span style="font-size: 1.25em">hello</span>==');
}

// Current style detection
{
  const open = '<span style="font-size: 1.25em; font-family: Georgia, serif">';
  const mock = new MockEditor(`${open}hello</span>`);
  select(mock, open.length, open.length + 5);
  assert.equal(currentSpanStyle(asEditor(mock), 'font-size'), '1.25em');
  assert.equal(currentSpanStyle(asEditor(mock), 'font-family'), 'Georgia, serif');
}

// Legacy <font face> is read and replaced by the style
{
  const open = '<font face="Georgia">';
  const mock = new MockEditor(`${open}hello</font>`);
  select(mock, open.length, open.length + 5);
  assert.equal(currentSpanStyle(asEditor(mock), 'font-family'), 'Georgia');
  assert.equal(applySpanStyle(asEditor(mock), 'font-family', 'Arial, Helvetica, sans-serif'), true);
  assert.equal(
    mock.text,
    '<font style="font-family: Arial, Helvetica, sans-serif">hello</font>',
  );
}

// Removing a legacy face unwraps the now-empty font tag
{
  const open = '<font face="Georgia">';
  const mock = new MockEditor(`${open}hello</font>`);
  select(mock, open.length, open.length + 5);
  assert.equal(applySpanStyle(asEditor(mock), 'font-family', null), true);
  assert.equal(mock.text, 'hello');
}

// Clear formatting removes the generated span
{
  const mock = new MockEditor('hello');
  select(mock, 0, 5);
  applySpanStyle(asEditor(mock), 'font-size', '1.25em');
  assert.equal(clearInlineFormatting(mock.text), 'hello');
}

console.log('ALL SPAN TESTS PASS');

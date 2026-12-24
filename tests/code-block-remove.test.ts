import assert from 'node:assert/strict';
import {
  blocksInRange,
  findFencedCodeBlocks,
  unformatCodeBlocks,
} from '../src/utils/code-blocks';
import { removeCodeBlockFormatting } from '../src/actions/unformat';
import { asEditor, MockEditor } from './editor-stub';

function removeAt(text: string, line: number, ch: number): { editor: MockEditor; changed: boolean } {
  const editor = new MockEditor(text);
  editor.setCursor({ line, ch });
  const changed = removeCodeBlockFormatting(asEditor(editor));
  return { editor, changed };
}

// Basic backtick fence with info string and position mapping.
{
  const lines = ['before', '```js', 'const x = 1;', '```', 'after'];
  const blocks = findFencedCodeBlocks(lines);
  assert.deepEqual(blocks, [{
    openLine: 1,
    closeLine: 3,
    lastLine: 3,
    quoteDepth: 0,
    indent: 0,
    fenceChar: '`',
    fenceLength: 3,
    info: 'js',
  }]);

  const result = unformatCodeBlocks(lines, blocks);
  assert.equal(result.startLine, 1);
  assert.equal(result.endLine, 3);
  assert.equal(result.text, 'const x = 1;');
  assert.deepEqual(result.mapPosition(0, 2), { line: 0, ch: 2 });
  assert.deepEqual(result.mapPosition(1, 0), { line: 1, ch: 0 });
  assert.deepEqual(result.mapPosition(2, 4), { line: 1, ch: 4 });
  assert.deepEqual(result.mapPosition(3, 3), { line: 1, ch: 12 });
  assert.deepEqual(result.mapPosition(4, 2), { line: 2, ch: 2 });
}

// Tilde fence and dedent by the opening fence indentation.
{
  const lines = ['  ~~~py', '    code', '  more', '  ~~~'];
  const blocks = findFencedCodeBlocks(lines);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].fenceChar, '~');
  assert.equal(blocks[0].fenceLength, 3);
  assert.equal(blocks[0].indent, 2);
  assert.equal(blocks[0].info, 'py');

  const result = unformatCodeBlocks(lines, blocks);
  assert.equal(result.text, '  code\nmore');
  assert.deepEqual(result.mapPosition(0, 0), { line: 0, ch: 0 });
  assert.deepEqual(result.mapPosition(1, 1), { line: 0, ch: 0 });
  assert.deepEqual(result.mapPosition(1, 4), { line: 0, ch: 2 });
  assert.deepEqual(result.mapPosition(2, 4), { line: 1, ch: 2 });
  assert.deepEqual(result.mapPosition(3, 3), { line: 1, ch: 4 });
}

// Outer four-backtick fence keeps inner three-backtick fences as content.
{
  const lines = ['````md', '```js', 'inner', '```', '````'];
  const blocks = findFencedCodeBlocks(lines);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].fenceLength, 4);
  assert.equal(blocks[0].closeLine, 4);
  const result = unformatCodeBlocks(lines, blocks);
  assert.equal(result.text, '```js\ninner\n```');
}

// A shorter fence does not close a longer one.
{
  const lines = ['````', 'code', '```', 'still', '````'];
  const blocks = findFencedCodeBlocks(lines);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].closeLine, 4);
  const result = unformatCodeBlocks(lines, blocks);
  assert.equal(result.text, 'code\n```\nstill');
}

// Code block inside a callout keeps the quote prefix on content lines.
{
  const lines = [
    '> [!note]',
    '> ```js',
    '> const x = 1;',
    '> ```',
    '> tail',
  ];
  const blocks = findFencedCodeBlocks(lines);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].quoteDepth, 1);
  assert.equal(blocks[0].openLine, 1);
  assert.equal(blocks[0].closeLine, 3);

  const result = unformatCodeBlocks(lines, blocks);
  assert.equal(result.startLine, 1);
  assert.equal(result.endLine, 3);
  assert.equal(result.text, '> const x = 1;');
  assert.deepEqual(result.mapPosition(1, 0), { line: 1, ch: 2 });
  assert.deepEqual(result.mapPosition(2, 6), { line: 1, ch: 6 });
  assert.deepEqual(result.mapPosition(3, 0), { line: 1, ch: 14 });
  assert.deepEqual(result.mapPosition(4, 2), { line: 2, ch: 2 });
}

// Fence indentation inside a blockquote is removed from content indentation.
{
  const lines = ['>   ```js', '>     const x = 1;', '>   ```'];
  const blocks = findFencedCodeBlocks(lines);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].quoteDepth, 1);
  assert.equal(blocks[0].indent, 2);
  const result = unformatCodeBlocks(lines, blocks);
  assert.equal(result.text, '>   const x = 1;');
  assert.deepEqual(result.mapPosition(1, 6), { line: 0, ch: 4 });
  assert.deepEqual(result.mapPosition(1, 1), { line: 0, ch: 1 });
}

// Nested blockquote content inside a depth-1 code block is preserved.
{
  const lines = ['> ```', '> a', '> > b', '> ```'];
  const blocks = findFencedCodeBlocks(lines);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].quoteDepth, 1);
  const result = unformatCodeBlocks(lines, blocks);
  assert.equal(result.text, '> a\n> > b');
}

// Unclosed fence at the end of the document.
{
  const lines = ['a', '```', 'one', 'two'];
  const blocks = findFencedCodeBlocks(lines);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].closeLine, null);
  assert.equal(blocks[0].lastLine, 3);
  const result = unformatCodeBlocks(lines, blocks);
  assert.equal(result.text, 'one\ntwo');
  assert.deepEqual(result.mapPosition(2, 0), { line: 1, ch: 0 });
  assert.deepEqual(result.mapPosition(3, 2), { line: 2, ch: 2 });
}

// Unclosed fence inside a blockquote stops when the quote ends.
{
  const lines = ['> ```', '> one', 'plain', 'after'];
  const blocks = findFencedCodeBlocks(lines);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].quoteDepth, 1);
  assert.equal(blocks[0].closeLine, null);
  assert.equal(blocks[0].lastLine, 1);
  const result = unformatCodeBlocks(lines, blocks);
  assert.equal(result.startLine, 0);
  assert.equal(result.endLine, 1);
  assert.equal(result.text, '> one');
  assert.deepEqual(result.mapPosition(2, 0), { line: 1, ch: 0 });
  assert.deepEqual(result.mapPosition(3, 5), { line: 2, ch: 5 });
}

// Empty block removes both fence lines and maps omitted lines to the next line.
{
  const lines = ['before', '```', '```', 'after'];
  const blocks = findFencedCodeBlocks(lines);
  assert.equal(blocks.length, 1);
  const result = unformatCodeBlocks(lines, blocks);
  assert.equal(result.text, '');
  assert.equal(result.startLine, 1);
  assert.equal(result.endLine, 2);
  assert.deepEqual(result.mapPosition(1, 0), { line: 1, ch: 0 });
  assert.deepEqual(result.mapPosition(2, 0), { line: 1, ch: 0 });
  assert.deepEqual(result.mapPosition(3, 2), { line: 1, ch: 2 });
}

// Empty block at the end of the document falls back to the end of the previous line.
{
  const lines = ['before', '```', '```'];
  const blocks = findFencedCodeBlocks(lines);
  const result = unformatCodeBlocks(lines, blocks);
  assert.equal(result.text, '');
  assert.deepEqual(result.mapPosition(1, 0), { line: 0, ch: 6 });
  assert.deepEqual(result.mapPosition(2, 0), { line: 0, ch: 6 });
}

// Multiple selected blocks: untouched text between them is preserved.
{
  const lines = [
    'intro',
    '```',
    'a',
    '```',
    'middle',
    '~~~js',
    'b',
    '~~~',
    'end',
  ];
  const blocks = findFencedCodeBlocks(lines);
  assert.equal(blocks.length, 2);
  assert.equal(blocksInRange(blocks, 2, 2).length, 1);
  assert.equal(blocksInRange(blocks, 0, 0).length, 0);
  const selected = blocksInRange(blocks, 2, 6);
  assert.equal(selected.length, 2);

  const result = unformatCodeBlocks(lines, selected);
  assert.equal(result.startLine, 1);
  assert.equal(result.endLine, 7);
  assert.equal(result.text, 'a\nmiddle\nb');
  assert.deepEqual(result.mapPosition(1, 0), { line: 1, ch: 0 });
  assert.deepEqual(result.mapPosition(4, 3), { line: 2, ch: 3 });
  assert.deepEqual(result.mapPosition(5, 0), { line: 3, ch: 0 });
  assert.deepEqual(result.mapPosition(8, 0), { line: 4, ch: 0 });
}

// Unclosed fence is not started by a backtick info string containing a backtick.
{
  const lines = ['```a`b', 'not code'];
  assert.equal(findFencedCodeBlocks(lines).length, 0);
}

// --- Editor actions ---

// Cursor on a content line.
{
  const text = ['before', '```js', 'const x = 1;', '```', 'after'].join('\n');
  const { editor, changed } = removeAt(text, 2, 4);
  assert.equal(changed, true);
  assert.equal(editor.replaceCalls, 1);
  assert.equal(editor.getValue(), ['before', 'const x = 1;', 'after'].join('\n'));
  assert.deepEqual(editor.getCursor(), { line: 1, ch: 4 });
}

// Cursor on the opening and closing fence lines.
{
  const text = ['before', '```js', 'code', '```', 'after'].join('\n');
  const opening = removeAt(text, 1, 0);
  assert.equal(opening.changed, true);
  assert.equal(opening.editor.getValue(), ['before', 'code', 'after'].join('\n'));
  assert.deepEqual(opening.editor.getCursor(), { line: 1, ch: 0 });

  const closing = removeAt(text, 3, 0);
  assert.equal(closing.changed, true);
  assert.equal(closing.editor.getValue(), ['before', 'code', 'after'].join('\n'));
  assert.deepEqual(closing.editor.getCursor(), { line: 1, ch: 4 });
}

// Cursor in a callout code block keeps the callout and maps to the content start.
{
  const text = [
    '> [!note]',
    '> ```js',
    '> const x = 1;',
    '> ```',
    '> tail',
  ].join('\n');
  const opening = removeAt(text, 1, 0);
  assert.equal(opening.changed, true);
  assert.equal(opening.editor.getValue(), [
    '> [!note]',
    '> const x = 1;',
    '> tail',
  ].join('\n'));
  assert.deepEqual(opening.editor.getCursor(), { line: 1, ch: 2 });

  const body = removeAt(text, 2, 8);
  assert.equal(body.changed, true);
  assert.equal(body.editor.getValue(), [
    '> [!note]',
    '> const x = 1;',
    '> tail',
  ].join('\n'));
  assert.deepEqual(body.editor.getCursor(), { line: 1, ch: 8 });
}

// Selection spanning the whole document stays selected after conversion.
{
  const text = ['before', '```', 'code', '```', 'after'].join('\n');
  const editor = new MockEditor(text);
  editor.setSelection({ line: 0, ch: 0 }, { line: 4, ch: 5 });
  const changed = removeCodeBlockFormatting(asEditor(editor));
  assert.equal(changed, true);
  assert.equal(editor.replaceCalls, 1);
  assert.equal(editor.getValue(), ['before', 'code', 'after'].join('\n'));
  assert.deepEqual(editor.getCursor('from'), { line: 0, ch: 0 });
  assert.deepEqual(editor.getCursor('to'), { line: 2, ch: 5 });
  assert.equal(editor.getSelection(), ['before', 'code', 'after'].join('\n'));
}

// Selection ending at column 0 of the next line still includes the code block.
{
  const text = ['```', 'code', '```', 'after'].join('\n');
  const editor = new MockEditor(text);
  editor.setSelection({ line: 0, ch: 0 }, { line: 3, ch: 0 });
  const changed = removeCodeBlockFormatting(asEditor(editor));
  assert.equal(changed, true);
  assert.equal(editor.getValue(), 'code\nafter');
  assert.deepEqual(editor.getCursor('from'), { line: 0, ch: 0 });
  assert.deepEqual(editor.getCursor('to'), { line: 1, ch: 0 });
}

// Selection spanning multiple blocks converts all intersected blocks.
{
  const text = [
    'intro',
    '```',
    'a',
    '```',
    'middle',
    '~~~js',
    'b',
    '~~~',
    'end',
  ].join('\n');
  const editor = new MockEditor(text);
  editor.setSelection({ line: 2, ch: 0 }, { line: 6, ch: 0 });
  const changed = removeCodeBlockFormatting(asEditor(editor));
  assert.equal(changed, true);
  assert.equal(editor.replaceCalls, 1);
  assert.equal(editor.getValue(), ['intro', 'a', 'middle', 'b', 'end'].join('\n'));
  assert.deepEqual(editor.getCursor('from'), { line: 1, ch: 0 });
  assert.deepEqual(editor.getCursor('to'), { line: 3, ch: 0 });
}

// Cursor outside any code block leaves the document unchanged.
{
  const text = ['plain', '```', 'code', '```', 'tail'].join('\n');
  const outside = removeAt(text, 0, 2);
  assert.equal(outside.changed, false);
  assert.equal(outside.editor.replaceCalls, 0);
  assert.equal(outside.editor.getValue(), text);
  assert.deepEqual(outside.editor.getCursor(), { line: 0, ch: 2 });

  const after = removeAt(text, 4, 1);
  assert.equal(after.changed, false);
  assert.equal(after.editor.replaceCalls, 0);
}

// Empty code block is removed completely.
{
  const text = ['before', '```', '```', 'after'].join('\n');
  const { editor, changed } = removeAt(text, 1, 0);
  assert.equal(changed, true);
  assert.equal(editor.getValue(), ['before', 'after'].join('\n'));
  assert.deepEqual(editor.getCursor(), { line: 1, ch: 0 });
}

// Empty code block at the end of the document.
{
  const text = ['before', '```', '```'].join('\n');
  const { editor, changed } = removeAt(text, 2, 0);
  assert.equal(changed, true);
  assert.equal(editor.getValue(), 'before');
  assert.deepEqual(editor.getCursor(), { line: 0, ch: 6 });
}

console.log('ALL CODE BLOCK REMOVE TESTS PASS');

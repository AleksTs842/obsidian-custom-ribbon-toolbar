import assert from 'node:assert/strict';
import type { EditorPosition } from 'obsidian';
import { findLinkAtCursor, findLinkAtPosition, type ParsedLink } from '../src/utils/link-at-cursor';
import { asEditor, MockEditor } from './editor-stub';

function linkAt(text: string, position: EditorPosition): ParsedLink | null {
  const mock = new MockEditor(text);
  const editor = asEditor(mock);
  const before = mock.text;
  const link = findLinkAtPosition(editor, position);
  assert.equal(mock.text, before, 'finding a link must not change the document');
  if (link) {
    assert.equal(editor.getRange(link.from, link.to), link.raw);
    assert.equal(link.from.line, position.line);
    assert.equal(link.to.line, position.line);
  }
  return link;
}

function linkInLine(line: string, ch: number, lineNumber = 0, fullText = line): ParsedLink | null {
  return linkAt(fullText, { line: lineNumber, ch });
}

function expectLink(
  line: string,
  offset: number,
  expected: Partial<ParsedLink> & { markdown?: Partial<NonNullable<ParsedLink['markdown']>> } = {},
): ParsedLink {
  const link = linkInLine(line, offset);
  assert.ok(link, `expected a link at offset ${offset} in ${JSON.stringify(line)}`);
  for (const [key, value] of Object.entries(expected)) {
    if (key === 'markdown' && value) {
      for (const [field, fieldValue] of Object.entries(value)) {
        assert.equal(
          (link.markdown as unknown as Record<string, unknown>)[field],
          fieldValue,
          `${line}: markdown.${field}`,
        );
      }
    } else {
      assert.deepEqual((link as unknown as Record<string, unknown>)[key], value, `${line}: ${key}`);
    }
  }
  return link;
}

// Wiki links
expectLink('[[Note]]', 2, {
  kind: 'wiki', target: 'Note', text: '', hasAlias: false, inTable: false,
});
assert.equal(expectLink('[[Note]]', 2).heading, undefined);
assert.equal(expectLink('[[Note]]', 2).raw, '[[Note]]');
expectLink('[[Note|Alias]]', 3, {
  kind: 'wiki', target: 'Note', text: 'Alias', hasAlias: true,
});
expectLink('[[Note#Heading]]', 3, {
  kind: 'wiki', target: 'Note', heading: 'Heading', text: '', hasAlias: false,
});
expectLink('[[Note#Heading|Alias]]', 3, {
  kind: 'wiki', target: 'Note', heading: 'Heading', text: 'Alias', hasAlias: true,
});
expectLink('[[#Heading]]', 3, {
  kind: 'wiki', target: '', heading: 'Heading', text: '', hasAlias: false,
});
expectLink('[[#Heading|Alias]]', 3, {
  kind: 'wiki', target: '', heading: 'Heading', text: 'Alias', hasAlias: true,
});
expectLink('[[Папка/Заметка#Раздел|Название]]', 4, {
  kind: 'wiki', target: 'Папка/Заметка', heading: 'Раздел', text: 'Название', hasAlias: true,
});
expectLink('| [[Note\\|Alias]] |', 4, {
  kind: 'wiki', target: 'Note', text: 'Alias', hasAlias: true, inTable: true,
});
expectLink('[[Note\\|Alias]]', 4, {
  kind: 'wiki', inTable: false,
});

// Markdown links
expectLink('[Text](Note.md)', 1, {
  kind: 'markdown-internal', target: 'Note.md', text: 'Text',
  markdown: {
    labelFrom: 1, labelTo: 5, destinationFrom: 7, destinationTo: 14,
    titleRaw: '', angleWrapped: false,
  },
});
assert.equal(expectLink('[Text](Note.md)', 1).heading, undefined);
expectLink('[Text](Folder/My%20Note.md)', 1, {
  kind: 'markdown-internal', target: 'Folder/My Note.md', text: 'Text',
});
expectLink('[Text](Note.md#Heading)', 1, {
  kind: 'markdown-internal', target: 'Note.md', heading: 'Heading', text: 'Text',
});
expectLink('[Text](#Heading)', 1, {
  kind: 'markdown-internal', target: '', heading: 'Heading', text: 'Text',
});
expectLink('[Text](https://example.com)', 1, {
  kind: 'external', target: 'https://example.com', text: 'Text',
});
assert.equal(expectLink('[Text](https://example.com)', 1).heading, undefined);
expectLink('[Text](https://example.com#section)', 1, {
  kind: 'external', target: 'https://example.com#section', text: 'Text',
});
expectLink('[Text](https://example.com "Title")', 1, {
  kind: 'external', target: 'https://example.com', text: 'Text',
  markdown: { titleRaw: ' "Title"', destinationFrom: 7, destinationTo: 26 },
});
expectLink('[Text](https://en.wikipedia.org/wiki/Foo_(bar))', 1, {
  kind: 'external', target: 'https://en.wikipedia.org/wiki/Foo_(bar)', text: 'Text',
});
expectLink('[Text](<Folder/My Note.md>)', 1, {
  kind: 'markdown-internal', target: 'Folder/My Note.md', text: 'Text',
  markdown: { destinationFrom: 8, destinationTo: 25, angleWrapped: true, titleRaw: '' },
});
expectLink('[Text](../Folder/Note.md)', 1, {
  kind: 'markdown-internal', target: '../Folder/Note.md', text: 'Text',
});
expectLink('[Text](Note.md#Part%201 "Title")', 1, {
  kind: 'markdown-internal', target: 'Note.md', heading: 'Part 1', text: 'Text',
  markdown: { titleRaw: ' "Title"' },
});
expectLink('[Text](Bad%ZZ.md)', 1, {
  kind: 'markdown-internal', target: 'Bad%ZZ.md', text: 'Text',
});
expectLink('[Text](Note\\#Part.md)', 1, {
  kind: 'markdown-internal', target: 'Note#Part.md', text: 'Text',
});

// Autolinks
expectLink('<https://example.com>', 2, {
  kind: 'autolink', target: 'https://example.com', text: '',
});
assert.equal(expectLink('<https://example.com>', 2).raw, '<https://example.com>');
expectLink('<http://example.com/path?q=1#fragment>', 2, {
  kind: 'autolink', target: 'http://example.com/path?q=1#fragment', text: '',
});

// Protected constructs
for (const text of [
  '![alt](image.png)',
  '![[image.png]]',
  '![[image.png|200]]',
  '`[[Note]]`',
  '`[Text](url)`',
  '\\[[Escaped]]',
  '\\[Escaped](url)',
  '\\<https://example.com>',
  '[[open',
  '[Text](a(b)',
  '[Text](unclosed',
  '[Text](url "unterminated)',
  'prefix ![alt [[link]]](<https://example.com>) suffix',
]) {
  for (let ch = 0; ch <= text.length; ch += 1) {
    assert.equal(linkInLine(text, ch), null, `protected at ${ch}: ${text}`);
  }
}

const multiCode = '`code\n[[Link]] [text](url)\nend`';
assert.equal(linkInLine('[[Link]] [text](url)', 2, 1, multiCode), null);

const fenced = '```md\n[[Link]]\n[Text](url)\n```';
assert.equal(linkInLine('[[Link]]', 2, 1, fenced), null);
assert.equal(linkInLine('[Text](url)', 2, 2, fenced), null);

const quotedFence = '> ```\n> [[Note]]\n> ```';
assert.equal(linkInLine('> [[Note]]', 4, 1, quotedFence), null);

const imageCaption = '![caption [[Note]]](image.png)';
assert.equal(linkInLine(imageCaption, imageCaption.indexOf('[[Note]]') + 2), null);
assert.equal(linkInLine(imageCaption, 2), null);

// Coordinates and boundaries
assert.equal(linkInLine('', 0), null);
assert.equal(linkInLine('plain text', 4), null);
assert.equal(linkInLine('text [[Note]]', 4), null);
assert.equal(linkInLine('[[Note]]', 0)?.raw, '[[Note]]');
assert.equal(linkInLine('[[Note]]', 7)?.raw, '[[Note]]');
assert.equal(linkInLine('[[Note]]', 8)?.raw, '[[Note]]');
assert.equal(linkInLine('[[Note]]', 9), null);
assert.equal(linkInLine('[Text](url)', 2)?.raw, '[Text](url)');
assert.equal(linkInLine('[Text](url)', 7)?.raw, '[Text](url)');
assert.equal(linkInLine('[Text](url)', 11)?.raw, '[Text](url)');
assert.equal(linkInLine('[Text](url)', 12), null);
assert.equal(linkInLine('[[A]][[B]]', 0)?.raw, '[[A]]');
assert.equal(linkInLine('[[A]][[B]]', 4)?.raw, '[[A]]');
assert.equal(linkInLine('[[A]][[B]]', 5)?.raw, '[[B]]');
assert.equal(linkInLine('[[A]][[B]]', 9)?.raw, '[[B]]');
assert.equal(linkInLine('[[A]][[B]]', 10)?.raw, '[[B]]');

const several = 'A [[One]] and [Two](Two.md) and <https://three.example>';
const onePos = several.indexOf('[[One]]');
const twoPos = several.indexOf('[Two]');
const threePos = several.indexOf('<https');
assert.equal(linkInLine(several, onePos)?.raw, '[[One]]');
assert.equal(linkInLine(several, onePos + 3)?.raw, '[[One]]');
assert.equal(linkInLine(several, twoPos)?.raw, '[Two](Two.md)');
assert.equal(linkInLine(several, twoPos + 9)?.raw, '[Two](Two.md)');
assert.equal(linkInLine(several, threePos)?.raw, '<https://three.example>');
assert.equal(linkInLine(several, 0), null);

const unicode = '😀 привет [[Заметка]]';
const unicodePos = unicode.indexOf('[[');
assert.equal(linkInLine(unicode, unicodePos + 2)?.target, 'Заметка');
assert.equal(linkInLine(unicode, unicodePos - 1), null);

const selectionMock = new MockEditor('text [[Note]]');
const selectionEditor = asEditor(selectionMock);
selectionMock.select(6, 8);
assert.equal(findLinkAtPosition(selectionEditor, { line: 0, ch: 8 }), null);
assert.equal(findLinkAtCursor(selectionEditor), null);

const cursorMock = new MockEditor('text [[Note]]');
const cursorEditor = asEditor(cursorMock);
cursorMock.setCursor({ line: 0, ch: 8 });
const foundAtCursor = findLinkAtCursor(cursorEditor);
assert.equal(foundAtCursor?.raw, '[[Note]]');
assert.deepEqual(cursorMock.cursor, { line: 0, ch: 8 });
assert.equal(cursorMock.selection, null);
assert.equal(cursorMock.replaceCalls, 0);

assert.equal(linkInLine('[[Note]]', -1), null);
assert.equal(linkAt('[[Note]]', { line: 0, ch: 20 }), null);
assert.equal(linkAt('[[Note]]', { line: -1, ch: 0 }), null);
assert.equal(linkAt('[[Note]]', { line: 1, ch: 0 }), null);
assert.equal(linkAt('[[Note]]', { line: 0.5, ch: 1 }), null);
assert.equal(linkAt('[[Note]]', { line: 0, ch: 1.5 }), null);

console.log('ALL LINK AT CURSOR TESTS PASS');

import assert from 'node:assert/strict';
import { addIcon, removeIcon } from 'obsidian';
import { builtinCommandName, builtinLabel, getBuiltin } from '../src/actions/builtin';
import { cleanEditorLinks } from '../src/actions/link-cleanup';
import { createDefaultConfig } from '../src/config/defaults';
import { normalizeData } from '../src/config/store';
import { setLanguage } from '../src/i18n';
import { refreshIconCache, resolveIconName } from '../src/utils/dom';
import { deleteLinks, unlinkText } from '../src/utils/link-cleanup';
import { asEditor, MockEditor } from './editor-stub';

for (const [syntax, label] of [
  ['[[Target]]', 'Target'], ['[[Target|Alias]]', 'Alias'], ['[[Target#Section|Alias]]', 'Alias'],
  ['[[Target#Section]]', 'Target'], ['[[#Section]]', 'Section'], ['[[#Section|Caption]]', 'Caption'],
  ['[[Папка/Заметка#Раздел]]', 'Папка/Заметка'], ['[[Note\\|Alias]]', 'Alias'],
  ['[Text](url)', 'Text'], ['[Text](url "a title (with parentheses)")', 'Text'],
  ['[Text](https://en.wikipedia.org/wiki/Foo_(bar))', 'Text'],
  ['[a [nested] label](a(b(c))d "x)y")', 'a [nested] label'],
  ['[**Bold**](<folder/My note.md>)', '**Bold**'], ['[empty]()', 'empty'],
  ['<https://example.com>', 'https://example.com'], ['<http://example.com/a_(b)>', 'http://example.com/a_(b)'],
]) {
  assert.equal(unlinkText(syntax), label, syntax);
  assert.equal(deleteLinks(syntax), '', syntax);
}

for (const original of [
  '![alt](url)', '![alt](image_(1).png "[[Title]]")', '![[file]]', '![[file|alias]]',
  '![alt [[link]]](<https://example.com>)', '![[file|<https://example.com>]]',
  '`[Text](url) [[Link]] <https://example.com>`', '``a ` [[Link]] ` b``',
  'prefix `code\n[[Link]] [text](url)\nend` suffix',
  '```md\n[[Link]]\n[Text](url)\n```', '~~~\n[[Link]]\n~~~', '> ```\n> [[Note]]\n> ```',
  '```\n[[Link]]', 'https://example.com', '[Text][ref]\n[ref]: https://example.com',
  '\\[[Escaped]] \\[Escaped](url) \\<https://example.com>', '[[open', '[Text](a(b)',
  'original  spacing    here\n   indent\n',
]) {
  assert.equal(unlinkText(original), original);
  assert.equal(deleteLinks(original), original);
}

assert.equal(unlinkText('[[A]][B](url)[[C]]<https://example.com>'), 'ABChttps://example.com');
assert.equal(unlinkText('[[A]] `[[B]]` ![[C]] [D](url)'), 'A `[[B]]` ![[C]] D');
assert.equal(deleteLinks('текст [[ссылка]] текст'), 'текст текст');
assert.equal(deleteLinks('a [[A]] [B](url) <https://c> b  c'), 'a b  c');
assert.equal(deleteLinks('    - a [[A]] b\r\n\t- [[B]] c\n\n[[C]]\n'), '    - a b\r\n\t- c\n\n\n');
assert.equal(deleteLinks('  [[A]] text  \n[[B]] text'), '  text  \ntext');
assert.equal(deleteLinks('a [[A]] `x  y` [B](url) ![[C]]'), 'a `x  y` ![[C]]');
assert.equal(deleteLinks('[![alt](img)](url) [see `code`](url) [[A|`code`]]'), '[![alt](img)](url) [see `code`](url) [[A|`code`]]');
assert.equal(unlinkText('[![alt](img)](url) [see `code`](url)'), '![alt](img) see `code`');
for (const fragment of [' [[A]]', '[[A]] ']) {
  const mock = new MockEditor('a [[A]] b');
  const start = mock.text.indexOf(fragment);
  mock.select(start, start + fragment.length);
  cleanEditorLinks(asEditor(mock), 'delete');
  assert.equal(mock.text, 'a b');
}
assert.equal(unlinkText('before\n```js\n[[A]]\n```\nafter [[B]]'), 'before\n```js\n[[A]]\n```\nafter B');
assert.equal(unlinkText('```\r\n[[A]]\r\n```\r\n[[B]]'), '```\r\n[[A]]\r\n```\r\nB');
assert.equal(unlinkText('`unclosed\n\n[[A]] `end`'), '`unclosed\n\nA `end`');

for (const mode of ['unlink', 'delete'] as const) {
  const line = new MockEditor('[[Before]]\nA [[Note|alias]] B\n[[After]]');
  line.setCursor({ line: 1, ch: 7 });
  cleanEditorLinks(asEditor(line), mode);
  assert.equal(line.text, `[[Before]]\n${mode === 'unlink' ? 'A alias B' : 'A B'}\n[[After]]`);
  assert.equal(line.replaceCalls, 1);

  const selection = new MockEditor('[[Before]] a [[A]] b\n[B](url) [[After]]');
  selection.select(selection.text.indexOf('a '), selection.text.indexOf(' [[After]]'));
  cleanEditorLinks(asEditor(selection), mode);
  assert.equal(selection.text, `[[Before]] ${mode === 'unlink' ? 'a A b\nB' : 'a b\n'} [[After]]`);
  assert.equal(selection.replaceCalls, 1);
  assert.equal(selection.selection, null, 'selection is replaced with replaceSelection');

  for (const text of ['```\n[[x]]\n```', 'prefix `[[x]]`', 'prefix `a\n[[x]]\nb`', '![[x]]', '![alt [[x]]](pic)', '[label](url "[[x]]")']) {
    const mock = new MockEditor(text);
    const start = text.indexOf('[[x]]');
    mock.select(start, start + 5);
    cleanEditorLinks(asEditor(mock), mode);
    assert.equal(mock.replaceCalls, 0, text);
    mock.setCursor(mock.offsetToPos(start));
    cleanEditorLinks(asEditor(mock), mode);
    if (!text.startsWith('[label]')) assert.equal(mock.replaceCalls, 0, text);
  }
  const partial = new MockEditor('[[partial]] [edit](url) [[partial]]');
  partial.select(1, partial.text.length - 1);
  cleanEditorLinks(asEditor(partial), mode);
  assert.equal(partial.text, `[[partial]] ${mode === 'unlink' ? 'edit ' : ''}[[partial]]`);
  for (const language of ['en', 'ru'] as const) {
    setLanguage(language);
    const action = getBuiltin(mode === 'unlink' ? 'unlink' : 'delete-links')!;
    assert.equal(action.commandPalette, true);
    assert.equal(builtinCommandName(action), builtinLabel(action));
  }
}

assert.equal(resolveIconName('link-2-off'), 'trash-2');
addIcon('lucide-link-2-off', '');
refreshIconCache();
assert.equal(resolveIconName('link-2-off'), 'link-2-off');
removeIcon('lucide-link-2-off');
refreshIconCache();

// Migrate a customized menu only from its original location; respect removals and moves.
for (const location of ['original', 'moved', 'deleted', 'duplicate', 'no-tools']) {
  const data = createDefaultConfig();
  delete data.linkToolsAdded;
  const tools = data.tabs.find(tab => tab.id === 'utilities')!;
  const [menu, unlink] = tools.groups.pop()!.buttons;
  menu.label = 'Custom menu';
  menu.hidden = true;
  menu.menuItems!.reverse();
  if (location === 'original' || location === 'duplicate') tools.groups.at(-1)!.buttons.push(menu);
  if (location === 'moved') tools.groups[0].buttons.push(menu);
  if (location === 'duplicate') tools.groups[0].buttons.push(unlink);
  if (location === 'no-tools') data.tabs = data.tabs.filter(tab => tab !== tools);
  const migrated = normalizeData(data);
  assert.equal(migrated.repaired, false);
  assert.equal(migrated.changed, true);
  assert.equal(normalizeData(migrated.data).changed, false);
  const groups = migrated.data.tabs.find(tab => tab.id === 'utilities')?.groups;
  if (location === 'no-tools') {
    assert.equal(groups, undefined);
    continue;
  }
  const links = groups!.find(group => group.id === 'utilities.links')!;
  const all = groups!.flatMap(group => group.buttons);
  assert.equal(all.filter(button => button.builtinId === 'unlink').length, 1);
  assert.equal(all.filter(button => button.builtinId === 'delete-links').length, 1);
  assert.equal(all.filter(button => button.id === menu.id).length, location === 'deleted' ? 0 : 1);
  if (location === 'moved') assert.deepEqual(groups![0].buttons.at(-1), menu);
  if (location === 'original') assert.deepEqual(links.buttons[0], menu);
  links.buttons = [];
  assert.equal(normalizeData(migrated.data).data.tabs.find(tab => tab.id === 'utilities')!
    .groups.find(group => group.id === 'utilities.links')!.buttons.length, 0);
}
console.log('ALL LINK CLEANUP TESTS PASS');

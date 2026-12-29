import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { Menu, Notice, TFile, TFolder } from 'obsidian';
import type { CachedMetadata, MarkdownView } from 'obsidian';
import {
  addLinkContextMenuItems,
  applySingleLinkAction,
  getLinkDeletionRange,
} from '../src/actions/link-context-menu';
import { setLanguage, t } from '../src/i18n';
import { findLinkAtCursor } from '../src/utils/link-at-cursor';
import { resolveIconName } from '../src/utils/dom';
import { actionFixture } from './action-context';
import { MockEditor } from './editor-stub';
import { installDomFactories } from './obsidian-dom';
import { closePluginModals } from '../src/modals/lifecycle';

const dom = new JSDOM('<!doctype html><html><body></body></html>');
const win = dom.window as unknown as Window & typeof globalThis;
Object.assign(globalThis, { window: win, document: win.document });
installDomFactories(win);
win.HTMLElement.prototype.addClass = function (...names: string[]): void { this.classList.add(...names); };
win.HTMLElement.prototype.setText = function (text: string): void { this.textContent = text; };
win.HTMLElement.prototype.scrollIntoView = function (): void {};

function addFile(
  f: ReturnType<typeof fixture>,
  path: string,
  fileHeadings: Array<{ heading: string; level: number }> = [],
): TFile {
  const slash = path.lastIndexOf('/');
  const name = slash >= 0 ? path.slice(slash + 1) : path;
  const file = Object.assign(new TFile(), {
    path,
    basename: name.replace(/\.md$/iu, ''),
    parent: Object.assign(new TFolder(), { path: slash >= 0 ? path.slice(0, slash) : '/' }),
  });
  f.files.set(path, file);
  if (fileHeadings.length) f.headings.set(file, fileHeadings);
  return file;
}

function fixture(text = '', ch?: number) {
  const editor = new MockEditor(text);
  const base = actionFixture(editor);
  base.file.basename = 'note';
  const target = Object.assign(new TFile(), {
    path: 'Folder/Other note.md', basename: 'Other note',
    parent: Object.assign(new TFolder(), { path: 'Folder' }),
  });
  base.files.set(target.path, target);
  const headings = new Map<TFile, Array<{ heading: string; level: number }>>([
    [base.file, [{ heading: 'Intro', level: 1 }]],
    [target, [{ heading: 'Target section', level: 2 }]],
  ]);
  base.ctx.app.vault.getMarkdownFiles = () => [...base.files.values()];
  const getFirstLinkpathDest = (linkpath: string, sourcePath: string): TFile | null => {
    const normalized = linkpath.replace(/\\/gu, '/').replace(/^\/+/u, '');
    if (!normalized) return null;
    const withoutExt = normalized.replace(/\.md$/iu, '').toLowerCase();
    const entries = [...base.files.values()];
    const pathKey = (file: TFile): string =>
      file.path.replace(/\.md$/iu, '').toLowerCase().replace(/^\/+/u, '');
    const exact = entries.find(file => pathKey(file) === withoutExt);
    if (exact) return exact;
    const slash = sourcePath.lastIndexOf('/');
    if (slash >= 0) {
      const folder = sourcePath.slice(0, slash).toLowerCase();
      const relative = entries.find(file => pathKey(file) === `${folder}/${withoutExt}`);
      if (relative) return relative;
    }
    return entries.find(file => pathKey(file).endsWith(`/${withoutExt}`)) ?? null;
  };
  base.ctx.app.metadataCache = {
    getFileCache: (file: TFile) => ({ headings: headings.get(file) ?? [] }) as CachedMetadata,
    fileToLinktext: (file: TFile) => file.path.replace(/\.md$/, ''),
    getFirstLinkpathDest,
  } as never;
  base.plugin.refreshActiveStates = () => {};
  const position = ch ?? (text ? Math.max(0, text.search(/[[<]/u)) + 1 : 0);
  editor.setCursor({ line: 0, ch: position });
  return { ...base, editor, target, headings, position };
}

function addMenu(f: ReturnType<typeof fixture>, editor = f.ctx.editor!, view = f.view as MarkdownView) {
  const menu = new Menu();
  addLinkContextMenuItems(f.plugin, menu, editor, view);
  return menu;
}

function control<T extends HTMLElement = HTMLInputElement>(root: HTMLElement, name: string): T {
  const result = root.querySelector<T>(`[id$="-${name}"]`);
  assert.ok(result, name);
  return result;
}

function input(element: HTMLInputElement, value: string): void {
  element.value = value;
  element.dispatchEvent(new win.Event('input', { bubbles: true }));
}

function expectItems(menu: Menu, count: number, separators = count ? 1 : 0): void {
  assert.equal(menu.items.length, count);
  assert.equal(menu.separators, separators);
}

async function main(): Promise<void> {
  setLanguage('en');

  // Group A: menu visibility for all supported link kinds.
  const visibilityCases: Array<[string, string, number]> = [
    ['wiki', 'До [[Note]] после', 3],
    ['internal markdown', 'До [Text](Note.md) после', 3],
    ['external markdown', 'До [Text](https://example.com) после', 3],
    ['autolink', 'До <https://example.com> после', 3],
    ['plain text', 'обычный текст', 0],
    ['image', 'До ![alt](image.png) после', 0],
    ['wiki embed', 'До ![[image.png|200]] после', 0],
    ['inline code', 'До `[[Note]]` после', 0],
  ];
  for (const [name, text, count] of visibilityCases) {
    const f = fixture(text, text.indexOf('[') >= 0 ? text.indexOf('[') + 1 : text.indexOf('<') + 2);
    if (name === 'plain text') f.editor.setCursor({ line: 0, ch: 3 });
    const menu = addMenu(f);
    expectItems(menu, count);
  }
  {
    const text = '```\n[[Note]]\n```';
    const f = fixture(text, 2);
    f.editor.setCursor({ line: 1, ch: 2 });
    expectItems(addMenu(f), 0);
  }
  {
    const text = 'Текст [[Note]] после';
    const f = fixture(text, text.indexOf('[[Note]]') + 3);
    f.editor.select(text.indexOf('[[Note]]') + 1, text.indexOf('[[Note]]') + 4);
    expectItems(addMenu(f), 0);
  }
  {
    const text = 'Текст [[Note]] после';
    const f = fixture(text, text.indexOf('[[Note]]') + 3);
    f.plugin.settings.showLinkContextMenu = false;
    expectItems(addMenu(f), 0);
  }
  {
    const text = 'Текст [[Note]] после';
    const f = fixture(text, text.indexOf('[[Note]]') + 3);
    f.view.getMode = () => 'preview';
    expectItems(addMenu(f), 0);
  }
  {
    const text = 'Текст [[Note]] после';
    const f = fixture(text, text.indexOf('[[Note]]') + 3);
    f.plugin.onunload();
    expectItems(addMenu(f), 0);
  }
  {
    const text = 'Текст [[Note]] после';
    const f = fixture(text, text.indexOf('[[Note]]') + 3);
    const menu = new Menu();
    menu.addItem(item => item.setTitle('Existing'));
    addLinkContextMenuItems(f.plugin, menu, f.ctx.editor!, f.view as MarkdownView);
    assert.equal(menu.items.length, 4);
    assert.equal(menu.items[0].title, 'Existing');
    assert.equal(menu.separators, 1);
  }

  // Group B: localization, icons and separator count.
  for (const language of ['ru', 'en'] as const) {
    setLanguage(language);
    const text = 'Текст [[Note]] после';
    const f = fixture(text, text.indexOf('[[Note]]') + 3);
    const menu = addMenu(f);
    expectItems(menu, 3, 1);
    const expectedTitles = language === 'ru'
      ? ['Редактировать ссылку (диалог)', 'Снять ссылку', 'Удалить ссылку']
      : ['Edit link (dialog)', 'Unlink', 'Delete link'];
    assert.deepEqual(menu.items.map(item => item.title), expectedTitles);
    assert.deepEqual(
      menu.items.map(item => item.title),
      [t('linkContext.edit'), t('linkContext.unlink'), t('linkContext.delete')],
    );
    assert.equal(menu.items[0].icon, 'pencil');
    assert.equal(menu.items[1].icon, 'unlink');
    assert.equal(menu.items[2].icon, resolveIconName('link-2-off'));
    assert.ok(menu.items[2].icon === 'link-2-off' || menu.items[2].icon === 'trash-2');
  }
  setLanguage('en');

  // Group C: unlinking one link preserves its display text and other links.
  {
    const text = 'До [[First|Первый]] и [[Second|Второй]] после';
    const f = fixture(text, text.indexOf('[[First') + 3);
    const menu = addMenu(f);
    f.editor.setCursor({ line: 0, ch: text.indexOf('[[Second') + 3 });
    menu.items[1].click?.();
    assert.equal(f.editor.text, 'До Первый и [[Second|Второй]] после');
    assert.equal(f.editor.replaceCalls, 1);
  }

  // Group D: deleting one link removes only that link and one separator space when appropriate.
  {
    const text = 'До [[First]] и [[Second]] после';
    const f = fixture(text, text.indexOf('[[First') + 3);
    const menu = addMenu(f);
    menu.items[2].click?.();
    assert.equal(f.editor.text, 'До и [[Second]] после');
    assert.equal(f.editor.replaceCalls, 1);
  }
  {
    const cases: Array<[string, number, string]> = [
      ['[[Note]]', 2, ''],
      ['[[Note]] text', 2, ' text'],
      ['text [[Note]]', 6, 'text '],
      ['text [[Note]].', 6, 'text .'],
      ['text [[Note]], next', 6, 'text , next'],
      ['([[Note]])', 3, '()'],
      ['    - [[Note]] пункт', 8, '    - пункт'],
      ['A [[One]] и [[Two]] B', 4, 'A и [[Two]] B'],
      ['A [[One]] и [[Two]] B', 15, 'A [[One]] и B'],
      ['a  b [[Note]] c  d', 8, 'a  b c  d'],
    ];
    for (const [text, ch, expected] of cases) {
      const f = fixture(text, ch);
      const link = findLinkAtCursor(f.editor);
      assert.ok(link, text);
      const replacement = getLinkDeletionRange(text, link);
      assert.equal(replacement.text, '');
      const replacementText = text.slice(0, replacement.from.ch) + text.slice(replacement.to.ch);
      assert.equal(replacementText, expected, text);
      f.editor.select(0, 0);
      f.editor.setCursor({ line: 0, ch });
      const menu = addMenu(f);
      menu.items[2].click?.();
      assert.equal(f.editor.text, expected, text);
      assert.equal(f.editor.replaceCalls, 1, text);
    }
  }

  // Group E: editing opens the inserted link dialog and changes only one link.
  {
    const text = 'До [[First|Первый]] и [[Second|Второй]] после';
    const f = fixture(text, text.indexOf('[[First') + 3);
    addFile(f, 'First.md', [{ heading: 'Section', level: 1 }]);
    const menu = addMenu(f);
    menu.items[0].click?.();
    const root = document.querySelector<HTMLElement>('.crt-insert-link-modal');
    assert.ok(root);
    assert.equal(root.firstElementChild?.textContent, t('insertLink.editTitle'));
    assert.equal(control<HTMLSelectElement>(root, 'format').value, 'wiki');
    assert.equal(control(root, 'text').value, 'Первый');
    assert.equal(root.querySelector<HTMLElement>('.crt-insert-link-item.is-selected')?.title, 'First.md');
    input(control(root, 'text'), 'Новый');
    root.querySelector<HTMLButtonElement>('.mod-cta')!.click();
    assert.equal(f.editor.text, 'До [[First|Новый]] и [[Second|Второй]] после');
    assert.equal(f.editor.replaceCalls, 1);
  }
  {
    const text = 'До [[First|Первый]] и [[Second|Второй]] после';
    const f = fixture(text, text.indexOf('[[First') + 3);
    addFile(f, 'First.md', [{ heading: 'Section', level: 1 }]);
    const menu = addMenu(f);
    menu.items[0].click?.();
    const root = document.querySelector<HTMLElement>('.crt-insert-link-modal');
    assert.ok(root);
    root.querySelector<HTMLButtonElement>('.crt-modal-actions button')!.click();
    assert.equal(f.editor.text, text);
    assert.equal(f.editor.replaceCalls, 0);
  }

  // Group F: stale actions do not modify the document.
  for (const conflict of ['text', 'file', 'deleted', 'disabled', 'closed', 'unload'] as const) {
    const text = 'До [[First|Первый]] и [[Second|Второй]] после';
    const f = fixture(text, text.indexOf('[[First') + 3);
    const menu = addMenu(f);
    Notice.messages.length = 0;
    if (conflict === 'text') f.editor.text = `${text}!`;
    if (conflict === 'file') f.view.file = f.target;
    if (conflict === 'deleted') f.files.delete(f.file.path);
    if (conflict === 'disabled') f.plugin.settings.showLinkContextMenu = false;
    if (conflict === 'closed') f.view.containerEl.remove();
    if (conflict === 'unload') f.plugin.onunload();
    const before = f.editor.text;
    menu.items[1].click?.();
    assert.equal(f.editor.text, before, conflict);
    assert.equal(f.editor.replaceCalls, 0, conflict);
    if (conflict === 'text' || conflict === 'file' || conflict === 'deleted' || conflict === 'closed') {
      assert.ok(Notice.messages.includes(t('notice.editCancelled')), conflict);
    }
    closePluginModals(f.ctx.app);
  }
  {
    const text = 'До [[First|Первый]] и [[Second|Второй]] после';
    const f = fixture(text, text.indexOf('[[First') + 3);
    const menu = addMenu(f);
    f.editor.text = `${text}!`;
    menu.items[0].click?.();
    assert.equal(document.querySelector('.crt-insert-link-modal'), null);
    assert.equal(f.editor.replaceCalls, 0);
  }

  // Direct action helper also respects the saved range and missing editor.
  {
    const text = 'До [[First|Первый]] и [[Second|Второй]] после';
    const f = fixture(text, text.indexOf('[[First') + 3);
    const link = findLinkAtCursor(f.editor);
    assert.ok(link);
    const changed = text.replace('Первый', 'Другой');
    f.editor.text = changed;
    Notice.messages.length = 0;
    applySingleLinkAction(f.ctx, link, 'unlink');
    assert.equal(f.editor.text, changed);
    assert.equal(f.editor.replaceCalls, 0);
    assert.ok(Notice.messages.includes(t('notice.editCancelled')));
    const noEditor = { ...f.ctx, editor: null };
    applySingleLinkAction(noEditor, link, 'delete');
    assert.equal(f.editor.replaceCalls, 0);
  }

  closePluginModals((fixture('').ctx.app));
  dom.window.close();
  console.log('ALL LINK CONTEXT MENU TESTS PASS');
}

void main().catch(error => { console.error(error); process.exitCode = 1; });

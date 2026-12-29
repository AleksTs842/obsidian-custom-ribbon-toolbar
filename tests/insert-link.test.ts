import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { Notice, TFile, TFolder } from 'obsidian';
import type { CachedMetadata } from 'obsidian';
import { openEditLink, openInsertLink } from '../src/actions/insert-link';
import { builtinLabel, getBuiltin } from '../src/actions/builtin';
import {
  resolveActionLabel,
  resolveButtonDescription,
  resolveButtonLabel,
  resolveButtonTooltip,
} from '../src/bar/button';
import type { ButtonConfig } from '../src/types';
import { InsertLinkModal } from '../src/modals/insert-link';
import { closePluginModals } from '../src/modals/lifecycle';
import { createDefaultConfig } from '../src/config/defaults';
import { normalizeData } from '../src/config/store';
import { t, setLanguage } from '../src/i18n';
import { findLinkAtCursor } from '../src/utils/link-at-cursor';
import { actionFixture } from './action-context';
import { MockEditor } from './editor-stub';
import { installDomFactories } from './obsidian-dom';

const dom = new JSDOM('<!doctype html><html><body></body></html>');
const win = dom.window as unknown as Window & typeof globalThis;
Object.assign(globalThis, { window: win, document: win.document });
installDomFactories(win);
win.HTMLElement.prototype.addClass = function (...names: string[]): void { this.classList.add(...names); };
win.HTMLElement.prototype.setText = function (text: string): void { this.textContent = text; };
win.HTMLElement.prototype.scrollIntoView = function (): void {};

function fixture(text = '') {
  const editor = new MockEditor(text);
  if (text) editor.select(0, text.length);
  const base = actionFixture(editor);
  base.file.basename = 'note';
  const target = Object.assign(new TFile(), {
    path: 'Folder/Other note.md', basename: 'Other note',
    parent: Object.assign(new TFolder(), { path: 'Folder' }),
  });
  base.files.set(target.path, target);
  const headings = new Map<TFile, Array<{ heading: string; level: number }>>([
    [base.file, [{ heading: 'Intro', level: 1 }, { heading: 'Подробности & ещё', level: 3 }]],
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
    fileToLinktext: (file: TFile, source: string) => {
      assert.equal(source, base.file.path);
      return file.path.replace(/\.md$/, '');
    },
    getFirstLinkpathDest,
  } as never;
  base.plugin.refreshActiveStates = () => {};
  const modal = new InsertLinkModal(base.ctx.app, {
    activeFile: base.file, text,
    onSubmit: link => editor.replaceSelection(link),
  });
  return { ...base, editor, target, headings, modal };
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

function key(element: HTMLElement, key: string, isComposing = false): KeyboardEvent {
  const event = new win.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, isComposing });
  element.dispatchEvent(event);
  return event;
}

function web(root: HTMLElement): void {
  root.querySelectorAll<HTMLButtonElement>('.crt-insert-link-modes button')[1].click();
}

function submit(root: HTMLElement): void {
  root.querySelector<HTMLButtonElement>('.mod-cta')!.click();
}

function clipboard(readText: () => Promise<string>): void {
  Object.defineProperty(win.navigator, 'clipboard', { configurable: true, value: { readText } });
}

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

function openEditing(f: ReturnType<typeof fixture>, text: string, ch?: number) {
  f.editor.text = text;
  f.editor.selection = null;
  let position = ch;
  if (position === undefined) {
    const candidates = [text.indexOf('[['), text.indexOf('['), text.indexOf('<')]
      .filter(index => index >= 0);
    assert.ok(candidates.length, `no link in ${text}`);
    position = Math.min(...candidates) + 1;
  }
  f.editor.setCursor({ line: 0, ch: position });
  const link = findLinkAtCursor(f.editor);
  assert.ok(link, `expected a link at ${position} in ${text}`);
  Notice.messages.length = 0;
  openEditLink(f.ctx, link);
  const root = document.querySelector<HTMLElement>('.crt-insert-link-modal');
  assert.ok(root, 'edit link dialog opens');
  return { f, root: root!, link };
}

function modeButtons(root: HTMLElement): NodeListOf<HTMLButtonElement> {
  return root.querySelectorAll<HTMLButtonElement>('.crt-insert-link-modes button');
}

function selectedItem(root: HTMLElement): HTMLElement | null {
  return root.querySelector<HTMLElement>('.crt-insert-link-item.is-selected');
}

async function main(): Promise<void> {
  setLanguage('en');
  clipboard(async () => 'not a URL');

  // Saved layouts gain a separate button only once; native commands and removal survive.
  const old = createDefaultConfig();
  const group = old.tabs.find(tab => tab.id === 'insert')!.groups.find(group => group.id === 'insert.links')!;
  group.buttons = group.buttons.filter(button => button.builtinId !== 'insert-link');
  delete old.insertLinkButtonAdded;
  const migrated = normalizeData(old);
  assert.equal(migrated.repaired, false);
  assert.equal(migrated.changed, true);
  const links = migrated.data.tabs.find(tab => tab.id === 'insert')!.groups.find(group => group.id === 'insert.links')!;
  assert.deepEqual(links.buttons.map(button => button.builtinId ?? button.commandId), [
    'insert-link', 'editor:insert-link', 'editor:insert-wikilink',
  ]);
  assert.equal(normalizeData(migrated.data).changed, false);
  links.buttons.shift();
  assert.deepEqual(normalizeData(migrated.data).data.tabs, migrated.data.tabs);
  old.tabs.find(tab => tab.id === 'insert')!.groups = [];
  assert.deepEqual(normalizeData(old).data.tabs.find(tab => tab.id === 'insert')!.groups, []);
  const linkAction = getBuiltin('insert-link');
  assert.equal(linkAction?.commandPalette, true);
  assert.equal(builtinLabel(linkAction!), 'Insert link (dialog)');

  // Old automatic captions migrate away without overwriting custom labels or hints.
  {
    const f = fixture();
    const data = createDefaultConfig();
    const button = data.tabs.find(tab => tab.id === 'insert')!.groups[0].buttons[0];
    assert.equal(button.labelKey, undefined);
    button.labelKey = 'insertLink.title';
    data.floating.buttons.push({ ...button, id: 'floating.link-dialog-legacy', labelKey: 'insertLink.button' });
    data.floating.buttons.push({
      ...button, id: 'floating.link-dialog-legacy-custom', labelKey: 'insertLink.button', label: 'My link',
    });
    const normalized = normalizeData(data);
    assert.equal(normalized.repaired, false);
    assert.equal(normalized.changed, true);
    assert.equal(normalizeData(normalized.data).changed, false);
    const migratedButton = normalized.data.tabs.find(tab => tab.id === 'insert')!.groups[0].buttons[0];
    assert.equal(migratedButton.labelKey, undefined);
    assert.equal(normalized.data.floating.buttons.at(-2)!.labelKey, undefined);
    assert.equal(normalized.data.floating.buttons.at(-1)!.labelKey, undefined);
    const commandButton: ButtonConfig = {
      id: 'command-link', kind: 'command', commandId: 'custom-ribbon-toolbar:insert-link',
      icon: 'link-2', size: 'small', hidden: false,
    };
    f.ctx.app.commands = {
      listCommands: () => [{ id: commandButton.commandId!, name: 'Custom Ribbon Toolbar: Insert link (dialog)' }],
    } as never;
    for (const language of ['ru', 'en'] as const) {
      setLanguage(language);
      const shortLabel = language === 'ru' ? 'Ссылка...' : 'Link...';
      const fullLabel = language === 'ru' ? 'Вставить ссылку (диалог)' : 'Insert link (dialog)';
      assert.equal(builtinLabel(linkAction!), fullLabel);
      for (const button of [migratedButton, commandButton]) {
        assert.equal(resolveButtonLabel(f.plugin, button), shortLabel);
        assert.equal(resolveActionLabel(f.plugin, button), fullLabel);
        assert.equal(resolveButtonDescription(f.plugin, button), t('insertLink.description'));
        assert.equal(resolveButtonTooltip(f.plugin, button), `${fullLabel}\n${t('insertLink.description')}`);
        assert.equal(resolveButtonTooltip(f.plugin, { ...button, hint: null }), fullLabel);
        assert.equal(resolveButtonTooltip(f.plugin, { ...button, hint: 'My hint' }), `${fullLabel}\nMy hint`);
        assert.equal(resolveButtonTooltip(f.plugin, { ...button, label: 'Custom', hint: 'My hint' }), 'Custom\nMy hint');
      }
    }
    assert.equal(resolveButtonLabel(f.plugin, normalized.data.floating.buttons.at(-1)!), 'My link');
    assert.equal(
      resolveButtonTooltip(f.plugin, { ...migratedButton, hint: 'My hint' }),
      'Insert link (dialog)\nMy hint',
    );
  }

  for (const text of ['', 'alias']) {
    for (const heading of ['', 'Intro']) {
      const f = fixture(text);
      f.modal.open();
      const root = f.modal.contentEl;
      assert.equal(control(root, 'text').value, text);
      assert.ok(root.querySelector('[role="option"]')!.textContent!.startsWith('notecurrent'));
      assert.deepEqual(Array.from(control<HTMLSelectElement>(root, 'heading').options).map(option => option.text), [
        '— Whole file —', 'Intro', '— — Подробности & ещё',
      ]);
      control<HTMLSelectElement>(root, 'heading').value = heading;
      submit(root);
      assert.equal(f.editor.text, `[[${heading ? '#Intro' : 'note'}${text ? '|alias' : ''}]]`);
      assert.equal(f.editor.replaceCalls, 1);
    }
  }

  // Other-note wiki targets use fileToLinktext; Markdown uses the full encoded path.
  for (const format of ['wiki', 'markdown']) {
    for (const text of ['', 'caption']) {
      const f = fixture(text);
      f.modal.open();
      const root = f.modal.contentEl;
      input(control(root, 'search'), 'Other');
      assert.equal(root.querySelector('.crt-insert-link-folder')!.textContent, 'Folder');
      control<HTMLSelectElement>(root, 'heading').value = 'Target section';
      control<HTMLSelectElement>(root, 'format').value = format;
      submit(root);
      assert.equal(f.editor.text, format === 'wiki'
        ? `[[Folder/Other note#Target section${text ? '|caption' : ''}]]`
        : `[${text || 'Target section'}](Folder/Other%20note.md#Target%20section)`);
    }
  }
  {
    const f = fixture();
    f.modal.open();
    const root = f.modal.contentEl;
    control<HTMLSelectElement>(root, 'format').value = 'markdown';
    control<HTMLSelectElement>(root, 'heading').value = 'Подробности & ещё';
    submit(root);
    assert.equal(f.editor.text, `[Подробности & ещё](note.md#${encodeURIComponent('Подробности & ещё')})`);
  }
  {
    const f = fixture();
    f.modal.open();
    input(control(f.modal.contentEl, 'search'), 'Other');
    control<HTMLSelectElement>(f.modal.contentEl, 'format').value = 'markdown';
    submit(f.modal.contentEl);
    assert.equal(f.editor.text, '[Other note](Folder/Other%20note.md)');
  }

  // Keyboard selection refreshes headings; select Enter and IME Enter never submit.
  {
    const f = fixture('caption');
    f.headings.delete(f.target);
    f.modal.open();
    await new Promise(resolve => win.setTimeout(resolve, 1));
    const root = f.modal.contentEl;
    const search = control(root, 'search');
    assert.equal(document.activeElement, search);
    const heading = control<HTMLSelectElement>(root, 'heading');
    heading.value = 'Intro';
    assert.equal(key(heading, 'Enter').defaultPrevented, false);
    key(search, 'Enter', true);
    assert.equal(f.editor.replaceCalls, 0);
    key(search, 'ArrowDown');
    assert.equal(heading.disabled, true);
    assert.equal(heading.options[0].text, t('insertLink.wholeFile'));
    assert.equal(heading.selectedOptions[0].text, t('insertLink.noHeadings'));
    assert.equal(heading.value, '');
    key(search, 'ArrowUp');
    assert.equal(heading.disabled, false);
    assert.equal(heading.value, '');
    root.querySelectorAll<HTMLElement>('[role="option"]')[1].click();
    assert.equal(heading.disabled, true);
    key(control(root, 'list'), 'ArrowUp');
    key(search, 'Enter');
    assert.equal(f.editor.text, '[[note|caption]]');
  }

  // Limit rendered matches, sort by score, clear stale selection when nothing matches.
  {
    const f = fixture();
    for (let i = 0; i < 70; i++) {
      const file = Object.assign(new TFile(), { path: `Extra ${i}.md`, basename: `Extra ${i}` });
      f.files.set(file.path, file);
    }
    f.modal.open();
    await new Promise(resolve => win.setTimeout(resolve, 1));
    const root = f.modal.contentEl;
    assert.equal(document.activeElement, control(root, 'text'));
    assert.equal(root.querySelectorAll('[role="option"]').length, 50);
    input(control(root, 'search'), 'note');
    assert.ok(root.querySelector('[role="option"]')!.textContent!.startsWith('notecurrent'));
    input(control(root, 'search'), 'missing');
    assert.equal(root.querySelectorAll('[role="option"]').length, 0);
    assert.equal(root.querySelector<HTMLButtonElement>('.mod-cta')!.disabled, true);
    key(control(root, 'search'), 'Enter');
    assert.equal(f.editor.replaceCalls, 0);
    f.modal.close();
  }

  for (const value of ['https://example.com/a?q=1', 'http://example.com', 'ftp://example.com', 'https://', 'ordinary text']) {
    clipboard(async () => value);
    const f = fixture();
    f.modal.open();
    web(f.modal.contentEl);
    await Promise.resolve();
    const valid = value === 'https://example.com/a?q=1' || value === 'http://example.com';
    assert.equal(control(f.modal.contentEl, 'url').value, valid ? value : '');
    if (valid) {
      submit(f.modal.contentEl);
      assert.equal(f.editor.text, `[${value}](${value})`);
    } else f.modal.close();
  }
  {
    clipboard(async () => { throw new Error('Denied'); });
    const f = fixture('Web');
    f.modal.open();
    web(f.modal.contentEl);
    await Promise.resolve();
    input(control(f.modal.contentEl, 'url'), 'https://example.com');
    key(control(f.modal.contentEl, 'url'), 'Enter');
    assert.equal(f.editor.text, '[Web](https://example.com)');
  }
  for (const action of ['type', 'clear', 'close', 'unload']) {
    let resolve!: (value: string) => void;
    clipboard(() => new Promise(done => { resolve = done; }));
    const f = fixture();
    f.modal.open();
    web(f.modal.contentEl);
    const url = control(f.modal.contentEl, 'url');
    if (action === 'type' || action === 'clear') input(url, 'https://manual.example');
    if (action === 'clear') input(url, '');
    if (action === 'close') f.modal.close();
    if (action === 'unload') closePluginModals(f.ctx.app);
    resolve('https://clipboard.example');
    await Promise.resolve();
    assert.equal(url.value, action === 'type' ? 'https://manual.example' : '');
    assert.equal(f.editor.replaceCalls, 0);
    f.modal.close();
  }

  // The action restores the captured selection, and refuses stale edits.
  clipboard(async () => '');
  for (const conflict of ['selection', 'text', 'file', 'deleted', 'closed', 'mode', 'editor', 'unload', 'target']) {
    const f = fixture('alpha beta');
    f.editor.select(0, 5);
    Notice.messages.length = 0;
    openInsertLink(f.ctx);
    const root = document.querySelector<HTMLElement>('.crt-insert-link-modal')!;
    assert.ok(root);
    if (conflict === 'selection') f.editor.select(6, 10);
    if (conflict === 'text') f.editor.text = 'changed';
    if (conflict === 'file') f.view.file = f.target;
    if (conflict === 'deleted') f.files.delete(f.file.path);
    if (conflict === 'closed') f.view.containerEl.remove();
    if (conflict === 'mode') f.view.getMode = () => 'preview';
    if (conflict === 'editor') f.view.editor = {} as never;
    if (conflict === 'unload') f.plugin.onunload();
    if (conflict === 'target') {
      input(control(root, 'search'), 'Other');
      f.files.delete(f.target.path);
    }
    const before = f.editor.text;
    if (conflict !== 'unload') submit(root);
    assert.equal(f.editor.text, conflict === 'selection' ? '[[note|alpha]] beta' : before, conflict);
    assert.equal(f.editor.replaceCalls, conflict === 'selection' ? 1 : 0, conflict);
    closePluginModals(f.ctx.app);
  }

  // Cancel discards the dialog without an editor mutation; Escape is inherited from Modal.
  {
    const f = fixture('selected');
    f.modal.open();
    f.modal.contentEl.querySelector<HTMLButtonElement>('.crt-modal-actions button')!.click();
    assert.equal(f.editor.text, 'selected');
    assert.equal(f.modal.modalEl.isConnected, false);
  }

  // Editing existing wiki links reuses the insert dialog in editing mode.
  {
    const f = fixture();
    const opened = openEditing(f, '[[Other note]]');
    const root = opened.root;
    assert.equal(root.firstElementChild?.textContent, t('insertLink.editTitle'));
    assert.equal(root.querySelector<HTMLButtonElement>('.mod-cta')?.textContent, t('common.save'));
    const modes = modeButtons(root);
    assert.equal(modes[0].getAttribute('aria-pressed'), 'true');
    assert.equal(modes[1].getAttribute('aria-pressed'), 'false');
    assert.equal(control<HTMLSelectElement>(root, 'format').value, 'wiki');
    assert.equal(control(root, 'text').value, '');
    assert.equal(selectedItem(root)?.title, f.target.path);
    submit(root);
    assert.equal(f.editor.text, '[[Other note]]');
    assert.equal(f.editor.replaceCalls, 0);
    assert.equal(document.querySelector('.crt-insert-link-modal'), null);
  }

  // Editing internal Markdown links selects the matching note, format and heading.
  {
    const f = fixture();
    const opened = openEditing(f, '[Label](Folder/Other%20note.md#Target%20section)');
    const root = opened.root;
    const modes = modeButtons(root);
    assert.equal(modes[0].getAttribute('aria-pressed'), 'true');
    assert.equal(control<HTMLSelectElement>(root, 'format').value, 'markdown');
    assert.equal(control(root, 'text').value, 'Label');
    assert.equal(control(root, 'search').value, '');
    assert.equal(selectedItem(root)?.title, f.target.path);
    assert.equal(control<HTMLSelectElement>(root, 'heading').value, 'Target section');
    closePluginModals(f.ctx.app);
  }

  // Editing external links uses URL mode and never reads the clipboard.
  {
    const f = fixture();
    let clipboardReads = 0;
    clipboard(async () => {
      clipboardReads += 1;
      return 'https://clipboard.example';
    });
    const opened = openEditing(f, '[Site](https://example.com "Title")');
    const root = opened.root;
    const modes = modeButtons(root);
    assert.equal(modes[0].getAttribute('aria-pressed'), 'false');
    assert.equal(modes[1].getAttribute('aria-pressed'), 'true');
    assert.equal(control(root, 'text').value, 'Site');
    assert.equal(control(root, 'url').value, 'https://example.com');
    await Promise.resolve();
    assert.equal(clipboardReads, 0);
    modes[1].click();
    await Promise.resolve();
    assert.equal(clipboardReads, 0);
    assert.equal(control(root, 'url').value, 'https://example.com');
    closePluginModals(f.ctx.app);
    clipboard(async () => '');
  }

  // Editing an autolink preserves angle brackets when only the address changes.
  {
    const f = fixture();
    const opened = openEditing(f, '<https://example.com>');
    const root = opened.root;
    assert.equal(modeButtons(root)[1].getAttribute('aria-pressed'), 'true');
    assert.equal(control(root, 'text').value, '');
    assert.equal(control(root, 'url').value, 'https://example.com');
    input(control(root, 'url'), 'https://new.example.com');
    submit(root);
    assert.equal(f.editor.text, '<https://new.example.com>');
    assert.equal(f.editor.replaceCalls, 1);
  }
  {
    const f = fixture();
    const opened = openEditing(f, '<https://example.com>');
    input(control(opened.root, 'text'), 'Название');
    submit(opened.root);
    assert.equal(f.editor.text, '[Название](https://example.com)');
  }

  // Same-note heading links select the current note; missing headings keep their value.
  {
    const f = fixture();
    const opened = openEditing(f, '[[#Intro]]');
    assert.equal(selectedItem(opened.root)?.title, 'note.md');
    assert.equal(control<HTMLSelectElement>(opened.root, 'heading').value, 'Intro');
    closePluginModals(f.ctx.app);
  }
  {
    const f = fixture();
    const opened = openEditing(f, '[[#Heading]]');
    const heading = control<HTMLSelectElement>(opened.root, 'heading');
    assert.equal(selectedItem(opened.root)?.title, 'note.md');
    assert.equal(heading.value, 'Heading');
    assert.equal(
      Array.from(heading.options).some(option => option.value === 'Heading'),
      true,
    );
    const notice = opened.root.querySelector<HTMLElement>('.crt-insert-link-notice')!;
    assert.equal(notice.hidden, false);
    assert.equal(notice.textContent, t('insertLink.missingHeading', { heading: 'Heading' }));
    closePluginModals(f.ctx.app);
  }
  {
    const f = fixture();
    const opened = openEditing(f, '[[Other note#Target section|Alias]]');
    assert.equal(selectedItem(opened.root)?.title, f.target.path);
    assert.equal(control<HTMLSelectElement>(opened.root, 'heading').value, 'Target section');
    assert.equal(control(opened.root, 'text').value, 'Alias');
    closePluginModals(f.ctx.app);
  }

  // Preferred files stay visible even when they are outside the first 50 matches.
  {
    const f = fixture();
    for (let index = 0; index < 60; index += 1) {
      addFile(f, `Aaa ${String(index).padStart(2, '0')}.md`);
    }
    const opened = openEditing(f, '[[Folder/Other note]]');
    const root = opened.root;
    assert.equal(root.querySelectorAll('[role="option"]').length, 50);
    assert.equal(selectedItem(root)?.title, f.target.path);
    assert.equal(root.querySelector<HTMLElement>('[role="option"]')?.title, f.target.path);
    assert.equal(control(root, 'search').value, '');
    closePluginModals(f.ctx.app);
  }

  // Relative Markdown destinations resolve from the source note folder.
  {
    const f = fixture();
    f.files.delete(f.file.path);
    f.file.path = 'Folder/Sub/Source.md';
    f.file.basename = 'Source';
    f.files.set(f.file.path, f.file);
    const opened = openEditing(f, '[Up](../Other%20note.md)');
    assert.equal(selectedItem(opened.root)?.title, f.target.path);
    closePluginModals(f.ctx.app);
  }

  // An unresolved note is preserved until the user explicitly chooses another note.
  {
    const f = fixture();
    const opened = openEditing(f, '[[Missing Note|Будущая заметка]]');
    const root = opened.root;
    const notice = root.querySelector<HTMLElement>('.crt-insert-link-notice')!;
    assert.equal(notice.hidden, false);
    assert.equal(notice.textContent, t('insertLink.unresolvedTarget', { target: 'Missing Note' }));
    assert.equal(control(root, 'search').value, 'Missing Note');
    assert.equal(control(root, 'text').value, 'Будущая заметка');
    assert.equal(selectedItem(root), null);
    const submitButton = root.querySelector<HTMLButtonElement>('.mod-cta')!;
    assert.equal(submitButton.disabled, false);
    input(control(root, 'search'), 'Other');
    assert.equal(submitButton.disabled, true);
    assert.equal(selectedItem(root), null);
    input(control(root, 'search'), 'Missing Note');
    assert.equal(submitButton.disabled, false);
    input(control(root, 'text'), 'Новое имя');
    submit(root);
    assert.equal(f.editor.text, '[[Missing Note|Новое имя]]');
    assert.equal(f.editor.replaceCalls, 1);
  }
  {
    const f = fixture();
    const opened = openEditing(f, '[[Missing Note|Alias]]');
    const root = opened.root;
    input(control(root, 'search'), 'Other');
    root.querySelector<HTMLElement>('[role="option"]')!.click();
    const notice = root.querySelector<HTMLElement>('.crt-insert-link-notice')!;
    assert.equal(notice.hidden, true);
    assert.equal(selectedItem(root)?.title, f.target.path);
    submit(root);
    assert.equal(f.editor.text, '[[Folder/Other note|Alias]]');
  }

  // Missing headings keep the original value until another section is selected.
  {
    const f = fixture();
    const missing = 'Старый раздел';
    const opened = openEditing(f, `[[Other note#${missing}|Old]]`);
    const root = opened.root;
    const heading = control<HTMLSelectElement>(root, 'heading');
    assert.equal(heading.value, missing);
    assert.equal(Array.from(heading.options).some(option => option.value === missing), true);
    const notice = root.querySelector<HTMLElement>('.crt-insert-link-notice')!;
    assert.equal(notice.hidden, false);
    assert.equal(notice.textContent, t('insertLink.missingHeading', { heading: missing }));
    assert.equal(control(root, 'text').value, 'Old');
    input(control(root, 'text'), 'New');
    submit(root);
    assert.equal(f.editor.text, `[[Other note#${missing}|New]]`);
    assert.equal(f.editor.replaceCalls, 1);
  }
  {
    const f = fixture();
    const opened = openEditing(f, '[[Other note#Old heading|Alias]]');
    const root = opened.root;
    const heading = control<HTMLSelectElement>(root, 'heading');
    assert.equal(heading.value, 'Old heading');
    heading.value = 'Target section';
    heading.dispatchEvent(new win.Event('change', { bubbles: true }));
    const notice = root.querySelector<HTMLElement>('.crt-insert-link-notice')!;
    assert.equal(notice.hidden, true);
    submit(root);
    assert.equal(f.editor.text, '[[Folder/Other note#Target section|Alias]]');
  }

  // The edit title and save button are localized.
  for (const language of ['ru', 'en'] as const) {
    setLanguage(language);
    const f = fixture();
    const opened = openEditing(f, '[Text](https://example.com)');
    assert.equal(opened.root.firstElementChild?.textContent, t('insertLink.editTitle'));
    assert.equal(opened.root.querySelector<HTMLButtonElement>('.mod-cta')?.textContent, t('common.save'));
    closePluginModals(f.ctx.app);
  }
  setLanguage('en');

  // Text-only edits preserve Markdown destinations, titles, angle brackets and percent encoding.
  {
    const f = fixture();
    addFile(f, 'Folder/My Note.md', [{ heading: 'Part One', level: 1 }]);
    const opened = openEditing(f, '[Old](Folder/My%20Note.md#Part%20One "Title")');
    assert.equal(selectedItem(opened.root)?.title, 'Folder/My Note.md');
    assert.equal(control<HTMLSelectElement>(opened.root, 'heading').value, 'Part One');
    input(control(opened.root, 'text'), 'New');
    submit(opened.root);
    assert.equal(f.editor.text, '[New](Folder/My%20Note.md#Part%20One "Title")');
    assert.equal(f.editor.replaceCalls, 1);
  }
  {
    const f = fixture();
    addFile(f, 'Folder/My Note.md', [{ heading: 'Part One', level: 1 }]);
    const opened = openEditing(f, '[Old](<Folder/My Note.md>)');
    input(control(opened.root, 'text'), 'New');
    submit(opened.root);
    assert.equal(f.editor.text, '[New](<Folder/My Note.md>)');
  }
  {
    const f = fixture();
    const opened = openEditing(f, '[Old](https://example.com "Title")');
    input(control(opened.root, 'text'), 'New');
    submit(opened.root);
    assert.equal(f.editor.text, '[New](https://example.com "Title")');
  }
  {
    const f = fixture();
    const opened = openEditing(f, '[Old](https://example.com "Title")');
    input(control(opened.root, 'url'), 'https://new.example.com');
    submit(opened.root);
    assert.equal(f.editor.text, '[Old](https://new.example.com "Title")');
  }
  {
    const f = fixture();
    const opened = openEditing(f, '[Old](<https://example.com>)');
    input(control(opened.root, 'url'), 'https://new.example.com');
    submit(opened.root);
    assert.equal(f.editor.text, '[Old](<https://new.example.com>)');
  }

  // Wiki aliases can be added, changed and removed without rewriting the destination.
  {
    const f = fixture();
    const opened = openEditing(f, '[[Other note|Old]]');
    input(control(opened.root, 'text'), '');
    submit(opened.root);
    assert.equal(f.editor.text, '[[Other note]]');
  }
  {
    const f = fixture();
    const opened = openEditing(f, '[[Other note]]');
    input(control(opened.root, 'text'), 'New');
    submit(opened.root);
    assert.equal(f.editor.text, '[[Other note|New]]');
  }
  {
    const f = fixture();
    const opened = openEditing(f, '| [[Other note\\|Old]] |');
    assert.equal(control(opened.root, 'text').value, 'Old');
    input(control(opened.root, 'text'), 'New');
    submit(opened.root);
    assert.equal(f.editor.text, '| [[Other note\\|New]] |');
  }

  // Explicit format changes use the general link builder.
  {
    const f = fixture();
    const opened = openEditing(f, '[[Other note#Target section|Alias]]');
    control<HTMLSelectElement>(opened.root, 'format').value = 'markdown';
    submit(opened.root);
    assert.equal(f.editor.text, '[Alias](Folder/Other%20note.md#Target%20section)');
  }
  {
    const f = fixture();
    addFile(f, 'Folder/My Note.md', [{ heading: 'Part One', level: 1 }]);
    const opened = openEditing(f, '[Label](Folder/My%20Note.md#Part%20One "Title")');
    control<HTMLSelectElement>(opened.root, 'format').value = 'wiki';
    submit(opened.root);
    assert.equal(f.editor.text, '[[Folder/My Note#Part One|Label]]');
  }

  // Saving without changes and cancelling never touch the document.
  {
    const f = fixture();
    const opened = openEditing(f, '[[Other note|Alias]]');
    submit(opened.root);
    assert.equal(f.editor.text, '[[Other note|Alias]]');
    assert.equal(f.editor.replaceCalls, 0);
    assert.equal(document.querySelector('.crt-insert-link-modal'), null);
  }
  {
    const f = fixture();
    const opened = openEditing(f, '[[Other note]]');
    opened.root.querySelector<HTMLButtonElement>('.crt-modal-actions button')!.click();
    assert.equal(f.editor.text, '[[Other note]]');
    assert.equal(f.editor.replaceCalls, 0);
    assert.equal(document.querySelector('.crt-insert-link-modal'), null);
  }

  // Editing affects only the selected link when two links share a line.
  {
    const f = fixture();
    const text = '[[Folder/Other note]] and [Two](https://two.example)';
    const opened = openEditing(f, text, text.indexOf('https://') + 2);
    assert.equal(opened.link.kind, 'external');
    input(control(opened.root, 'text'), 'Second');
    submit(opened.root);
    assert.equal(f.editor.text, '[[Folder/Other note]] and [Second](https://two.example)');
    assert.equal(f.editor.replaceCalls, 1);
  }

  // A stale range blocks opening the edit dialog.
  {
    const f = fixture();
    f.editor.text = '[[Other note|Old]]';
    f.editor.setCursor({ line: 0, ch: 2 });
    const link = findLinkAtCursor(f.editor);
    assert.ok(link);
    f.editor.text = '[[Other note|Changed]]';
    Notice.messages.length = 0;
    openEditLink(f.ctx, link);
    assert.equal(document.querySelector('.crt-insert-link-modal'), null);
    assert.ok(Notice.messages.includes(t('notice.editCancelled')));
    assert.equal(f.editor.replaceCalls, 0);
  }

  // Document, file, mode, editor or plugin changes cancel the pending edit.
  for (const conflict of ['text', 'file', 'closed', 'mode', 'editor', 'unload'] as const) {
    const f = fixture();
    const opened = openEditing(f, '[[Other note|Old]]');
    const root = opened.root;
    input(control(root, 'text'), 'New');
    Notice.messages.length = 0;
    if (conflict === 'text') f.editor.text = `${f.editor.text}!`;
    if (conflict === 'file') f.view.file = f.target;
    if (conflict === 'closed') f.view.containerEl.remove();
    if (conflict === 'mode') f.view.getMode = () => 'preview';
    if (conflict === 'editor') f.view.editor = {} as never;
    if (conflict === 'unload') f.plugin.onunload();
    const before = f.editor.text;
    const beforeCalls = f.editor.replaceCalls;
    if (conflict !== 'unload') submit(root);
    assert.equal(f.editor.text, before, conflict);
    assert.equal(f.editor.replaceCalls, beforeCalls, conflict);
    if (conflict === 'unload') {
      assert.equal(document.querySelector('.crt-insert-link-modal'), null);
    } else {
      assert.ok(Notice.messages.includes(t('notice.editCancelled')), conflict);
    }
    closePluginModals(f.ctx.app);
  }
  dom.window.close();
  console.log('ALL INSERT LINK TESTS PASS');
}

void main().catch(error => { console.error(error); process.exitCode = 1; });

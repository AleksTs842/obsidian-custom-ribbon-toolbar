import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import type { Editor, MarkdownView } from 'obsidian';
import type { PluginHost } from '../src/types';
import { MockEditor } from './editor-stub';
import { installDomFactories } from './obsidian-dom';

async function main(): Promise<void> {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    pretendToBeVisual: true,
    url: 'http://localhost/',
  });
  const win = dom.window as unknown as Window & typeof globalThis;
  const doc = win.document;
  installDomFactories(win);

  Object.assign(globalThis, {
    window: win,
    document: doc,
    Node: win.Node,
    Element: win.Element,
    HTMLElement: win.HTMLElement,
    Event: win.Event,
    KeyboardEvent: win.KeyboardEvent,
    MouseEvent: win.MouseEvent,
    MutationObserver: win.MutationObserver,
    requestAnimationFrame: (callback: FrameRequestCallback) => win.setTimeout(() => callback(Date.now()), 0),
    cancelAnimationFrame: (id: number) => win.clearTimeout(id),
  });

  let localQueries = 0;
  (win as unknown as { queryLocalFonts?: () => Promise<Array<{ family: string }>> }).queryLocalFonts = async () => {
    localQueries += 1;
    return [{ family: 'Georgia' }, { family: 'MonoLisa' }];
  };

  const { createDefaultConfig } = await import('../src/config/defaults');
  const { setLanguage } = await import('../src/i18n');
  const { closeFontFamilyPicker, openFontFamilyPicker } = await import('../src/actions/font-picker');

  setLanguage('en');

  const files = new Map<string, { path: string }>();
  const app = {
    vault: { getFileByPath: (path: string) => files.get(path) ?? null },
  };
  let fileCounter = 0;
  const makeView = (editor: MockEditor) => {
    const file = { path: `note-${++fileCounter}.md` };
    files.set(file.path, file);
    const containerEl = doc.createElement('div');
    doc.body.appendChild(containerEl);
    return {
      app,
      file,
      editor: editor as unknown as Editor,
      containerEl,
      getMode: () => 'source' as const,
    };
  };
  let saves = 0;
  const createPlugin = () => {
    const controller = new AbortController();
    return {
      abort: () => controller.abort(),
      plugin: {
        app,
        settings: createDefaultConfig(),
        unloadSignal: controller.signal,
        saveSettings: async () => { saves += 1; return true; },
        refreshBars: () => {},
        refreshActiveStates: () => {},
      } as unknown as PluginHost,
    };
  };
  const { plugin } = createPlugin();

  const anchor = doc.createElement('button');
  doc.body.appendChild(anchor);

  const editor = new MockEditor('hello');
  const editorView = makeView(editor);
  editor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 5 });

  openFontFamilyPicker({
    plugin,
    view: editorView as unknown as MarkdownView,
    editor: editor as unknown as Editor,
    anchor,
  });
  assert.ok(doc.querySelector('.crt-font-popover'));
  assert.equal(localQueries, 1);
  const search = doc.querySelector<HTMLInputElement>('.crt-font-search');
  assert.ok(search);
  assert.ok(doc.querySelector('.crt-font-current-name')?.textContent === 'Default');
  assert.ok(
    [...doc.querySelectorAll('.crt-font-section-title')]
      .some(title => title.textContent === 'Serif'),
  );

  // The local-font read is lazy and lands after the picker is already open.
  await new Promise(resolve => setTimeout(resolve, 0));
  const localTitle = [...doc.querySelectorAll('.crt-font-section-title')]
    .find(title => title.textContent === 'Local fonts');
  assert.ok(localTitle);
  const mono = [...doc.querySelectorAll<HTMLButtonElement>('.crt-font-item')]
    .find(item => item.querySelector('.crt-font-name')?.textContent === 'MonoLisa');
  assert.ok(mono);
  const garamond = [...doc.querySelectorAll<HTMLButtonElement>('.crt-font-item')]
    .find(item => item.querySelector('.crt-font-name')?.textContent === 'Garamond');
  assert.ok(garamond?.classList.contains('is-unavailable'));

  // Installed-only is on by default and hides missing fonts
  const filterRow = doc.querySelector<HTMLElement>('.crt-font-filter-row');
  const filterButton = filterRow?.querySelector<HTMLButtonElement>('.crt-font-filter');
  assert.ok(filterRow && !filterRow.hidden);
  assert.equal(filterButton?.getAttribute('aria-pressed'), 'true');
  assert.equal(garamond?.hidden, true);

  filterButton?.click();
  assert.equal(filterButton?.getAttribute('aria-pressed'), 'false');
  assert.equal(garamond?.hidden, false);
  assert.equal(plugin.settings.fonts.onlyInstalled, false);

  filterButton?.click();
  assert.equal(filterButton?.getAttribute('aria-pressed'), 'true');
  assert.equal(garamond?.hidden, true);
  assert.equal(plugin.settings.fonts.onlyInstalled, true);

  // A query that matches only hidden fonts offers the full list
  search.value = 'Garamond';
  search.dispatchEvent(new win.Event('input', { bubbles: true }));
  const visibleGaramond = [...doc.querySelectorAll<HTMLButtonElement>('.crt-font-item')]
    .filter(item => !item.hidden);
  assert.equal(visibleGaramond.length, 0);
  const empty = doc.querySelector<HTMLElement>('.crt-font-empty');
  assert.ok(empty && !empty.classList.contains('is-hidden'));
  assert.equal(
    empty.querySelector('.crt-font-empty-text')?.textContent,
    'No installed fonts match your search.',
  );
  const showAll = empty.querySelector<HTMLButtonElement>('.crt-font-show-all');
  assert.ok(showAll && !showAll.classList.contains('is-hidden'));
  showAll?.click();
  assert.equal(plugin.settings.fonts.onlyInstalled, false);
  assert.equal(garamond?.hidden, false);
  assert.equal(empty.classList.contains('is-hidden'), true);

  filterButton?.click();
  assert.equal(plugin.settings.fonts.onlyInstalled, true);

  // Filtering, current value and applying
  search.value = 'georgia';
  search.dispatchEvent(new win.Event('input', { bubbles: true }));
  const visible = [...doc.querySelectorAll<HTMLButtonElement>('.crt-font-item')]
    .filter(item => !item.hidden);
  assert.equal(visible.length, 1);
  assert.equal(visible[0].querySelector('.crt-font-name')?.textContent, 'Georgia');
  visible[0].click();
  assert.equal(doc.querySelector('.crt-font-popover'), null);
  assert.equal(editor.text, '<span style="font-family: Georgia, serif">hello</span>');
  assert.equal(plugin.settings.fonts.recent[0], 'Georgia, serif');
  assert.ok(saves > 0);

  // The current font is shown and can be reset
  const open = '<span style="font-family: Georgia, serif">';
  const styled = new MockEditor(`${open}hello</span>`);
  const styledView = makeView(styled);
  styled.setSelection({ line: 0, ch: open.length }, { line: 0, ch: open.length + 5 });
  openFontFamilyPicker({
    plugin,
    view: styledView as unknown as MarkdownView,
    editor: styled as unknown as Editor,
    anchor,
  });
  assert.equal(doc.querySelector('.crt-font-current-name')?.textContent, 'Georgia');
  const georgia = [...doc.querySelectorAll<HTMLButtonElement>('.crt-font-item')]
    .find(item => item.querySelector('.crt-font-name')?.textContent === 'Georgia');
  assert.ok(georgia?.classList.contains('is-current'));
  assert.equal(georgia?.getAttribute('aria-selected'), 'true');
  doc.querySelector<HTMLButtonElement>('.crt-font-reset')?.click();
  assert.equal(styled.text, 'hello');
  assert.equal(doc.querySelector('.crt-font-popover'), null);

  // A custom family is offered when the query is not in the catalogue
  const customEditor = new MockEditor('hello');
  const customView = makeView(customEditor);
  customEditor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 5 });
  openFontFamilyPicker({
    plugin,
    view: customView as unknown as MarkdownView,
    editor: customEditor as unknown as Editor,
    anchor,
  });
  const customSearch = doc.querySelector<HTMLInputElement>('.crt-font-search');
  assert.ok(customSearch);
  customSearch.value = 'My Font';
  customSearch.dispatchEvent(new win.Event('input', { bubbles: true }));
  const custom = doc.querySelector<HTMLButtonElement>('.crt-font-custom');
  assert.ok(custom && !custom.hidden);
  assert.equal(custom.querySelector('.crt-font-name')?.textContent, 'Use “My Font”');
  custom.click();
  assert.equal(customEditor.text, '<span style="font-family: \'My Font\'">hello</span>');

  // Keyboard: filter to one item, then Enter picks it
  const keyboardEditor = new MockEditor('hello');
  const keyboardView = makeView(keyboardEditor);
  keyboardEditor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 5 });
  openFontFamilyPicker({
    plugin,
    view: keyboardView as unknown as MarkdownView,
    editor: keyboardEditor as unknown as Editor,
    anchor,
  });
  const keyboardSearch = doc.querySelector<HTMLInputElement>('.crt-font-search');
  assert.ok(keyboardSearch);
  keyboardSearch.value = 'Georgia';
  keyboardSearch.dispatchEvent(new win.Event('input', { bubbles: true }));
  keyboardSearch.dispatchEvent(new win.KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }));
  assert.equal(keyboardEditor.text, '<span style="font-family: Georgia, serif">hello</span>');

  // Escape closes the picker and returns focus to the editor
  const escapeEditor = new MockEditor('hello');
  const escapeView = makeView(escapeEditor);
  escapeEditor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 5 });
  openFontFamilyPicker({
    plugin,
    view: escapeView as unknown as MarkdownView,
    editor: escapeEditor as unknown as Editor,
    anchor,
  });
  doc.dispatchEvent(new win.KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }));
  assert.equal(doc.querySelector('.crt-font-popover'), null);
  assert.equal(escapeEditor.focuses, 1);

  const pickGeorgia = (): void => {
    const searchEl = doc.querySelector<HTMLInputElement>('.crt-font-search');
    assert.ok(searchEl);
    searchEl.value = 'Georgia';
    searchEl.dispatchEvent(new win.Event('input', { bubbles: true }));
    const item = [...doc.querySelectorAll<HTMLButtonElement>('.crt-font-item')]
      .find(entry => !entry.hidden && entry.querySelector('.crt-font-name')?.textContent === 'Georgia');
    assert.ok(item);
    item.click();
  };

  // A stale document, changed file, or unload cancels the font picker without editing.
  {
    const changedEditor = new MockEditor('hello');
    const changedView = makeView(changedEditor);
    changedEditor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 5 });
    openFontFamilyPicker({
      plugin,
      view: changedView as unknown as MarkdownView,
      editor: changedEditor as unknown as Editor,
      anchor,
    });
    changedEditor.text = 'OTHER hello';
    const recentBefore = [...plugin.settings.fonts.recent];
    const savesBefore = saves;
    pickGeorgia();
    assert.equal(doc.querySelector('.crt-font-popover'), null);
    assert.equal(changedEditor.text, 'OTHER hello');
    assert.equal(changedEditor.replaceCalls, 0);
    assert.equal(changedEditor.focuses, 0);
    assert.deepEqual(plugin.settings.fonts.recent, recentBefore);
    assert.equal(saves, savesBefore);
  }
  {
    const fileEditor = new MockEditor('hello');
    const fileView = makeView(fileEditor);
    fileEditor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 5 });
    openFontFamilyPicker({
      plugin,
      view: fileView as unknown as MarkdownView,
      editor: fileEditor as unknown as Editor,
      anchor,
    });
    const replacementFile = { path: 'other.md' };
    files.set(replacementFile.path, replacementFile);
    fileView.file = replacementFile;
    pickGeorgia();
    assert.equal(doc.querySelector('.crt-font-popover'), null);
    assert.equal(fileEditor.text, 'hello');
    assert.equal(fileEditor.replaceCalls, 0);
    assert.equal(fileEditor.focuses, 0);
  }
  {
    const unloadFixture = createPlugin();
    const unloadEditor = new MockEditor('hello');
    const unloadView = makeView(unloadEditor);
    unloadEditor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 5 });
    openFontFamilyPicker({
      plugin: unloadFixture.plugin,
      view: unloadView as unknown as MarkdownView,
      editor: unloadEditor as unknown as Editor,
      anchor,
    });
    unloadFixture.abort();
    const savesBefore = saves;
    pickGeorgia();
    assert.equal(doc.querySelector('.crt-font-popover'), null);
    assert.equal(unloadEditor.text, 'hello');
    assert.equal(unloadEditor.replaceCalls, 0);
    assert.equal(unloadEditor.focuses, 0);
    assert.deepEqual(unloadFixture.plugin.settings.fonts.recent, []);
    assert.equal(saves, savesBefore);
  }
  {
    const staleEscape = new MockEditor('hello');
    const staleEscapeView = makeView(staleEscape);
    staleEscape.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 5 });
    openFontFamilyPicker({
      plugin,
      view: staleEscapeView as unknown as MarkdownView,
      editor: staleEscape as unknown as Editor,
      anchor,
    });
    staleEscape.text = 'OTHER hello';
    doc.dispatchEvent(new win.KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }));
    assert.equal(doc.querySelector('.crt-font-popover'), null);
    assert.equal(staleEscape.text, 'OTHER hello');
    assert.equal(staleEscape.replaceCalls, 0);
    assert.equal(staleEscape.focuses, 0);
  }
  {
    const staleClose = new MockEditor('hello');
    const staleCloseView = makeView(staleClose);
    staleClose.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 5 });
    openFontFamilyPicker({
      plugin,
      view: staleCloseView as unknown as MarkdownView,
      editor: staleClose as unknown as Editor,
      anchor,
    });
    staleClose.text = 'OTHER hello';
    doc.querySelector<HTMLButtonElement>('.crt-popover-close')?.click();
    assert.equal(doc.querySelector('.crt-font-popover'), null);
    assert.equal(staleClose.text, 'OTHER hello');
    assert.equal(staleClose.replaceCalls, 0);
    assert.equal(staleClose.focuses, 0);
  }

  closeFontFamilyPicker();
  assert.equal(doc.querySelector('.crt-font-popover'), null);
}

main().then(
  () => console.log('ALL FONT PICKER TESTS PASS'),
  error => {
    console.error(error);
    process.exitCode = 1;
  },
);

import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { Compartment, EditorState, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { editorInfoField, MarkdownView } from 'obsidian';
import type { App } from 'obsidian';
import CustomRibbonToolbarPlugin from '../src/main';
import { asEditor, MockEditor } from './editor-stub';
import { installDomFactories } from './obsidian-dom';

async function main(): Promise<void> {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true });
  const win = dom.window as unknown as Window & typeof globalThis;
  installDomFactories(win);
  Object.assign(globalThis, {
    window: win, Window: win.Window, document: win.document, MutationObserver: win.MutationObserver,
    HTMLElement: win.HTMLElement, Element: win.Element, Node: win.Node,
    requestAnimationFrame: win.requestAnimationFrame.bind(win),
    cancelAnimationFrame: win.cancelAnimationFrame.bind(win),
  });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: win.navigator });
  win.HTMLElement.prototype.addClass = function (...classes: string[]): void { this.classList.add(...classes); };
  win.HTMLElement.prototype.removeClass = function (...classes: string[]): void { this.classList.remove(...classes); };
  win.HTMLElement.prototype.setText = function (text: string): void { this.textContent = text; };
  win.Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  win.Range.prototype.getBoundingClientRect = () => new win.DOMRect();
  const browserErrors: unknown[] = [];
  win.addEventListener('error', event => { browserErrors.push(event.error); });

  const refs = new Map<object, { name: string; callback: (...args: unknown[]) => void }>();
  let views: MarkdownView[] = [];
  const workspace = {
    containerEl: document.body,
    getLeavesOfType: (type: string) => type === 'markdown' ? views.map(view => ({ view })) : [],
    getActiveViewOfType: () => views[0],
    onLayoutReady: (callback: () => void) => callback(),
    on: (name: string, callback: (...args: unknown[]) => void) => {
      assert.notEqual(name, 'editor-selection-change', 'only supported workspace events may be registered');
      const ref = { name, callback };
      refs.set(ref, ref);
      return ref;
    },
    offref: (ref: object) => { refs.delete(ref); },
  };
  const app = { workspace, vault: {}, metadataCache: {} } as unknown as App;
  const text = 'plain\n| A |\n| --- |\n| 1 |';
  const mocks: MockEditor[] = [];
  views = ['a.md', 'b.md'].map(path => {
    const view = new MarkdownView(app);
    view.file!.path = path;
    const mock = new MockEditor(text);
    mock.setCursor({ line: 0, ch: 5 });
    mocks.push(mock);
    view.editor = asEditor(mock);
    document.body.appendChild(view.containerEl);
    return view;
  });
  const plugin = new CustomRibbonToolbarPlugin(app, { id: 'custom-ribbon-toolbar', name: 'Custom Ribbon Toolbar' } as never);
  await plugin.onload();
  const extensions = (plugin as unknown as { editorExtensions: Extension[] }).editorExtensions;
  assert.equal(extensions.length, 1);
  const compartments: Compartment[] = [];
  const editors = views.map((view, index) => {
    const compartment = new Compartment();
    compartments.push(compartment);
    const mock = mocks[index];
    const cm = new EditorView({
      parent: view.contentEl,
      root: document,
      state: EditorState.create({
        doc: text,
        selection: { anchor: 5 },
        extensions: [
          editorInfoField.init(() => ({ app, file: view.file, editor: view.editor })),
          compartment.of(extensions),
        ],
      }),
    });
    mock.getValue = () => cm.state.doc.toString();
    mock.getLine = line => cm.state.doc.line(line + 1).text;
    mock.lastLine = () => cm.state.doc.lines - 1;
    mock.getCursor = which => {
      const range = cm.state.selection.main;
      const offset = which === 'from' || which === 'anchor' ? range.from : range.to;
      const line = cm.state.doc.lineAt(offset);
      return { line: line.number - 1, ch: offset - line.from };
    };
    mock.somethingSelected = () => !cm.state.selection.main.empty;
    mock.getSelection = () => cm.state.sliceDoc(cm.state.selection.main.from, cm.state.selection.main.to);
    return cm;
  });
  const flush = () => new Promise(resolve => setTimeout(resolve, 45));
  const tableTab = (index: number) => views[index].containerEl.querySelector('.crt-tab[data-tab-id="table"]');
  const clearButton = (index: number) => views[index].containerEl.querySelector('.crt-ribbon [data-builtin-id="clear-formatting"]');
  await flush();
  assert.equal(tableTab(0), null);
  assert.equal(tableTab(1), null);
  assert.equal(clearButton(0)?.getAttribute('aria-disabled'), 'true');

  editors[0].dispatch({ selection: { anchor: 0, head: 5 } });
  await flush();
  assert.equal(clearButton(0)?.getAttribute('aria-disabled'), 'false', 'selection-only transaction updates availability');
  assert.equal(clearButton(1)?.getAttribute('aria-disabled'), 'true', 'other editor is unaffected');
  editors[0].dispatch({ selection: { anchor: text.length - 2 } });
  await flush();
  assert.ok(tableTab(0)?.classList.contains('is-active'), 'cursor-only transaction activates the Table tab');
  assert.equal(tableTab(1), null);

  editors[0].dispatch({ changes: { from: 0, insert: '```\n' } });
  await flush();
  assert.equal(tableTab(0), null, 'document changes invalidate cached tables');
  editors[0].dispatch({ changes: { from: 0, to: 4 } });
  await flush();
  assert.ok(tableTab(0));
  editors[1].dispatch({ selection: { anchor: text.length - 2 } });
  await flush();
  assert.ok(tableTab(1));
  editors[0].dispatch({ selection: { anchor: 0 } });
  await flush();
  assert.equal(tableTab(0), null);
  assert.ok(tableTab(1), 'moving in one editor preserves the other context');

  // Changing a table delimiter after cursor-only updates invalidates cached boundaries.
  editors[0].dispatch({ selection: { anchor: text.length - 2 } });
  await flush();
  assert.ok(tableTab(0), 'cursor returns to the cached table');
  const separatorStart = text.indexOf('| --- |');
  editors[0].dispatch({
    changes: { from: separatorStart, to: separatorStart + '| --- |'.length, insert: 'plain' },
  });
  await flush();
  assert.equal(tableTab(0), null, 'breaking the separator removes the Table tab immediately');
  editors[0].dispatch({
    changes: { from: separatorStart, to: separatorStart + 'plain'.length, insert: '| --- |' },
  });
  await flush();
  assert.ok(tableTab(0), 'restoring the separator restores the Table tab');

  // Opening search uses the active editor's rendered ribbon and refreshes pending context.
  {
    const { ToolbarSearchModal } = await import('../src/palette/modal');
    const opened: Array<InstanceType<typeof ToolbarSearchModal>> = [];
    const originalOnOpen = ToolbarSearchModal.prototype.onOpen;
    ToolbarSearchModal.prototype.onOpen = function (this: InstanceType<typeof ToolbarSearchModal>) {
      opened.push(this);
      originalOnOpen.call(this);
    };
    const command = (plugin as unknown as {
      commands: Array<{
        id: string;
        checkCallback?: (checking: boolean) => boolean | void;
      }>;
    }).commands.find(item => item.id === 'open-toolbar-search');
    assert.ok(command?.checkCallback);
    const openSearch = (): InstanceType<typeof ToolbarSearchModal> => {
      const before = opened.length;
      assert.equal(command.checkCallback?.(false), true);
      assert.equal(opened.length, before + 1);
      return opened[opened.length - 1]!;
    };
    const hasTableItems = (modal: InstanceType<typeof ToolbarSearchModal>): boolean =>
      modal.getSuggestions('').some(item => item.breadcrumb.startsWith('Table'));

    editors[0].dispatch({ selection: { anchor: text.length - 2 } });
    await flush();
    assert.ok(tableTab(0), 'table tab is visible before leaving the table');

    editors[0].dispatch({ selection: { anchor: 0 } });
    const outsideSearch = openSearch();
    assert.ok(!hasTableItems(outsideSearch), 'search excludes Table after leaving a table');
    assert.equal(tableTab(0), null, 'search refreshes pending table context immediately');
    outsideSearch.close();

    const originalActiveView = workspace.getActiveViewOfType;
    workspace.getActiveViewOfType = () => views[1];
    const otherEditorSearch = openSearch();
    assert.ok(hasTableItems(otherEditorSearch), 'search follows the active editor ribbon');
    otherEditorSearch.close();
    workspace.getActiveViewOfType = originalActiveView;
    ToolbarSearchModal.prototype.onOpen = originalOnOpen;
  }

  // Embedded Markdown editors have info too, but no ribbon view to update.
  const embeddedParent = document.createElement('div');
  document.body.appendChild(embeddedParent);
  const embedded = new EditorView({
    parent: embeddedParent,
    state: EditorState.create({
      doc: text,
      extensions: [editorInfoField.init(() => ({ editor: asEditor(new MockEditor(text)) })), extensions],
    }),
  });
  embedded.dispatch({ selection: { anchor: text.length } });
  await flush();
  assert.equal(document.querySelectorAll('.crt-viewbar').length, 2);
  embedded.destroy();

  editors[0].dispatch({ selection: { anchor: text.length - 2 } });
  plugin.onunload();
  editors[0].dispatch({ selection: { anchor: 0 } });
  await flush();
  assert.equal(document.querySelector('.crt-viewbar'), null, 'queued editor updates do not resurrect unloaded bars');
  for (let index = 0; index < editors.length; index += 1) {
    editors[index].dispatch({ effects: compartments[index].reconfigure([]) });
    editors[index].destroy();
  }
  dom.window.close();
  assert.deepEqual(browserErrors, []);
  console.log('ALL EDITOR UPDATES TESTS PASS');
}

void main().catch(error => { console.error(error); process.exitCode = 1; });

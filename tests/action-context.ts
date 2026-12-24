import { TFile } from 'obsidian';
import type { App, MarkdownView } from 'obsidian';
import type { BuiltinContext } from '../src/actions/builtin';
import CustomRibbonToolbarPlugin from '../src/main';
import { createDefaultConfig } from '../src/config/defaults';
import { asEditor, type MockEditor } from './editor-stub';

export function actionFixture(mock: MockEditor) {
  const file = new TFile();
  file.path = 'note.md';
  const files = new Map([[file.path, file]]);
  const app = {
    vault: { getFileByPath: (path: string) => files.get(path) ?? null },
  } as unknown as App;
  const view = {
    file: file as TFile | null,
    editor: asEditor(mock),
    containerEl: document.createElement('div'),
    getMode: (): 'source' | 'preview' => 'source',
  };
  document.body.appendChild(view.containerEl);
  const plugin = new CustomRibbonToolbarPlugin(app, {
    id: 'custom-ribbon-toolbar',
    name: 'Custom Ribbon Toolbar',
  } as never);
  plugin.settings = createDefaultConfig();
  const ctx: BuiltinContext = {
    app,
    plugin,
    view: view as MarkdownView,
    editor: asEditor(mock),
    button: view.containerEl,
  };
  return { ctx, plugin, view, file, files };
}

import { Notice } from 'obsidian';
import type { MarkdownView } from 'obsidian';
import type { PluginHost } from '../types';
import { t } from '../i18n';
import { getBuiltin } from '../actions/builtin';
import { hasTextTarget } from '../actions/format';
import { runBuiltin, runCommand } from '../actions/execute';
import { editorForView } from '../utils/view-state';
import type { PaletteItem } from './items';

/** Execute a palette item after the search modal has closed. */
export function runPaletteItem(
  plugin: PluginHost,
  view: MarkdownView,
  item: PaletteItem,
): void {
  const editor = editorForView(view);

  if (item.requiresText && !hasTextTarget(editor)) {
    new Notice(t('notice.textRequired'));
    return;
  }

  if (item.kind === 'command') {
    if (!item.commandId) {
      new Notice(t('notice.commandUnavailable', { name: item.label }));
      return;
    }
    runCommand(plugin, view, item.commandId);
    return;
  }

  const action = getBuiltin(item.builtinId);
  if (!action) {
    new Notice(t('notice.commandUnavailable', { name: item.label }));
    return;
  }
  runBuiltin(plugin, view, action, view.containerEl);
}

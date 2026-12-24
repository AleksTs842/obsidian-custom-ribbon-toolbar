import { Menu, Notice } from 'obsidian';
import type { MarkdownView } from 'obsidian';
import type { ButtonConfig, PluginHost } from '../types';
import { t } from '../i18n';
import { executeCommand, getCommand } from '../utils/commands';
import { resolveIconName } from '../utils/dom';
import { showMenuAt } from '../utils/menu';
import { editorForView } from '../utils/view-state';
import { canRunBuiltin, getBuiltin, type BuiltinAction } from './builtin';
import { hasTextTarget } from './format';
import { resolveMenuItemHotkey, resolveMenuItemIcon, resolveMenuItemLabel } from '../bar/menu';

export function runCommand(plugin: PluginHost, view: MarkdownView, commandId: string): void {
  const editor = editorForView(view);
  if (editor) editor.focus();
  const ok = executeCommand(plugin.app, commandId);
  if (!ok) {
    const name = getCommand(plugin.app, commandId)?.name ?? commandId;
    new Notice(t('notice.commandUnavailable', { name }));
    return;
  }
  const win = view.containerEl.ownerDocument.defaultView ?? window;
  if (commandId === 'markdown:toggle-preview') {
    win.setTimeout(() => plugin.refreshBars(), 80);
  } else {
    win.setTimeout(() => plugin.refreshActiveStates(), 50);
  }
}

export function runBuiltin(
  plugin: PluginHost,
  view: MarkdownView,
  action: BuiltinAction,
  buttonEl: HTMLElement,
): void {
  if (plugin.unloadSignal?.aborted) return;
  const editor = editorForView(view);
  if (!canRunBuiltin(action, editor)) {
    if (action.needsEditor !== false && !editor) new Notice(t('notice.noEditor'));
    else if (action.requiresTable) new Notice(t('notice.tableRequired'));
    else if (action.requiresSelection) new Notice(t('notice.selectionRequired'));
    else if (action.requiresTextTarget) new Notice(t('notice.textRequired'));
    return;
  }
  if (editor) editor.focus();
  try {
    const result = action.run({ app: plugin.app, plugin, view, editor, button: buttonEl });
    if (result instanceof Promise) {
      void result.catch(error => {
        console.error('Custom Ribbon Toolbar: built-in action failed', action.id, error);
        if (!plugin.unloadSignal?.aborted) new Notice(t('notice.operationFailed'));
      });
    }
    const win = view.containerEl.ownerDocument.defaultView ?? window;
    win.setTimeout(() => plugin.refreshActiveStates(), 80);
  } catch (error) {
    console.error('Custom Ribbon Toolbar: built-in action failed', action.id, error);
    if (!plugin.unloadSignal?.aborted) new Notice(t('notice.operationFailed'));
  }
}

function openButtonMenu(
  plugin: PluginHost,
  view: MarkdownView,
  config: ButtonConfig,
  buttonEl: HTMLElement,
): void {
  const menu = new Menu();
  let count = 0;
  let separator = false;
  const editor = editorForView(view);
  const hasText = hasTextTarget(editor);
  let hasSelection = false;
  try {
    hasSelection = !!editor?.somethingSelected();
  } catch {
    hasSelection = false;
  }

  for (const item of config.menuItems ?? []) {
    if (item.hidden) continue;
    if (item.kind === 'separator') {
      if (count > 0 && !separator) {
        menu.addSeparator();
        separator = true;
      }
      continue;
    }

    const label = resolveMenuItemLabel(plugin, item);
    const hotkey = resolveMenuItemHotkey(plugin, item);
    const icon = resolveMenuItemIcon(plugin, item);
    menu.addItem(menuItem => {
      menuItem.setTitle(hotkey ? `${label} — ${hotkey}` : label);
      if (icon) menuItem.setIcon(resolveIconName(icon));
      if (item.kind === 'builtin') {
        const action = getBuiltin(item.builtinId);
        if (action && !canRunBuiltin(action, editor, { hasText, hasSelection })) {
          menuItem.setDisabled(true);
        }
      } else if (item.kind === 'command' && item.requiresText && !hasText) {
        menuItem.setDisabled(true);
      }
      menuItem.onClick(() => {
        if (item.kind === 'command' && item.commandId) {
          runCommand(plugin, view, item.commandId);
          return;
        }
        if (item.kind === 'builtin') {
          const action = getBuiltin(item.builtinId);
          if (action) runBuiltin(plugin, view, action, buttonEl);
        }
      });
    });
    count += 1;
    separator = false;
  }

  if (!count) {
    menu.addItem(item => item.setTitle(t('settings.menuEmpty')).setDisabled(true));
  }

  showMenuAt(menu, buttonEl);
}

export function executeButton(
  plugin: PluginHost,
  view: MarkdownView,
  config: ButtonConfig,
  buttonEl: HTMLElement,
): void {
  if (config.kind === 'menu') {
    openButtonMenu(plugin, view, config, buttonEl);
    return;
  }

  const editor = editorForView(view);
  if (editor) editor.focus();

  if (config.kind === 'builtin') {
    const action = getBuiltin(config.builtinId);
    if (!action) {
      new Notice(t('notice.commandUnavailable', { name: config.builtinId ?? config.id }));
      return;
    }
    runBuiltin(plugin, view, action, buttonEl);
    return;
  }

  const commandId = config.commandId;
  if (!commandId) {
    new Notice(t('notice.commandUnavailable', { name: config.id }));
    return;
  }
  runCommand(plugin, view, commandId);
}

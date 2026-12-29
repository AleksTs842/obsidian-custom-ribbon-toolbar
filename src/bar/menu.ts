import type { MenuItemConfig, PluginHost } from '../types';
import { t } from '../i18n';
import { builtinCommandFullId, builtinLabel, getBuiltin, getBuiltinForCommand } from '../actions/builtin';
import { nativeTableCommand } from '../actions/table';
import { getCommand } from '../utils/commands';
import { commandHotkeyLabel } from '../utils/hotkeys';

export function resolveMenuItemLabel(plugin: PluginHost, item: MenuItemConfig): string {
  if (item.kind === 'separator') return t('settings.separator');
  if (item.label) return item.label;
  if (item.labelKey) return t(item.labelKey);
  if (item.kind === 'command' && item.commandId) {
    const action = getBuiltinForCommand(plugin, item.commandId);
    if (action) return builtinLabel(action);
    const command = getCommand(plugin.app, item.commandId);
    if (command) return command.name;
    const native = nativeTableCommand(item.commandId);
    return native ? t(native.labelKey) : item.commandId;
  }
  if (item.kind === 'builtin') {
    const action = getBuiltin(item.builtinId);
    if (action) return builtinLabel(action);
    return item.builtinId ?? t('button.menu');
  }
  return t('button.menu');
}

function headingIcon(item: MenuItemConfig): string | undefined {
  const match = /^home\.styles\.heading\.h([1-6])$/.exec(item.id);
  return match ? `heading-${match[1]}` : undefined;
}

function normalizeMenuIcon(icon: string): string {
  const legacy = /^(?:lucide-)?header-([1-6])$/i.exec(icon);
  return legacy ? `heading-${legacy[1]}` : icon;
}

export function resolveMenuItemIcon(plugin: PluginHost, item: MenuItemConfig): string | undefined {
  const defaultHeading = headingIcon(item);
  if (item.icon === null) return defaultHeading;
  if (item.icon !== undefined) return normalizeMenuIcon(item.icon);
  if (item.kind === 'command' && item.commandId) {
    return getCommand(plugin.app, item.commandId)?.icon
      ?? nativeTableCommand(item.commandId)?.icon;
  }
  if (item.kind === 'builtin') {
    return defaultHeading ?? getBuiltin(item.builtinId)?.icon;
  }
  return defaultHeading;
}

export function resolveMenuItemHotkey(plugin: PluginHost, item: MenuItemConfig): string {
  if (!plugin.settings.showHotkeys) return '';
  if (item.kind === 'command' && item.commandId) {
    return commandHotkeyLabel(plugin.app, item.commandId);
  }
  if (item.kind === 'builtin') {
    const action = getBuiltin(item.builtinId);
    return commandHotkeyLabel(plugin.app, builtinCommandFullId(plugin, action))
      || commandHotkeyLabel(plugin.app, action?.hotkeyCommandId);
  }
  return '';
}

export function menuItemKindIcon(item: MenuItemConfig): string {
  if (item.kind === 'command') return 'terminal';
  if (item.kind === 'builtin') return 'wrench';
  return 'minus';
}

import type { App, Editor, MarkdownView } from 'obsidian';
import type { ButtonConfig, MenuItemConfig, PluginHost, TabConfig } from '../types';
import {
  builtinCommandFullId,
  builtinDescription,
  getBuiltin,
  type BuiltinAction,
} from '../actions/builtin';
import {
  evaluateAvailability,
  type DisabledReason,
} from '../actions/availability';
import { hasTextTarget } from '../actions/format';
import { isEditorInTable } from '../actions/table';
import {
  defaultGroupName,
  defaultTabName,
  translationsFor,
} from '../i18n';
import {
  resolveActionLabel,
  resolveButtonDescription,
  resolveButtonHotkey,
  resolveButtonIcon,
  resolveButtonLabel,
} from '../bar/button';
import {
  resolveMenuItemHotkey,
  resolveMenuItemIcon,
  resolveMenuItemLabel,
} from '../bar/menu';
import { getCommand, invalidateCommandCache } from '../utils/commands';
import { editorForView } from '../utils/view-state';
import { visibleButtons, visibleGroups } from '../config/store';

export type PaletteItemKind = 'command' | 'builtin';
export type PaletteUnavailableReason = DisabledReason;

export interface PaletteItem {
  /** Stable dedupe key: `command:${id}` or `builtin:${id}`. */
  id: string;
  kind: PaletteItemKind;
  commandId?: string;
  builtinId?: string;
  label: string;
  icon: string;
  description: string;
  hotkey: string;
  /** `Tab · Group` or `Tab · Group · Menu`. */
  breadcrumb: string;
  /** Lowercase search haystack. */
  searchText: string;
  /** Extra guard from ButtonConfig/MenuItemConfig. */
  requiresText: boolean;
  available: boolean;
  unavailableReason: PaletteUnavailableReason;
  /** Source order for tie-breaking. */
  order: number;
}

interface PaletteContext {
  editor: Editor | null;
  hasText: boolean;
  hasSelection: boolean;
  inTable: boolean;
}

function buildContext(view: MarkdownView): PaletteContext {
  const editor = editorForView(view);
  const hasText = hasTextTarget(editor);
  let hasSelection = false;
  if (editor) {
    try {
      hasSelection = editor.somethingSelected();
    } catch {
      hasSelection = false;
    }
  }

  let inTable = false;
  if (editor) {
    try {
      inTable = isEditorInTable(editor);
    } catch {
      inTable = false;
    }
  }

  return { editor, hasText, hasSelection, inTable };
}

export function paletteBreadcrumb(
  tabName: string,
  groupName: string,
  menuLabel?: string,
): string {
  return [tabName, groupName, menuLabel].filter(Boolean).join(' · ');
}

export function paletteSearchText(parts: Array<string | null | undefined>): string {
  return parts
    .filter((part): part is string => typeof part === 'string' && part.length > 0)
    .join(' ')
    .toLowerCase();
}

function commandSearchParts(app: App, commandId: string | undefined): string[] {
  if (!commandId) return [];
  const command = getCommand(app, commandId);
  return [commandId, command?.name]
    .filter((part): part is string => typeof part === 'string' && part.length > 0);
}

function builtinSearchParts(
  plugin: PluginHost,
  action: BuiltinAction | undefined,
): string[] {
  if (!action) return [];
  return [
    action.id,
    builtinCommandFullId(plugin, action),
    ...translationsFor(action.labelKey),
    ...translationsFor(action.commandNameKey),
  ].filter((part): part is string => typeof part === 'string' && part.length > 0);
}

function buttonLabelParts(config: ButtonConfig): string[] {
  return [
    config.label,
    ...translationsFor(config.labelKey),
  ].filter((part): part is string => typeof part === 'string' && part.length > 0);
}

function menuItemLabelParts(item: MenuItemConfig): string[] {
  return [
    item.label,
    ...translationsFor(item.labelKey),
  ].filter((part): part is string => typeof part === 'string' && part.length > 0);
}

function menuItemDescription(item: MenuItemConfig): string {
  if (item.kind === 'command') return item.commandId ?? '';
  if (item.kind === 'builtin') {
    const action = getBuiltin(item.builtinId);
    return action ? builtinDescription(action) : '';
  }
  return '';
}

function availabilityFor(
  context: PaletteContext,
  builtinId: string | undefined,
  requiresText: boolean,
): Pick<PaletteItem, 'available' | 'unavailableReason'> {
  const result = evaluateAvailability(builtinId, requiresText, {
    editor: context.editor,
    hasText: context.hasText,
    hasSelection: context.hasSelection,
    inTable: context.inTable,
  });
  return {
    available: result.available,
    unavailableReason: result.reason,
  };
}

function buttonKey(config: ButtonConfig): string | null {
  if (config.kind === 'command') {
    return config.commandId ? `command:${config.commandId}` : null;
  }
  if (config.kind === 'builtin') {
    return config.builtinId ? `builtin:${config.builtinId}` : null;
  }
  return null;
}

function menuItemKey(item: MenuItemConfig): string | null {
  if (item.kind === 'command') {
    return item.commandId ? `command:${item.commandId}` : null;
  }
  if (item.kind === 'builtin') {
    return item.builtinId ? `builtin:${item.builtinId}` : null;
  }
  return null;
}

function makeButtonItem(
  plugin: PluginHost,
  config: ButtonConfig,
  tabName: string,
  groupName: string,
  context: PaletteContext,
  order: number,
): PaletteItem | null {
  if (config.kind === 'menu') return null;

  const id = buttonKey(config);
  if (!id) return null;

  const action = config.kind === 'builtin' ? getBuiltin(config.builtinId) : undefined;
  if (config.kind === 'builtin' && !action) return null;

  const label = resolveActionLabel(plugin, config);
  const icon = resolveButtonIcon(plugin, config);
  const description = resolveButtonDescription(plugin, config);
  const hotkey = resolveButtonHotkey(plugin, config);
  const requiresText = !!config.requiresText;
  const availability = availabilityFor(
    context,
    config.kind === 'builtin' ? config.builtinId : undefined,
    requiresText,
  );

  return {
    id,
    kind: config.kind,
    commandId: config.commandId,
    builtinId: config.builtinId,
    label,
    icon,
    description,
    hotkey,
    breadcrumb: paletteBreadcrumb(tabName, groupName),
    searchText: paletteSearchText([
      label,
      ...buttonLabelParts(config),
      ...(config.kind === 'command' ? commandSearchParts(plugin.app, config.commandId) : []),
      ...(config.kind === 'builtin' ? builtinSearchParts(plugin, action) : []),
      tabName,
      groupName,
      hotkey,
    ]),
    requiresText,
    ...availability,
    order,
  };
}

function makeMenuItem(
  plugin: PluginHost,
  item: MenuItemConfig,
  menuLabel: string,
  tabName: string,
  groupName: string,
  context: PaletteContext,
  order: number,
): PaletteItem | null {
  if (item.kind === 'separator' || item.hidden) return null;

  const id = menuItemKey(item);
  if (!id) return null;

  const action = item.kind === 'builtin' ? getBuiltin(item.builtinId) : undefined;
  if (item.kind === 'builtin' && !action) return null;

  const label = resolveMenuItemLabel(plugin, item);
  const icon = resolveMenuItemIcon(plugin, item) ?? 'command';
  const description = menuItemDescription(item);
  const hotkey = resolveMenuItemHotkey(plugin, item);
  const requiresText = item.kind === 'command' && item.requiresText === true;
  const availability = availabilityFor(
    context,
    item.kind === 'builtin' ? item.builtinId : undefined,
    requiresText,
  );

  return {
    id,
    kind: item.kind,
    commandId: item.commandId,
    builtinId: item.builtinId,
    label,
    icon,
    description,
    hotkey,
    breadcrumb: paletteBreadcrumb(tabName, groupName, menuLabel),
    searchText: paletteSearchText([
      label,
      ...menuItemLabelParts(item),
      ...(item.kind === 'command' ? commandSearchParts(plugin.app, item.commandId) : []),
      ...(item.kind === 'builtin' ? builtinSearchParts(plugin, action) : []),
      tabName,
      groupName,
      menuLabel,
      hotkey,
    ]),
    requiresText,
    ...availability,
    order,
  };
}

/** Build the flat, deduplicated list of actions on the given visible tabs. */
export function buildPaletteItems(
  plugin: PluginHost,
  view: MarkdownView,
  visibleTabIds: readonly string[],
): PaletteItem[] {
  invalidateCommandCache();
  const context = buildContext(view);
  const tabById = new Map<string, TabConfig>(
    plugin.settings.tabs.map(tab => [tab.id, tab]),
  );
  const tabs: TabConfig[] = [];
  const seenTabs = new Set<string>();
  for (const tabId of visibleTabIds) {
    if (seenTabs.has(tabId)) continue;
    seenTabs.add(tabId);
    const tab = tabById.get(tabId);
    if (tab && !tab.hidden) tabs.push(tab);
  }
  const items: PaletteItem[] = [];
  const seen = new Set<string>();

  for (const tab of tabs) {
    const tabName = tab.name ?? defaultTabName(tab.id);
    for (const group of visibleGroups(tab)) {
      const groupName = group.name ?? defaultGroupName(group.id);
      for (const button of visibleButtons(group)) {
        if (button.kind === 'menu') {
          const menuLabel = resolveButtonLabel(plugin, button);
          for (const menuItem of button.menuItems ?? []) {
            const item = makeMenuItem(
              plugin,
              menuItem,
              menuLabel,
              tabName,
              groupName,
              context,
              items.length,
            );
            if (!item || seen.has(item.id)) continue;
            seen.add(item.id);
            items.push(item);
          }
          continue;
        }

        const item = makeButtonItem(
          plugin,
          button,
          tabName,
          groupName,
          context,
          items.length,
        );
        if (!item || seen.has(item.id)) continue;
        seen.add(item.id);
        items.push(item);
      }
    }
  }

  return items;
}

import { Platform } from 'obsidian';
import type { App, Hotkey, Modifier } from 'obsidian';
import './obsidian-internals';
import { getCommand } from './commands';
import { t } from '../i18n';

export type { HotkeyManagerState } from './obsidian-internals';

const MAC_MODIFIERS: Record<Modifier, string> = {
  Mod: '⌘',
  Meta: '⌘',
  Ctrl: '⌃',
  Alt: '⌥',
  Shift: '⇧',
};

const KEY_LABELS: Record<string, string> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Enter: '↵',
  Escape: 'Esc',
  Backspace: 'Backspace',
  Delete: 'Del',
  PageUp: 'PgUp',
  PageDown: 'PgDn',
};

function readMap(
  app: App,
  key: 'customKeys' | 'defaultKeys',
): Record<string, Hotkey[]> | undefined {
  try {
    return app.hotkeyManager?.[key];
  } catch {
    return undefined;
  }
}

function hasOwn(record: Record<string, Hotkey[]> | undefined, commandId: string): boolean {
  return !!record && Object.prototype.hasOwnProperty.call(record, commandId);
}

/**
 * Returns assigned hotkeys for a command. customKeys override defaults even when
 * the custom list is empty, which matches Obsidian's hotkey settings behavior.
 */
export function hotkeysForCommand(app: App, commandId: string): Hotkey[] {
  const custom = readMap(app, 'customKeys');
  if (hasOwn(custom, commandId)) {
    const value = custom?.[commandId];
    return Array.isArray(value) ? value : [];
  }

  const defaults = readMap(app, 'defaultKeys');
  if (hasOwn(defaults, commandId)) {
    const value = defaults?.[commandId];
    return Array.isArray(value) ? value : [];
  }

  const command = getCommand(app, commandId);
  return Array.isArray(command?.hotkeys) ? command.hotkeys : [];
}

function pcModifier(modifier: Modifier): string {
  if (modifier === 'Mod' || modifier === 'Ctrl') return 'Ctrl';
  if (modifier === 'Meta') return Platform.isWin ? 'Win' : 'Super';
  if (modifier === 'Alt') return 'Alt';
  return 'Shift';
}

function keyLabel(key: string): string {
  if (key === ' ' || key === 'Space') return t('hotkey.space');
  const known = KEY_LABELS[key];
  if (known) return known;
  return key.length === 1 ? key.toUpperCase() : key;
}

export function formatHotkey(hotkey: Hotkey, mac = Platform.isMacOS): string {
  const modifiers = Array.isArray(hotkey.modifiers) ? hotkey.modifiers : [];
  const labels = Array.from(new Set(
    modifiers
      .map(modifier => (mac ? MAC_MODIFIERS[modifier] : pcModifier(modifier)))
      .filter(Boolean),
  ));
  const key = keyLabel(typeof hotkey.key === 'string' ? hotkey.key : '');
  return mac ? `${labels.join('')}${key}` : [...labels, key].filter(Boolean).join('+');
}

export function commandHotkeyLabel(app: App, commandId: string | undefined): string {
  if (!commandId) return '';
  const first = hotkeysForCommand(app, commandId)[0];
  return first ? formatHotkey(first) : '';
}

export function hotkeyLabelsForCommand(app: App, commandId: string): string[] {
  return Array.from(new Set(
    hotkeysForCommand(app, commandId)
      .map(hotkey => formatHotkey(hotkey))
      .filter(Boolean),
  ));
}

/**
 * Opens Obsidian's Hotkeys settings tab and filters it to the command.
 * The filter method is internal but Obsidian itself uses it for plugin hotkeys.
 */
export function openHotkeySettingsForCommand(app: App, commandId: string): boolean {
  const setting = app.setting;
  if (!setting) return false;

  try {
    setting.open?.();
    const tab = setting.openTabById?.('hotkeys');
    if (!tab?.setQuery) return false;
    tab.setQuery(commandId);
    return true;
  } catch {
    return false;
  }
}

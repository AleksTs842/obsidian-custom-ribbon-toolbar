import type { ButtonConfig, PluginHost } from '../types';
import { createDefaultConfig } from '../config/defaults';
import { getBuiltin } from '../actions/builtin';
import { getCommand } from '../utils/commands';

function matchesDefault(button: ButtonConfig, config: ButtonConfig): boolean {
  if (button.id !== config.id || button.kind !== config.kind) return false;
  if (button.kind === 'command' && button.commandId !== config.commandId) return false;
  if (button.kind === 'builtin' && button.builtinId !== config.builtinId) return false;
  return true;
}

export function defaultIconForButton(plugin: PluginHost, config: ButtonConfig): string {
  const defaults = createDefaultConfig();
  for (const tab of defaults.tabs) {
    for (const group of tab.groups) {
      for (const button of group.buttons) {
        if (matchesDefault(button, config)) return button.icon;
      }
    }
  }
  for (const button of defaults.reading.buttons) {
    if (matchesDefault(button, config)) return button.icon;
  }

  if (config.kind === 'builtin') return getBuiltin(config.builtinId)?.icon ?? 'command';
  if (config.kind === 'command') {
    if (!config.commandId) return 'command';
    return getCommand(plugin.app, config.commandId)?.icon ?? 'command';
  }
  return 'menu';
}

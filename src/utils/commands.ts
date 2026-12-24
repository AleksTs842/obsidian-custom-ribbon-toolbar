import type { App, Command } from 'obsidian';
import './obsidian-internals';

interface CommandCache {
  app: App;
  at: number;
  commands: Command[];
}

let commandCache: CommandCache | null = null;

export function listCommands(app: App, force = false): Command[] {
  const now = Date.now();
  if (!force && commandCache && commandCache.app === app && now - commandCache.at < 5000) {
    return commandCache.commands;
  }

  const manager = app.commands;
  let commands: Command[] = [];
  if (manager) {
    if (typeof manager.listCommands === 'function') {
      try {
        const result = manager.listCommands();
        commands = Array.isArray(result) ? result : [];
      } catch {
        commands = [];
      }
    }
    if (!commands.length && manager.commands) commands = Object.values(manager.commands);
  }

  commandCache = { app, at: now, commands };
  return commands;
}

export function invalidateCommandCache(): void {
  commandCache = null;
}

export function getCommand(app: App, commandId: string): Command | undefined {
  return listCommands(app).find(command => command.id === commandId);
}

export function executeCommand(app: App, commandId: string): boolean {
  const manager = app.commands;
  if (!manager || typeof manager.executeCommandById !== 'function') return false;
  try {
    return manager.executeCommandById(commandId);
  } catch {
    return false;
  }
}

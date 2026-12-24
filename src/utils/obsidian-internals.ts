import type { Command, Hotkey } from 'obsidian';

// Undocumented host APIs; guarded by callers.

export interface HotkeyManagerState {
  customKeys?: Record<string, Hotkey[]>;
  defaultKeys?: Record<string, Hotkey[]>;
}

type CommandMap = Record<string, Command>;

declare module 'obsidian' {
  interface App {
    commands?: CommandManager;
    setting?: SettingManager;
    hotkeyManager?: HotkeyManagerState;
  }

  interface CommandManager {
    executeCommandById?(id: string): boolean;
    listCommands?(): Command[];
    commands?: CommandMap;
  }

  interface SettingTabHandle {
    setQuery?(query: string): void;
  }

  interface SettingManager {
    open?(): void;
    openTabById?(id: string): SettingTabHandle | undefined;
  }
}

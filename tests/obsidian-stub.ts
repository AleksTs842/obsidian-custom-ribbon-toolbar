/* Minimal Obsidian API stub for jsdom smoke tests. */
import { StateField, type Extension } from '@codemirror/state';
import { MockEditor } from './editor-stub';

export const editorInfoField = StateField.define<unknown>({
  create: () => undefined,
  update: value => value,
});

export class Component {
  load(): void {}
  unload(): void {}
}

export class Plugin extends Component {
  app: App;
  manifest: { id: string; name: string };
  private data: unknown = null;
  commands: unknown[] = [];
  settingTabs: unknown[] = [];
  events: unknown[] = [];
  editorExtensions: Extension[] = [];

  constructor(app: App, manifest?: { id: string; name: string }) {
    super();
    this.app = app;
    this.manifest = manifest ?? { id: 'custom-ribbon-toolbar', name: 'Custom Ribbon Toolbar' };
  }

  addCommand(command: unknown): unknown {
    this.commands.push(command);
    return command;
  }

  addSettingTab(tab: unknown): void {
    this.settingTabs.push(tab);
  }

  registerEvent(event: unknown): unknown {
    this.events.push(event);
    return event;
  }

  registerMarkdownPostProcessor(): void {}

  registerEditorExtension(extension: Extension): void {
    this.editorExtensions.push(extension);
  }

  registerDomEvent(): void {}

  async loadData(): Promise<unknown> {
    return this.data;
  }

  async saveData(data: unknown): Promise<void> {
    this.data = data;
  }
}

export class PluginSettingTab {
  app: App;
  plugin: Plugin;
  containerEl: HTMLElement;

  constructor(app: App, plugin: Plugin) {
    this.app = app;
    this.plugin = plugin;
    this.containerEl = document.createElement('div');
    document.body.appendChild(this.containerEl);
  }

  display(): void {}

  hide(): void {}

  update(): void {}
}

interface DropdownStub {
  addOption(value: string, label: string): DropdownStub;
  setValue(value: string): DropdownStub;
  onChange(callback: (value: string) => void): DropdownStub;
}

interface ToggleStub {
  setValue(value: boolean): ToggleStub;
  onChange(callback: (value: boolean) => void): ToggleStub;
}

interface ButtonStub {
  setButtonText(text: string): ButtonStub;
  setWarning(): ButtonStub;
  setDestructive(): ButtonStub;
  setCta(): ButtonStub;
  onClick(callback: () => void): ButtonStub;
}

interface ExtraButtonStub {
  setIcon(icon: string): ExtraButtonStub;
  setTooltip(tooltip: string): ExtraButtonStub;
  onClick(callback: () => void): ExtraButtonStub;
}

export class Setting {
  settingEl: HTMLElement;

  constructor(containerEl: HTMLElement) {
    this.settingEl = document.createElement('div');
    containerEl.appendChild(this.settingEl);
  }

  setName(): this {
    return this;
  }

  setDesc(): this {
    return this;
  }

  setHeading(): this {
    return this;
  }

  addDropdown(callback: (dropdown: DropdownStub) => void): this {
    const dropdown: DropdownStub = {
      addOption: () => dropdown,
      setValue: () => dropdown,
      onChange: () => dropdown,
    };
    callback(dropdown);
    return this;
  }

  addToggle(callback: (toggle: ToggleStub) => void): this {
    const toggle: ToggleStub = {
      setValue: () => toggle,
      onChange: () => toggle,
    };
    callback(toggle);
    return this;
  }

  addButton(callback: (button: ButtonStub) => void): this {
    const element = this.settingEl.ownerDocument.createElement('button');
    this.settingEl.appendChild(element);
    const button: ButtonStub = {
      setButtonText: text => { element.textContent = text; return button; },
      setWarning: () => { element.classList.add('mod-warning'); return button; },
      setDestructive: () => { element.classList.add('mod-destructive'); return button; },
      setCta: () => { element.classList.add('mod-cta'); return button; },
      onClick: handler => { element.addEventListener('click', handler); return button; },
    };
    callback(button);
    return this;
  }

  addExtraButton(callback: (button: ExtraButtonStub) => void): this {
    const button: ExtraButtonStub = {
      setIcon: () => button,
      setTooltip: () => button,
      onClick: () => button,
    };
    callback(button);
    return this;
  }
}

export class Modal {
  app: App;
  modalEl: HTMLElement;
  titleEl: HTMLElement;
  contentEl: HTMLElement;

  constructor(app: App) {
    this.app = app;
    this.modalEl = document.createElement('div');
    this.titleEl = document.createElement('div');
    this.contentEl = document.createElement('div');
    this.modalEl.append(this.titleEl, this.contentEl);
  }

  open(): void {
    document.body.appendChild(this.modalEl);
    this.onOpen();
  }

  close(): void {
    this.onClose();
    this.modalEl.remove();
  }

  onOpen(): void {}

  onClose(): void {}
}

export class TAbstractFile {
  path = '';
  name = '';
  parent: TFolder | null = null;
}

export class TFile extends TAbstractFile {
  basename = '';
  extension = '';
  stat = { ctime: 0, mtime: 0, size: 0 };
}

export class TFolder extends TAbstractFile {
  children: TAbstractFile[] = [];

  isRoot(): boolean {
    return this.path === '/';
  }
}

export class SuggestModal<T> extends Modal {
  limit = 50;
  emptyStateText = '';
  inputEl = document.createElement('input');
  resultContainerEl = document.createElement('div');

  setPlaceholder(_placeholder: string): void {}

  setInstructions(_instructions: unknown): void {}

  getSuggestions(_query: string): T[] | Promise<T[]> {
    return [];
  }

  renderSuggestion(_item: T, _el: HTMLElement): void {}

  onChooseSuggestion(_item: T, _evt: MouseEvent | KeyboardEvent): void {}

  selectSuggestion(item: T, evt: MouseEvent | KeyboardEvent): void {
    this.onChooseSuggestion(item, evt);
  }
}

export class FuzzySuggestModal<T> extends Modal {
  limit = 50;
  emptyStateText = '';
  inputEl = document.createElement('input');
  resultContainerEl = document.createElement('div');

  setPlaceholder(_placeholder: string): void {}

  setInstructions(_instructions: unknown): void {}

  getItems(): T[] {
    return [];
  }

  getItemText(_item: T): string {
    return '';
  }

  onChooseItem(_item: T, _evt?: MouseEvent | KeyboardEvent): void {}
}

export function prepareFuzzySearch(query: string) {
  const needle = query.trim().toLowerCase();
  return (text: string) => {
    if (!needle) return { score: 0, matches: [] };
    const index = text.toLowerCase().indexOf(needle);
    return index >= 0 ? { score: -index, matches: [] } : null;
  };
}

export class Notice {
  static messages: string[] = [];

  constructor(message: string) {
    Notice.messages.push(message);
    console.log('[Notice]', message);
  }
}

export class MenuItemStub {
  title = '';
  icon = '';
  checked = false;
  disabled = false;
  click: (() => void) | null = null;

  setTitle(title: string): this {
    this.title = title;
    return this;
  }

  setIcon(icon: string): this {
    this.icon = icon;
    return this;
  }

  setChecked(checked: boolean): this {
    this.checked = checked;
    return this;
  }

  setDisabled(disabled = true): this {
    this.disabled = disabled;
    return this;
  }

  setSubmenu(): this {
    return this;
  }

  onClick(callback: () => void): this {
    this.click = callback;
    return this;
  }
}

export class Menu {
  static last: Menu | null = null;

  items: MenuItemStub[] = [];
  separators = 0;
  position: { x: number; y: number } | null = null;
  hidden = false;
  private hideCallbacks: Array<() => unknown> = [];

  constructor() {
    Menu.last = this;
  }

  addItem(callback: (item: MenuItemStub) => void): this {
    const item = new MenuItemStub();
    this.items.push(item);
    callback(item);
    return this;
  }

  addSeparator(): this {
    this.separators += 1;
    return this;
  }

  showAtPosition(position: { x: number; y: number }, _doc?: Document): this {
    this.position = position;
    this.hidden = false;
    return this;
  }

  hide(): this {
    if (this.hidden) return this;
    this.hidden = true;
    const callbacks = this.hideCallbacks.splice(0);
    for (const callback of callbacks) callback();
    return this;
  }

  onHide(callback: () => unknown): void {
    this.hideCallbacks.push(callback);
  }

  showAtMouseEvent(): void {}
}

export class SettingPage {
  rootEl: HTMLElement;
  titlebarEl: HTMLElement;
  containerEl: HTMLElement;
  title = '';

  constructor() {
    this.rootEl = document.createElement('div');
    this.titlebarEl = document.createElement('div');
    this.containerEl = document.createElement('div');
    this.rootEl.append(this.titlebarEl, this.containerEl);
  }

  display(): void {}

  hide(): void {}
}

export class MarkdownView {
  app: App;
  containerEl: HTMLElement;
  contentEl: HTMLElement;
  file: { path: string; basename: string; extension: string } | null;
  editor: MockEditor;
  private mode: 'source' | 'preview' = 'source';
  private source = false;
  private data = '';

  constructor(app?: App) {
    this.app = app ?? ({} as App);
    this.containerEl = document.createElement('div');
    this.contentEl = document.createElement('div');
    this.containerEl.appendChild(this.contentEl);
    this.file = { path: 'Test.md', basename: 'Test', extension: 'md' };
    this.editor = new MockEditor('');
  }

  getMode(): 'source' | 'preview' {
    return this.mode;
  }

  setMode(mode: 'source' | 'preview', source = false): void {
    this.mode = mode;
    this.source = source;
  }

  getState(): Record<string, unknown> {
    return { mode: this.mode, source: this.mode === 'source' ? this.source : false };
  }

  async setState(state?: Record<string, unknown>): Promise<void> {
    if (state?.mode === 'source' || state?.mode === 'preview') this.mode = state.mode;
    if (typeof state?.source === 'boolean') this.source = state.source;
  }

  getViewData(): string {
    return this.data;
  }
}

export const Platform = {
  isDesktop: true,
  isDesktopApp: true,
  isMobile: false,
  isPhone: false,
  isTablet: false,
  isMacOS: false,
  isWin: true,
  isLinux: false,
};

export function getLanguage(): string {
  return 'en';
}

export function normalizePath(path: string): string {
  return path.normalize('NFC').replace(/\u00a0/g, ' ').replace(/[\\/]+/g, '/').replace(/^\/+|\/+$/g, '');
}

const ICONS = [
  'bold', 'italic', 'underline', 'strikethrough', 'superscript', 'subscript',
  'highlighter', 'eraser', 'search', 'replace', 'table', 'sigma', 'link', 'unlink',
  'file-symlink', 'code', 'square-code', 'info', 'message-square', 'minus',
  'pencil', 'book-open', 'list-tree', 'clipboard-list', 'chevrons-down-up',
  'chevrons-up-down', 'settings', 'undo-2', 'redo-2', 'scissors', 'copy',
  'clipboard-paste', 'heading', 'list', 'list-ordered', 'list-checks',
  'align-left', 'align-center', 'align-right', 'align-justify',
  'indent-decrease', 'indent-increase', 'quote', 'command', 'x', 'trash-2',
  'arrow-up', 'arrow-down', 'eye', 'eye-off', 'grip-vertical', 'refresh-cw',
  'terminal', 'wrench', 'folder-plus', 'ellipsis', 'chevron-right', 'chevron-down',
  'arrow-left', 'arrow-right', 'arrow-right-left', 'plus', 'pin', 'pin-off', 'code-2',
  'message-square-off', 'baseline', 'paint-bucket', 'a-large-small', 'type', 'calendar', 'case-upper', 'panel-top',
  'pipette', 'folder', 'file-text', 'flame', 'check', 'check-circle', 'help-circle',
  'alert-triangle', 'zap', 'bug', 'paintbrush', 'shapes',
  'combine',
  'arrow-up-from-line', 'arrow-down-from-line', 'arrow-left-from-line', 'arrow-right-from-line',
  'sort-asc', 'sort-desc', 'git-compare-arrows', 'move-3d', 'fold-vertical',
  'case-lower', 'case-sensitive', 'arrow-up-down',
  'highlight-red', 'highlight-orange', 'highlight-yellow', 'highlight-green', 'highlight-blue', 'highlight-purple',
];

const ADDED_ICONS = new Set<string>();

export function addIcon(iconId: string, _svgContent: string): void {
  ADDED_ICONS.add(iconId);
}

export function removeIcon(iconId: string): void {
  ADDED_ICONS.delete(iconId);
}

export function getIconIds(): string[] {
  // Obsidian 1.15 returns Lucide icons with the `lucide-` prefix.
  return [
    ...ICONS.map(icon => `lucide-${icon}`),
    ...Array.from(ADDED_ICONS),
    'document',
  ];
}

export function setIcon(parent: HTMLElement, icon: string): void {
  parent.textContent = icon;
  parent.dataset.icon = icon;
}

export function setTooltip(el: HTMLElement, tooltip: string): void {
  el.setAttribute('title', tooltip);
}

export function parseYaml(value: string): unknown {
  const result: Record<string, string> = {};
  for (const line of value.split('\n')) {
    const match = /^([^:]+):\s*(.*)$/.exec(line.trim());
    if (match) result[match[1]] = match[2];
  }
  return result;
}

export interface MockHotkey {
  modifiers: Array<'Mod' | 'Ctrl' | 'Meta' | 'Shift' | 'Alt'>;
  key: string;
}

export interface MockHotkeyManager {
  customKeys?: Record<string, MockHotkey[]>;
  defaultKeys?: Record<string, MockHotkey[]>;
}

export interface App {
  commands?: {
    executeCommandById?(id: string): boolean;
    listCommands?(): Array<{ id: string; name: string; icon?: string }>;
    commands?: Record<string, { id: string; name: string; icon?: string }>;
  };
  setting?: {
    open?(): void;
    openTabById?(id: string): void;
  };
  hotkeyManager?: MockHotkeyManager;
  workspace?: unknown;
  vault?: unknown;
  metadataCache?: unknown;
}

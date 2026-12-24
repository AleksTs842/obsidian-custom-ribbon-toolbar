import type { Command } from 'obsidian';
import type { ButtonConfig, ButtonSize, GroupConfig, MenuItemConfig, PluginData, TabConfig } from '../types';
import type { BuiltinAction } from '../actions/builtin';
import { findButton, findGroup, newId } from '../config/store';
import { cloneData } from '../config/defaults';

function uniqueId(prefix: string, used: Set<string>): string {
  let id = newId(prefix);
  while (used.has(id)) id = newId(prefix);
  used.add(id);
  return id;
}

function buttonIds(tab: TabConfig): Set<string> {
  const ids = new Set<string>();
  for (const group of tab.groups) {
    for (const button of group.buttons) ids.add(button.id);
  }
  return ids;
}

function allButtonIds(data: PluginData): Set<string> {
  const ids = new Set<string>();
  for (const tab of data.tabs) {
    for (const id of buttonIds(tab)) ids.add(id);
  }
  return ids;
}

function groupIds(data: PluginData): Set<string> {
  const ids = new Set<string>();
  for (const tab of data.tabs) {
    for (const group of tab.groups) ids.add(group.id);
  }
  return ids;
}

function readingButtonIds(data: PluginData): Set<string> {
  return new Set(data.reading.buttons.map(button => button.id));
}

function floatingButtonIds(data: PluginData): Set<string> {
  return new Set(data.floating.buttons.map(button => button.id));
}

function uniqueMenuId(used: Set<string>): string {
  let id = newId('menu-item');
  while (used.has(id)) id = newId('menu-item');
  used.add(id);
  return id;
}

function keepContextTabsLast(tabs: TabConfig[]): void {
  const contextIndexes = tabs
    .map((tab, index) => tab.context === 'table' ? index : -1)
    .filter(index => index >= 0);
  const last = contextIndexes[contextIndexes.length - 1];
  if (last === undefined || last === tabs.length - 1) return;
  const [contextTab] = tabs.splice(last, 1);
  tabs.push(contextTab);
}

export function addTab(data: PluginData, name?: string): TabConfig {
  const used = new Set(data.tabs.map(tab => tab.id));
  const tab: TabConfig = {
    id: uniqueId('tab', used),
    hidden: false,
    groups: [],
  };
  if (name?.trim()) tab.name = name.trim();
  data.tabs.push(tab);
  keepContextTabsLast(data.tabs);
  return tab;
}

export function addGroup(data: PluginData, tab: TabConfig, name?: string): GroupConfig {
  const used = groupIds(data);
  const group: GroupConfig = {
    id: uniqueId('group', used),
    hidden: false,
    buttons: [],
  };
  if (name?.trim()) group.name = name.trim();
  tab.groups.push(group);
  return group;
}

function defaultSize(group: GroupConfig): ButtonSize {
  return group.buttons[0]?.size ?? 'small';
}

export function addCommandButton(data: PluginData, group: GroupConfig, command: Command): ButtonConfig {
  const used = allButtonIds(data);
  const config: ButtonConfig = {
    id: uniqueId('button', used),
    kind: 'command',
    commandId: command.id,
    icon: command.icon ?? 'command',
    size: defaultSize(group),
    hidden: false,
  };
  group.buttons.push(config);
  return config;
}

export function addBuiltinButton(data: PluginData, group: GroupConfig, action: BuiltinAction): ButtonConfig {
  const used = allButtonIds(data);
  const config: ButtonConfig = {
    id: uniqueId('button', used),
    kind: 'builtin',
    builtinId: action.id,
    icon: action.icon,
    size: defaultSize(group),
    hidden: false,
  };
  group.buttons.push(config);
  return config;
}

export function addMenuButton(data: PluginData, group: GroupConfig): ButtonConfig {
  const used = allButtonIds(data);
  const config: ButtonConfig = {
    id: uniqueId('button', used),
    kind: 'menu',
    menuItems: [],
    icon: 'menu',
    labelKey: 'button.menu',
    hintKey: 'hint.menu',
    size: 'small',
    hidden: false,
  };
  group.buttons.push(config);
  return config;
}

export function addReadingCommandButton(data: PluginData, command: Command): ButtonConfig {
  const config: ButtonConfig = {
    id: uniqueId('reading-button', readingButtonIds(data)),
    kind: 'command',
    commandId: command.id,
    icon: command.icon ?? 'command',
    size: 'small',
    hidden: false,
  };
  data.reading.buttons.push(config);
  return config;
}

export function addReadingBuiltinButton(data: PluginData, action: BuiltinAction): ButtonConfig {
  const config: ButtonConfig = {
    id: uniqueId('reading-button', readingButtonIds(data)),
    kind: 'builtin',
    builtinId: action.id,
    icon: action.icon,
    size: 'small',
    hidden: false,
  };
  data.reading.buttons.push(config);
  return config;
}

export function addReadingMenuButton(data: PluginData, items: MenuItemConfig[]): ButtonConfig {
  const config: ButtonConfig = {
    id: uniqueId('reading-button', readingButtonIds(data)),
    kind: 'menu',
    menuItems: items,
    icon: 'menu',
    labelKey: 'button.menu',
    hintKey: 'hint.menu',
    size: 'small',
    hidden: false,
  };
  data.reading.buttons.push(config);
  return config;
}

export function addFloatingCommandButton(data: PluginData, command: Command): ButtonConfig {
  const config: ButtonConfig = {
    id: uniqueId('floating-button', floatingButtonIds(data)),
    kind: 'command',
    commandId: command.id,
    icon: command.icon ?? 'command',
    size: 'small',
    hidden: false,
  };
  data.floating.buttons.push(config);
  return config;
}

export function addFloatingBuiltinButton(data: PluginData, action: BuiltinAction): ButtonConfig {
  const config: ButtonConfig = {
    id: uniqueId('floating-button', floatingButtonIds(data)),
    kind: 'builtin',
    builtinId: action.id,
    icon: action.icon,
    size: 'small',
    hidden: false,
  };
  data.floating.buttons.push(config);
  return config;
}

export function addFloatingMenuButton(data: PluginData, items: MenuItemConfig[]): ButtonConfig {
  const config: ButtonConfig = {
    id: uniqueId('floating-button', floatingButtonIds(data)),
    kind: 'menu',
    menuItems: items,
    icon: 'menu',
    labelKey: 'button.menu',
    hintKey: 'hint.menu',
    size: 'small',
    hidden: false,
  };
  data.floating.buttons.push(config);
  return config;
}

export function copyButtonToGroup(
  data: PluginData,
  buttonId: string,
  targetGroupId: string,
): ButtonConfig | null {
  const found = findButton(data, buttonId);
  const target = data.tabs
    .flatMap(tab => tab.groups)
    .find(group => group.id === targetGroupId);
  if (!found || !target || found.group === target) return null;

  const copy = cloneData(found.button);
  copy.id = uniqueId('button', allButtonIds(data));
  delete copy.breakAfter;
  target.buttons.push(copy);
  return copy;
}

function groupSuffix(id: string): string {
  return id.includes('.') ? id.slice(id.lastIndexOf('.') + 1) : id;
}

function copyGroupId(data: PluginData, targetTab: TabConfig, sourceId: string): string {
  const used = groupIds(data);
  const suffix = groupSuffix(sourceId) || 'group';
  let index = 1;
  let id = `${targetTab.id}.${suffix}`;
  while (used.has(id)) {
    index += 1;
    id = `${targetTab.id}.${index}.${suffix}`;
  }
  return id;
}

export function copyGroupToTab(
  data: PluginData,
  groupId: string,
  targetTabId: string,
): GroupConfig | null {
  const found = findGroup(data, groupId);
  const target = data.tabs.find(tab => tab.id === targetTabId);
  if (!found || !target || found.tab === target) return null;

  const copy = cloneData(found.group);
  copy.id = copyGroupId(data, target, found.group.id);
  if (found.group.name) copy.name = found.group.name;
  const usedButtons = allButtonIds(data);
  for (const button of copy.buttons) {
    button.id = uniqueId('button', usedButtons);
  }
  target.groups.push(copy);
  return copy;
}

export function menuItemFromButton(
  button: ButtonConfig,
  used: Set<string>,
): MenuItemConfig | null {
  if (button.kind === 'menu') return null;
  if (button.kind === 'command' && !button.commandId) return null;
  if (button.kind === 'builtin' && !button.builtinId) return null;

  const item: MenuItemConfig = {
    id: uniqueMenuId(used),
    kind: button.kind,
  };
  if (button.commandId) item.commandId = button.commandId;
  if (button.builtinId) item.builtinId = button.builtinId;
  if (button.kind === 'command' && button.requiresText) item.requiresText = true;
  if (button.icon && button.icon !== 'command') item.icon = button.icon;
  if (button.label) item.label = button.label;
  if (button.labelKey !== undefined) item.labelKey = button.labelKey;
  return item;
}

function menuItemIds(button: ButtonConfig): Set<string> {
  return new Set((button.menuItems ?? []).map(item => item.id));
}

export function copyButtonToMenu(
  data: PluginData,
  buttonId: string,
  targetMenuButtonId: string,
): MenuItemConfig | null {
  const found = findButton(data, buttonId);
  const target = findButton(data, targetMenuButtonId)?.button;
  if (!found || !target || target.kind !== 'menu') return null;

  const item = menuItemFromButton(found.button, menuItemIds(target));
  if (!item) return null;
  target.menuItems = [...(target.menuItems ?? []), item];
  return item;
}

export function moveButtonToMenu(
  data: PluginData,
  buttonId: string,
  targetMenuButtonId: string,
): MenuItemConfig | null {
  const found = findButton(data, buttonId);
  const target = findButton(data, targetMenuButtonId)?.button;
  if (!found || !target || target.kind !== 'menu' || found.button.kind === 'menu') return null;

  const item = menuItemFromButton(found.button, menuItemIds(target));
  if (!item) return null;
  target.menuItems = [...(target.menuItems ?? []), item];
  deleteButton(data, buttonId);
  return item;
}

export function removeButtonsFromRibbon(data: PluginData, buttonIds: string[]): number {
  const ids = new Set(buttonIds);
  let removed = 0;
  for (const tab of data.tabs) {
    for (const group of tab.groups) {
      const before = group.buttons.length;
      group.buttons = group.buttons.filter(button => !ids.has(button.id));
      removed += before - group.buttons.length;
    }
  }
  return removed;
}

export function changeButtonCommand(button: ButtonConfig, command: Command): void {
  button.kind = 'command';
  button.commandId = command.id;
  button.builtinId = undefined;
  button.menuItems = undefined;
  button.labelKey = null;
  button.hint = undefined;
  button.hintKey = null;
  button.icon = command.icon ?? 'command';
}

export function changeButtonBuiltin(button: ButtonConfig, action: BuiltinAction): void {
  button.kind = 'builtin';
  button.builtinId = action.id;
  button.commandId = undefined;
  button.menuItems = undefined;
  button.labelKey = null;
  button.hint = undefined;
  button.hintKey = null;
  button.icon = action.icon;
  delete button.requiresText;
}

export function moveReadingButtonToIndex(data: PluginData, buttonId: string, targetIndex: number): boolean {
  const from = data.reading.buttons.findIndex(button => button.id === buttonId);
  if (from < 0) return false;
  moveWithin(data.reading.buttons, from, targetIndex);
  return true;
}

export function moveReadingButtonBy(data: PluginData, buttonId: string, direction: -1 | 1): boolean {
  const index = data.reading.buttons.findIndex(button => button.id === buttonId);
  if (index < 0) return false;
  const target = index + direction;
  if (target < 0 || target >= data.reading.buttons.length) return false;
  const [button] = data.reading.buttons.splice(index, 1);
  data.reading.buttons.splice(target, 0, button);
  return true;
}

export function deleteReadingButton(data: PluginData, buttonId: string): boolean {
  const index = data.reading.buttons.findIndex(button => button.id === buttonId);
  if (index < 0) return false;
  data.reading.buttons.splice(index, 1);
  return true;
}

export function moveFloatingButtonToIndex(
  data: PluginData,
  buttonId: string,
  targetIndex: number,
): boolean {
  const from = data.floating.buttons.findIndex(button => button.id === buttonId);
  if (from < 0) return false;
  moveWithin(data.floating.buttons, from, targetIndex);
  return true;
}

export function moveFloatingButtonBy(
  data: PluginData,
  buttonId: string,
  direction: -1 | 1,
): boolean {
  const index = data.floating.buttons.findIndex(button => button.id === buttonId);
  if (index < 0) return false;
  const target = index + direction;
  if (target < 0 || target >= data.floating.buttons.length) return false;
  const [button] = data.floating.buttons.splice(index, 1);
  data.floating.buttons.splice(target, 0, button);
  return true;
}

export function deleteFloatingButton(data: PluginData, buttonId: string): boolean {
  const index = data.floating.buttons.findIndex(button => button.id === buttonId);
  if (index < 0) return false;
  data.floating.buttons.splice(index, 1);
  return true;
}

function moveWithin<T>(array: T[], from: number, to: number): void {
  if (from < 0 || from >= array.length) return;
  const [item] = array.splice(from, 1);
  const index = Math.max(0, Math.min(to > from ? to - 1 : to, array.length));
  array.splice(index, 0, item);
}

export function moveTabToIndex(data: PluginData, tabId: string, targetIndex: number): boolean {
  const from = data.tabs.findIndex(tab => tab.id === tabId);
  if (from < 0) return false;
  if (data.tabs[from].context === 'table') return false;
  moveWithin(data.tabs, from, targetIndex);
  keepContextTabsLast(data.tabs);
  return true;
}

export function moveGroupToIndex(
  data: PluginData,
  groupId: string,
  targetTabId: string,
  targetIndex: number,
): boolean {
  const found = findGroup(data, groupId);
  const targetTab = data.tabs.find(tab => tab.id === targetTabId);
  if (!found || !targetTab) return false;

  const sameTab = found.tab === targetTab;
  const from = found.tab.groups.findIndex(group => group.id === groupId);
  if (from >= 0) found.tab.groups.splice(from, 1);
  let index = targetIndex;
  if (sameTab && from >= 0 && from < targetIndex) index -= 1;
  index = Math.max(0, Math.min(index, targetTab.groups.length));
  targetTab.groups.splice(index, 0, found.group);
  return true;
}

export function moveGroupToTab(data: PluginData, groupId: string, targetTabId: string): boolean {
  const targetTab = data.tabs.find(tab => tab.id === targetTabId);
  if (!targetTab) return false;
  return moveGroupToIndex(data, groupId, targetTabId, targetTab.groups.length);
}

export function moveButtonToIndex(
  data: PluginData,
  buttonId: string,
  targetGroupId: string,
  targetIndex: number,
): boolean {
  const found = findButton(data, buttonId);
  const target = data.tabs
    .flatMap(tab => tab.groups)
    .find(group => group.id === targetGroupId);
  if (!found || !target) return false;

  const sameGroup = found.group === target;
  const from = found.group.buttons.findIndex(button => button.id === buttonId);
  if (from >= 0) found.group.buttons.splice(from, 1);
  if (!sameGroup) delete found.button.breakAfter;
  let index = targetIndex;
  if (sameGroup && from >= 0 && from < targetIndex) index -= 1;
  index = Math.max(0, Math.min(index, target.buttons.length));
  target.buttons.splice(index, 0, found.button);
  return true;
}

export function moveButtonToGroup(data: PluginData, buttonId: string, targetGroupId: string): boolean {
  const target = data.tabs
    .flatMap(tab => tab.groups)
    .find(group => group.id === targetGroupId);
  if (!target) return false;
  return moveButtonToIndex(data, buttonId, targetGroupId, target.buttons.length);
}

export function moveTabBy(data: PluginData, tabId: string, direction: -1 | 1): boolean {
  const index = data.tabs.findIndex(tab => tab.id === tabId);
  if (index < 0) return false;
  if (data.tabs[index].context === 'table') return false;
  const target = index + direction;
  if (target < 0 || target >= data.tabs.length) return false;
  if (data.tabs[target].context === 'table') return false;
  const [tab] = data.tabs.splice(index, 1);
  data.tabs.splice(target, 0, tab);
  keepContextTabsLast(data.tabs);
  return true;
}

export function moveGroupBy(data: PluginData, groupId: string, direction: -1 | 1): boolean {
  const found = findGroup(data, groupId);
  if (!found) return false;
  const index = found.tab.groups.findIndex(group => group.id === groupId);
  const target = index + direction;
  if (target < 0 || target >= found.tab.groups.length) return false;
  const [group] = found.tab.groups.splice(index, 1);
  found.tab.groups.splice(target, 0, group);
  return true;
}

export function moveButtonBy(data: PluginData, buttonId: string, direction: -1 | 1): boolean {
  const found = findButton(data, buttonId);
  if (!found) return false;
  const index = found.group.buttons.findIndex(button => button.id === buttonId);
  const target = index + direction;
  if (target < 0 || target >= found.group.buttons.length) return false;
  const [button] = found.group.buttons.splice(index, 1);
  found.group.buttons.splice(target, 0, button);
  return true;
}

export function deleteTabMoveGroups(data: PluginData, tabId: string, targetTabId: string): boolean {
  const index = data.tabs.findIndex(tab => tab.id === tabId);
  const target = data.tabs.find(tab => tab.id === targetTabId);
  if (index < 0 || !target || tabId === targetTabId) return false;
  if (data.tabs[index].context === 'table') return false;
  const [tab] = data.tabs.splice(index, 1);
  const used = new Set(target.groups.map(group => group.id));
  for (const group of tab.groups) {
    if (used.has(group.id)) group.id = uniqueId('group', used);
    target.groups.push(group);
  }
  return true;
}

export function deleteTabAll(data: PluginData, tabId: string): boolean {
  const index = data.tabs.findIndex(tab => tab.id === tabId);
  if (index < 0) return false;
  if (data.tabs[index].context === 'table') return false;
  data.tabs.splice(index, 1);
  return true;
}

export function deleteGroupMoveButtons(data: PluginData, groupId: string, targetGroupId: string): boolean {
  const found = findGroup(data, groupId);
  const target = data.tabs
    .flatMap(tab => tab.groups)
    .find(group => group.id === targetGroupId);
  if (!found || !target || groupId === targetGroupId) return false;
  const index = found.tab.groups.findIndex(group => group.id === groupId);
  const [group] = found.tab.groups.splice(index, 1);
  const used = new Set(target.buttons.map(button => button.id));
  for (const button of group.buttons) {
    if (used.has(button.id)) button.id = uniqueId('button', used);
    delete button.breakAfter;
    target.buttons.push(button);
  }
  return true;
}

export function deleteGroupAll(data: PluginData, groupId: string): boolean {
  const found = findGroup(data, groupId);
  if (!found) return false;
  const index = found.tab.groups.findIndex(group => group.id === groupId);
  if (index < 0) return false;
  found.tab.groups.splice(index, 1);
  return true;
}

export function deleteButton(data: PluginData, buttonId: string): boolean {
  const found = findButton(data, buttonId);
  if (!found) return false;
  const index = found.group.buttons.findIndex(button => button.id === buttonId);
  if (index < 0) return false;
  found.group.buttons.splice(index, 1);
  return true;
}

export { buttonIds, groupIds };

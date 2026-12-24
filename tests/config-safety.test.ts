import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { createDefaultConfig } from '../src/config/defaults';
import { findButton, findGroup, normalizeData } from '../src/config/store';
import {
  EXPORT_FORMAT,
  EXPORT_FORMAT_VERSION,
  EXPORT_SCHEMA_VERSION,
  mergePanelData,
  parseSettingsFile,
  serializeSettings,
} from '../src/config/transfer';
import { parseChainsFile, CHAINS_EXPORT_FORMAT, CHAINS_FORMAT_VERSION } from '../src/chains/transfer';
import {
  addBuiltinButton,
  addCommandButton,
  addGroup,
  addMenuButton,
  copyButtonToGroup,
  copyGroupToTab,
  deleteButton,
  deleteGroupAll,
  moveButtonToGroup,
  moveGroupToTab,
} from '../src/settings/mutations';
import {
  defaultGroupName,
  defaultTabName,
  isI18nKey,
  setLanguage,
  t,
  translationsFor,
  type I18nKey,
} from '../src/i18n';
import { EN } from '../src/i18n/en';
import type { ButtonConfig, PluginData } from '../src/types';
import { resolveButtonDescription, resolveButtonLabel } from '../src/bar/button';
import { resolveMenuItemLabel } from '../src/bar/menu';

function envelope(data: unknown): string {
  return JSON.stringify({
    format: EXPORT_FORMAT,
    formatVersion: EXPORT_FORMAT_VERSION,
    schemaVersion: EXPORT_SCHEMA_VERSION,
    data,
  });
}

function buttons(data: PluginData): ButtonConfig[] {
  return data.tabs.flatMap(tab => tab.groups.flatMap(group => group.buttons));
}

function assertValid(data: PluginData): void {
  const unique = (ids: string[]): void => { assert.equal(new Set(ids).size, ids.length); };
  unique(data.tabs.map(tab => tab.id));
  unique(data.tabs.flatMap(tab => tab.groups.map(group => group.id)));
  unique(buttons(data).map(button => button.id));
  unique(data.reading.buttons.map(button => button.id));
  unique(data.floating.buttons.map(button => button.id));
  for (const button of [...buttons(data), ...data.reading.buttons, ...data.floating.buttons]) {
    assert.equal(typeof button.icon, 'string');
    if (button.labelKey != null) assert.ok(isI18nKey(button.labelKey));
    if (button.hintKey != null) assert.ok(isI18nKey(button.hintKey));
    unique((button.menuItems ?? []).map(item => item.id));
    for (const item of button.menuItems ?? []) {
      if (item.labelKey != null) assert.ok(isI18nKey(item.labelKey));
    }
  }
  const repeated = normalizeData(data);
  assert.deepEqual(repeated.data, data, 'normalizing repaired settings twice must be stable');
  assert.equal(repeated.repaired, false);
  assert.equal(repeated.changed, false);
}

// A valid existing configuration and every explicit size survive loading and export/import.
{
  const data = createDefaultConfig();
  data.tabs[0].groups[0].buttons[0].size = 'large';
  data.reading.buttons[0].size = 'largeLabel';
  data.floating.buttons[0].hint = null;
  const before = JSON.stringify(data);
  const normalized = normalizeData(data);
  assert.equal(normalized.repaired, false);
  assert.equal(normalized.changed, false);
  assert.deepEqual(normalized.data, data);
  assert.equal(JSON.stringify(data), before, 'normalization must not mutate its input');
  const imported = parseSettingsFile(serializeSettings(data, '0.9.0'));
  assert.ok(imported.ok);
  assert.equal(imported.repaired, false);
  assert.deepEqual(mergePanelData(imported.data, []), data);
  assertValid(normalized.data);
}

// Invalid tabs fall back to defaults without discarding valid chains or language.
{
  const defaults = createDefaultConfig();
  const validChain = {
    id: 'keep-chain',
    name: 'Keep chain',
    scope: 'selection-or-block' as const,
    preview: false,
    steps: [{ id: 'keep-step', builtinId: 'transliterate', params: {} }],
  };
  const raw = { ...defaults, tabs: null, chains: [validChain], language: 'ru' as const };
  const before = JSON.stringify(raw);
  const normalized = normalizeData(raw);
  assert.equal(normalized.repaired, true);
  assert.equal(normalized.data.language, 'ru');
  assert.deepEqual(normalized.data.chains, [validChain]);
  assert.deepEqual(normalized.data.tabs, defaults.tabs);
  assert.equal(JSON.stringify(raw), before, 'invalid tabs repair must not mutate the input');
  assertValid(normalized.data);
  const repeated = normalizeData(normalized.data);
  assert.equal(repeated.repaired, false);
  assert.deepEqual(repeated.data, normalized.data);
}

for (const tabs of [[null], [false, 12, 'tab', []]]) {
  assert.deepEqual(parseSettingsFile(envelope({ ...createDefaultConfig(), tabs })), {
    ok: false, error: 'invalid-data',
  });
}

// Invalid entries can be dropped if usable tabs remain, with a repair warning.
{
  const data = createDefaultConfig();
  const { lastTabId: _lastTabId, ...portable } = data;
  const imported = parseSettingsFile(envelope({ ...portable, tabs: [null, [], ...data.tabs] }));
  assert.ok(imported.ok);
  assert.equal(imported.repaired, true);
  assert.deepEqual(imported.data.tabs, data.tabs);
  assert.equal(imported.data.lastTabId, 'home');
  assertValid(mergePanelData(imported.data, []));
}

{
  const data = createDefaultConfig();
  data.tabs.forEach(tab => { tab.hidden = true; });
  const imported = parseSettingsFile(serializeSettings(data, '0.9.0'));
  assert.ok(imported.ok);
  assert.equal(imported.data.lastTabId, null);
  assert.equal(imported.repaired, false);
  const empty = parseSettingsFile(envelope({ ...data, tabs: [] }));
  assert.ok(empty.ok, 'an intentionally empty layout remains supported');
  assert.equal(empty.data.lastTabId, null);
}

// Unknown deeply nested JSON is ignored without cloning/serializing it recursively.
{
  const data = envelope(createDefaultConfig());
  const nested = `${data.slice(0, -2)},"unused":${'['.repeat(10000)}null${']'.repeat(10000)}}}`;
  const imported = parseSettingsFile(nested);
  assert.ok(imported.ok);
  assert.equal('unused' in imported.data, false);
}

const inheritedNames = ['toString', 'constructor', '__proto__', 'hasOwnProperty', 'valueOf'];
for (const key of inheritedNames) {
  assert.equal(isI18nKey(key), false);
  for (const language of ['en', 'ru'] as const) {
    setLanguage(language);
    assert.equal(t(key as I18nKey, { value: 'x' }), key);
    assert.deepEqual(translationsFor(key as I18nKey), []);
    assert.equal(defaultTabName(key), t('settings.untitledTab'));
    assert.equal(defaultGroupName(`custom.${key}`), t('settings.untitledGroup'));
  }
  const data = createDefaultConfig();
  const lists = [buttons(data), data.reading.buttons, data.floating.buttons];
  for (const list of lists) {
    list[0].labelKey = key as I18nKey;
    list[0].hintKey = key as I18nKey;
    const menu = list.find(button => button.kind === 'menu');
    if (menu?.menuItems?.[0]) menu.menuItems[0].labelKey = key as I18nKey;
  }
  const imported = parseSettingsFile(serializeSettings(data, '0.9.0'));
  assert.ok(imported.ok);
  assert.equal(imported.repaired, true);
  const repaired = mergePanelData(imported.data, []);
  assertValid(repaired);
  const plugin = { app: {}, settings: repaired } as never;
  for (const button of [...buttons(repaired), ...repaired.reading.buttons, ...repaired.floating.buttons]) {
    assert.equal(typeof resolveButtonLabel(plugin, button), 'string');
    assert.equal(typeof resolveButtonDescription(plugin, button), 'string');
    for (const item of button.menuItems ?? []) assert.equal(typeof resolveMenuItemLabel(plugin, item), 'string');
  }
}
setLanguage('auto');
for (const key of Object.keys(EN)) assert.equal(isI18nKey(key), true);

// Explicitly disabled defaults and custom captions are not mistaken for corrupt keys.
{
  const data = createDefaultConfig();
  const button = data.tabs[0].groups[0].buttons[0];
  button.label = 'My action';
  button.labelKey = null;
  button.hint = null;
  button.hintKey = null;
  const normalized = normalizeData(data);
  assert.equal(normalized.repaired, false);
  assert.deepEqual(normalized.data.tabs[0].groups[0].buttons[0], button);
}

// Imported icon names and IDs must not resolve through Object.prototype during migration.
for (const value of inheritedNames) {
  const data = createDefaultConfig();
  data.tabs[0].groups[0].buttons[0].id = value;
  data.tabs[0].groups[0].buttons[0].icon = 'name';
  const tableButton = buttons(data).find(button => button.id === 'table.rows.before')!;
  tableButton.icon = value;
  const normalized = normalizeData(data);
  assert.equal(normalized.data.tabs[0].groups[0].buttons[0].icon, 'name');
  assert.equal(findButton(normalized.data, tableButton.id)?.button.icon, value);
  assertValid(normalized.data);
}

// Duplicates in separate tabs/groups must not make mutations target the first occurrence.
{
  const data = createDefaultConfig();
  const firstGroup = data.tabs[0].groups[0];
  const secondGroup = data.tabs[1].groups[0];
  secondGroup.id = firstGroup.id;
  const first = firstGroup.buttons[0];
  const second = secondGroup.buttons[0];
  second.id = first.id;
  second.label = 'Second button';
  data.tabs[2].groups[0].buttons[0].id = `${first.id}-2`;
  const before = JSON.stringify(data);
  const normalized = normalizeData(data);
  assert.equal(JSON.stringify(data), before);
  assert.equal(normalized.repaired, true);
  assertValid(normalized.data);
  const repairedGroup = normalized.data.tabs[1].groups[0];
  const repairedButton = repairedGroup.buttons[0];
  assert.notEqual(repairedGroup.id, firstGroup.id);
  assert.equal(defaultGroupName(repairedGroup.id), defaultGroupName(firstGroup.id));
  assert.notEqual(repairedButton.id, first.id);
  assert.notEqual(repairedButton.id, `${first.id}-2`);
  assert.equal(normalized.data.tabs[2].groups[0].buttons[0].id, `${first.id}-2`);
  assert.equal(findButton(normalized.data, repairedButton.id)?.button, repairedButton);
  assert.equal(findGroup(normalized.data, repairedGroup.id)?.group, repairedGroup);
  assert.ok(moveButtonToGroup(normalized.data, repairedButton.id, 'home.font'));
  assert.equal(findButton(normalized.data, repairedButton.id)?.group.id, 'home.font');
  assert.ok(deleteButton(normalized.data, repairedButton.id));
  assert.ok(findButton(normalized.data, first.id));
  assert.ok(moveGroupToTab(normalized.data, repairedGroup.id, 'view'));
  assert.equal(findGroup(normalized.data, repairedGroup.id)?.tab.id, 'view');
  assert.ok(deleteGroupAll(normalized.data, repairedGroup.id));
  assert.ok(findGroup(normalized.data, firstGroup.id));
  assertValid(normalized.data);
}

// Migrations may add IDs already used by a custom group or a moved button.
{
  const data = createDefaultConfig();
  const removedTable = data.tabs.pop()!;
  data.tabs[0].groups.push({
    id: removedTable.groups[0].id,
    name: 'My table shortcuts', hidden: false,
    buttons: [{ ...removedTable.groups[0].buttons[0], label: 'My shortcut' }],
  });
  data.readableLineLengthAdded = undefined;
  const display = data.tabs.find(tab => tab.id === 'view')!.groups.find(group => group.id === 'view.display')!;
  const readable = display.buttons.find(button => button.id === 'view.display.readableLineLength')!;
  display.buttons = display.buttons.filter(button => button !== readable);
  data.tabs[0].groups[0].buttons.push(readable);
  const normalized = normalizeData(data);
  assert.equal(normalized.changed, true);
  assert.equal(normalized.repaired, true);
  assertValid(normalized.data);
  assert.equal(buttons(normalized.data).filter(button => button.label === 'My shortcut').length, 1);
  assert.equal(buttons(normalized.data).filter(button => button.commandId === readable.commandId).length, 2);
}

// The legacy migration pipeline preserves its output and is idempotent with all markers missing.
{
  const legacy = createDefaultConfig();
  legacy.lineMoveItemsAdded = undefined;
  legacy.utilitiesTabAdded = undefined;
  legacy.readableLineLengthAdded = undefined;
  legacy.highlightMenuAdded = undefined;
  legacy.typographyQuotesButtonAdded = undefined;
  const migrated = normalizeData(legacy);
  assert.equal(migrated.repaired, false);
  assert.equal(migrated.changed, true);
  assert.deepEqual(migrated.data, createDefaultConfig());
  const repeated = normalizeData(migrated.data);
  assert.equal(repeated.repaired, false);
  assert.equal(repeated.changed, false);
  assert.deepEqual(repeated.data, migrated.data);
}

// Reading/floating buttons and menu items have independent lookup scopes.
{
  const data = createDefaultConfig();
  const shared = data.tabs[0].groups[0].buttons[0].id;
  data.reading.buttons[0].id = shared;
  data.floating.buttons[0].id = shared;
  const menus = buttons(data).filter(button => button.kind === 'menu');
  menus[0].menuItems = [{ id: 'shared-item', kind: 'separator' }];
  menus[1].menuItems = [{ id: 'shared-item', kind: 'separator' }];
  const normalized = normalizeData(data);
  assert.equal(normalized.repaired, false);
  assert.deepEqual(normalized.data, data);
  assertValid(normalized.data);
}

// Repair local duplicates as well as duplicates spanning containers.
{
  const data = createDefaultConfig();
  data.tabs[0].groups.push(structuredClone(data.tabs[0].groups[0]));
  const group = data.tabs[0].groups[0];
  group.buttons.push(structuredClone(group.buttons[0]));
  data.reading.buttons.push(structuredClone(data.reading.buttons[0]));
  data.floating.buttons.push(structuredClone(data.floating.buttons[0]));
  const menu = buttons(data).find(button => button.kind === 'menu')!;
  menu.menuItems!.push(structuredClone(menu.menuItems![0]));
  const normalized = normalizeData(data);
  assert.equal(normalized.repaired, true);
  assertValid(normalized.data);
}

// Creation must check the entire ribbon, even when an ID generator collides.
{
  const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  let sequence = ['collision', 'fresh'];
  Object.defineProperty(globalThis, 'crypto', {
    configurable: true, value: { randomUUID: () => sequence.shift() ?? webcrypto.randomUUID() },
  });
  try {
    const data = createDefaultConfig();
    const existing = data.tabs[0].groups[0];
    const target = data.tabs[1].groups[0];
    existing.id = 'group-collision';
    existing.buttons[0].id = 'button-collision';
    assert.equal(addGroup(data, data.tabs[1]).id, 'group-fresh');
    sequence = ['collision', 'command'];
    assert.equal(addCommandButton(data, target, { id: 'editor:test', name: 'Test' }).id, 'button-command');
    sequence = ['collision', 'builtin'];
    assert.equal(addBuiltinButton(data, target, { id: 'toggle-bold', labelKey: 'button.bold', descKey: 'desc.bold', icon: 'bold', run() {} }).id, 'button-builtin');
    sequence = ['collision', 'menu'];
    assert.equal(addMenuButton(data, target).id, 'button-menu');
    const copied = copyButtonToGroup(data, existing.buttons[0].id, target.id);
    assert.ok(copied);
    assert.notEqual(copied.id, existing.buttons[0].id);
    assert.ok(copyGroupToTab(data, target.id, 'home'));
    assertValid(normalizeData(data).data);
  } finally {
    if (original) Object.defineProperty(globalThis, 'crypto', original);
    else Reflect.deleteProperty(globalThis, 'crypto');
  }
}

// Reading excluded folders accept exactly 200 valid entries without repair.
{
  const folders = Array.from({ length: 200 }, (_, index) => `Folder${index}`);
  for (const count of [199, 200]) {
    const data = createDefaultConfig();
    data.reading.excludedFolders = folders.slice(0, count);
    const normalized = normalizeData(data);
    assert.equal(normalized.repaired, false);
    assert.equal(normalized.changed, false);
    assert.deepEqual(normalized.data.reading.excludedFolders, folders.slice(0, count));
  }

  const pathData = createDefaultConfig();
  pathData.reading.excludedFolders = folders.map((folder, index) => (
    index % 2 === 0 ? `\\${folder}\\` : `/${folder}/`
  ));
  const pathResult = normalizeData(pathData);
  assert.equal(pathResult.repaired, false);
  assert.equal(pathResult.changed, false);
  assert.deepEqual(pathResult.data.reading.excludedFolders, folders);

  const duplicateData = createDefaultConfig();
  duplicateData.reading.excludedFolders = [...folders, 'Folder0', '/Folder1/', '\\Folder2\\'];
  const duplicateResult = normalizeData(duplicateData);
  assert.equal(duplicateResult.repaired, false);
  assert.equal(duplicateResult.changed, false);
  assert.deepEqual(duplicateResult.data.reading.excludedFolders, folders);

  const overflowData = createDefaultConfig();
  overflowData.reading.excludedFolders = [...folders, 'Folder200'];
  const overflowResult = normalizeData(overflowData);
  assert.equal(overflowResult.repaired, true);
  assert.equal(overflowResult.changed, false);
  assert.deepEqual(overflowResult.data.reading.excludedFolders, folders);
  assertValid(overflowResult.data);
}

// JSON types at each nesting level must yield a controlled result rather than throw.
const values: unknown[] = [null, false, 7, '', 'constructor', [], {}, [null], { id: '__proto__' }];
for (const value of values) {
  assert.doesNotThrow(() => parseSettingsFile(JSON.stringify(value)));
  const candidates = [
    value,
    { ...createDefaultConfig(), tabs: value },
    { ...createDefaultConfig(), tabs: [{ id: 'custom', groups: value }] },
    { ...createDefaultConfig(), tabs: [{ id: 'custom', groups: [{ id: 'custom.group', buttons: value }] }] },
    { ...createDefaultConfig(), tabs: [{ id: 'custom', groups: [{ id: 'custom.group', buttons: [{ id: 'menu', kind: 'menu', menuItems: value }] }] }] },
    { ...createDefaultConfig(), reading: value, floating: value, colors: value, fonts: value, wrap: value, links: value },
  ];
  for (const candidate of candidates) {
    const imported = parseSettingsFile(envelope(candidate));
    if (imported.ok) assertValid(mergePanelData(imported.data, []));
    assertValid(normalizeData(candidate).data);
  }
  assert.doesNotThrow(() => parseChainsFile(JSON.stringify({
    format: CHAINS_EXPORT_FORMAT, formatVersion: CHAINS_FORMAT_VERSION, chains: [value],
  })));
}

console.log('ALL CONFIG SAFETY TESTS PASS');

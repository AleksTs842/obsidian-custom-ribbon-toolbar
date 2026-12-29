import assert from 'node:assert/strict';
import { createDefaultConfig } from '../src/config/defaults';
import { floatingButtons, normalizeData, readingButtons, ribbonTabs } from '../src/config/store';
import {
  addBuiltinButton,
  addReadingCommandButton,
  copyButtonToGroup,
  copyButtonToMenu,
  copyGroupToTab,
  deleteGroupMoveButtons,
  deleteReadingButton,
  deleteTabAll,
  deleteTabMoveGroups,
  menuItemFromButton,
  moveButtonToIndex,
  moveButtonToMenu,
  moveGroupToIndex,
  moveReadingButtonBy,
  moveTabBy,
  moveTabToIndex,
  removeButtonsFromRibbon,
} from '../src/settings/mutations';
import { BUILTIN_IDS } from '../src/actions/builtin-ids';
import { BUILTINS, builtinCommandName, canRunBuiltin } from '../src/actions/builtin';
import { resolveMenuItemIcon, resolveMenuItemLabel } from '../src/bar/menu';
import { defaultGroupName } from '../src/i18n';
import type { ButtonConfig, PluginData } from '../src/types';
import {
  EXPORT_FORMAT,
  EXPORT_FORMAT_VERSION,
  EXPORT_SCHEMA_VERSION,
  MAX_IMPORT_SIZE,
  exportFileName,
  mergePanelData,
  parseSettingsFile,
  serializeSettings,
  summarizeSettings,
} from '../src/config/transfer';

const data = createDefaultConfig();

assert.deepEqual(data.tabs.map(tab => tab.id), ['home', 'insert', 'utilities', 'view', 'table']);
assert.equal(data.showHotkeys, true);
assert.equal(data.showLinkContextMenu, true);
assert.ok(data.tabs.every(tab => tab.groups.every(group => group.buttons.every(button => button.size === 'small'))));
moveTabToIndex(data, 'home', 4);
assert.deepEqual(data.tabs.map(tab => tab.id), ['insert', 'utilities', 'view', 'home', 'table']);
moveTabToIndex(data, 'home', 0);
assert.deepEqual(data.tabs.map(tab => tab.id), ['home', 'insert', 'utilities', 'view', 'table']);

const home = data.tabs.find(tab => tab.id === 'home')!;
assert.deepEqual(home.groups.map(group => group.id), [
  'home.history', 'home.clipboard', 'home.font', 'home.paragraph', 'home.search', 'home.service',
]);
assert.equal(home.groups.find(group => group.id === 'home.service')?.pinned, true);
const paragraphGroup = home.groups.find(group => group.id === 'home.paragraph')!;
const headingsButton = paragraphGroup.buttons[0];
assert.equal(headingsButton.kind, 'menu');
assert.equal(headingsButton.id, 'home.styles.heading');
assert.equal(headingsButton.labelKey, 'button.headings');
assert.equal(headingsButton.menuItems?.length, 8);
assert.equal(headingsButton.menuItems?.[0].builtinId, 'heading-body');
assert.equal(headingsButton.menuItems?.[1].kind, 'separator');
assert.equal(headingsButton.menuItems?.[2].builtinId, 'heading-1');
assert.equal(headingsButton.menuItems?.[2].icon, 'heading-1');
assert.equal(headingsButton.menuItems?.[7].icon, 'heading-6');
assert.ok(paragraphGroup.buttons.some(button => button.id === 'home.paragraph.blocks'));
assert.ok(home.groups.some(group => group.id === 'home.search' && group.buttons.length === 2));

const actionKeys: string[] = [];
for (const tab of data.tabs) {
  for (const group of tab.groups) {
    for (const button of group.buttons) {
      if (button.kind === 'command' && button.commandId) {
        actionKeys.push(`command:${button.commandId}`);
      } else if (button.kind === 'builtin' && button.builtinId) {
        actionKeys.push(`builtin:${button.builtinId}`);
      } else if (button.kind === 'menu') {
        for (const item of button.menuItems ?? []) {
          if (item.kind === 'command' && item.commandId) {
            actionKeys.push(`command:${item.commandId}`);
          } else if (item.kind === 'builtin' && item.builtinId) {
            actionKeys.push(`builtin:${item.builtinId}`);
          }
        }
      }
    }
  }
}
assert.equal(actionKeys.length, 128);
assert.equal(new Set(actionKeys).size, 128);
for (const key of [
  'builtin:background-color',
  'builtin:cleanup-emphasis',
  'builtin:cleanup-bullets',
  'builtin:cleanup-bare-urls',
  'builtin:join-lines',
  'builtin:merge-lines',
  'builtin:camel-case',
  'builtin:table-remove-duplicates',
  'builtin:table-transpose',
  'builtin:table-table-to-text',
]) {
  assert.ok(actionKeys.includes(key), `default action ${key} is present`);
}

// Saved heading items may still contain the old CSS-class name or no icon.
assert.equal(
  resolveMenuItemIcon({} as never, {
    id: 'home.styles.heading.h1',
    kind: 'builtin',
    builtinId: 'heading-1',
    icon: 'header-1',
  }),
  'heading-1',
);
assert.equal(
  resolveMenuItemIcon({} as never, {
    id: 'home.styles.heading.h2',
    kind: 'builtin',
    builtinId: 'heading-2',
    icon: null,
  }),
  'heading-2',
);

// Native table commands fall back to local labels when the command registry
// lookup is unavailable, e.g. for menu items saved without labelKey.
const nativeTablePlugin = {
  app: { commands: { listCommands: () => [] } },
  settings: { showHotkeys: true },
  manifest: { id: 'custom-ribbon-toolbar' },
} as never;
const nativeTableItem = {
  id: 'test.table.row-before',
  kind: 'command' as const,
  commandId: 'editor:table-row-before',
};
assert.equal(resolveMenuItemLabel(nativeTablePlugin, nativeTableItem), 'Add row above');
assert.equal(resolveMenuItemIcon(nativeTablePlugin, nativeTableItem), 'rows-2-plus-top');

const outlineButton = data.tabs
  .find(tab => tab.id === 'view')
  ?.groups.find(group => group.id === 'view.display')
  ?.buttons.find(button => button.id === 'view.display.outline');
assert.equal(outlineButton?.kind, 'builtin');
assert.equal(outlineButton?.builtinId, 'toggle-outline');
const readableButton = data.tabs
  .find(tab => tab.id === 'view')
  ?.groups.find(group => group.id === 'view.display')
  ?.buttons.find(button => button.id === 'view.display.readableLineLength');
assert.equal(readableButton?.kind, 'command');
assert.equal(readableButton?.commandId, 'editor:toggle-readable-line-length');
assert.equal(readableButton?.icon, 'ruler');

assert.deepEqual(data.reading.buttons.map(button => button.id), [
  'reading.find',
  'reading.edit',
  'reading.properties',
  'reading.hideProperties',
  'reading.readableLineLength',
  'reading.settings',
]);
assert.equal(data.reading.mode, 'compact');
assert.equal(data.reading.align, 'left');
assert.equal(data.reading.hideProperties, false);
assert.equal(data.reading.tableSort, true);
assert.ok(data.reading.buttons.every(button => button.size === 'small'));

// The properties popover size is optional UI state and survives normalization.
assert.equal(data.propertiesSize, undefined);
const withPropertiesSize = createDefaultConfig();
withPropertiesSize.propertiesSize = { width: 520, height: 480 };
const sizedProperties = normalizeData(withPropertiesSize);
assert.equal(sizedProperties.repaired, false);
assert.deepEqual(sizedProperties.data.propertiesSize, { width: 520, height: 480 });

const oversizedProperties = normalizeData({
  ...createDefaultConfig(),
  propertiesSize: { width: 9000, height: 100 },
});
assert.deepEqual(oversizedProperties.data.propertiesSize, { width: 2400, height: 220 });

const invalidPropertiesSize = normalizeData({
  ...createDefaultConfig(),
  propertiesSize: { width: 'wide' },
});
assert.equal(invalidPropertiesSize.repaired, true);
assert.equal(invalidPropertiesSize.data.propertiesSize, undefined);
const compactIds = readingButtons(data).map(button => button.id);
assert.deepEqual(compactIds, [
  'reading.find',
  'reading.edit',
  'reading.properties',
  'reading.hideProperties',
  'reading.readableLineLength',
  'reading.settings',
]);
const hiddenReading = createDefaultConfig();
hiddenReading.reading.buttons[0].hidden = true;
assert.deepEqual(
  readingButtons(hiddenReading).map(button => button.id),
  [
    'reading.edit',
    'reading.properties',
    'reading.hideProperties',
    'reading.readableLineLength',
    'reading.settings',
  ],
);

moveGroupToIndex(data, 'home.service', 'insert', 0);
const insert = data.tabs.find(tab => tab.id === 'insert')!;
assert.equal(insert.groups[0].id, 'home.service');
assert.ok(!home.groups.some(group => group.id === 'home.service'));

// Moving a group down within the same tab should insert it before the target
moveGroupToIndex(data, 'home.clipboard', 'home', 3);
assert.deepEqual(home.groups.slice(0, 4).map(group => group.id), [
  'home.history', 'home.font', 'home.clipboard', 'home.paragraph',
]);

const font = home.groups.find(group => group.id === 'home.font')!;
assert.deepEqual(
  font.buttons.map(button => button.id),
  [
    'home.font.family',
    'home.font.size',
    'home.font.bold',
    'home.font.italic',
    'home.font.underline',
    'home.font.strike',
    'home.font.highlight',
    'home.font.color',
    'home.font.changeCase',
    'home.font.clear',
    'home.font.more',
  ],
);
assert.equal(font.buttons.find(button => button.id === 'home.font.strike')?.breakAfter, undefined);
assert.equal(font.buttons.filter(button => button.breakAfter).length, 0);
const caseMenu = font.buttons[8];
assert.equal(caseMenu.kind, 'menu');
assert.equal(caseMenu.icon, 'case-upper');
assert.equal(caseMenu.labelKey, 'button.changeCase');
assert.deepEqual(
  caseMenu.menuItems?.map(item => item.builtinId),
  ['sentence-case', 'lowercase', 'uppercase', 'capitalize-words', 'toggle-case'],
);
const highlightMenu = font.buttons[6];
assert.equal(highlightMenu.kind, 'menu');
assert.equal(highlightMenu.icon, 'highlighter');
assert.equal(highlightMenu.labelKey, 'button.highlight');
assert.equal(highlightMenu.hintKey, 'hint.highlight');
assert.deepEqual(
  highlightMenu.menuItems?.map(item => item.kind),
  ['command', 'command', 'command', 'command', 'command', 'command', 'command'],
);
assert.deepEqual(
  highlightMenu.menuItems?.map(item => item.commandId),
  [
    'editor:toggle-highlight',
    'editor:toggle-highlight-red',
    'editor:toggle-highlight-orange',
    'editor:toggle-highlight-yellow',
    'editor:toggle-highlight-green',
    'editor:toggle-highlight-blue',
    'editor:toggle-highlight-purple',
  ],
);
assert.deepEqual(
  highlightMenu.menuItems?.map(item => item.labelKey),
  [
    'highlight.default', 'highlight.red', 'highlight.orange', 'highlight.yellow',
    'highlight.green', 'highlight.blue', 'highlight.purple',
  ],
);
assert.deepEqual(
  highlightMenu.menuItems?.map(item => item.icon),
  [
    'highlighter', 'highlight-red', 'highlight-orange', 'highlight-yellow',
    'highlight-green', 'highlight-blue', 'highlight-purple',
  ],
);
const fontMore = font.buttons[10];
assert.equal(fontMore.kind, 'menu');
assert.equal(fontMore.icon, 'ellipsis');
assert.equal(fontMore.labelKey, 'button.fontOptions');
assert.equal(fontMore.hintKey, 'hint.fontOptions');
assert.deepEqual(
  fontMore.menuItems?.map(item => item.kind),
  ['builtin', 'builtin', 'separator', 'builtin'],
);
assert.deepEqual(
  fontMore.menuItems?.filter(item => item.kind === 'builtin').map(item => item.builtinId),
  ['toggle-sub', 'toggle-sup', 'background-color'],
);
assert.deepEqual(
  fontMore.menuItems?.filter(item => item.kind === 'builtin').map(item => item.icon),
  ['subscript', 'superscript', 'paint-bucket'],
);
assert.equal(
  fontMore.menuItems?.find(item => item.kind === 'builtin' && item.builtinId === 'background-color')?.labelKey,
  'button.customBackgroundColor',
);
const service = insert.groups.find(group => group.id === 'home.service')!;
const firstButton = font.buttons[0];
moveButtonToIndex(data, firstButton.id, 'home.service', Number.MAX_SAFE_INTEGER);
assert.equal(service.buttons[service.buttons.length - 1].id, firstButton.id);
assert.ok(!font.buttons.some(button => button.id === firstButton.id));

const before = data.tabs.length;
const tabToDelete = data.tabs.find(tab => tab.id === 'view')!;
assert.ok(tabToDelete.groups.length > 0);
assert.ok(deleteTabMoveGroups(data, 'view', 'home'));
assert.equal(data.tabs.length, before - 1);
assert.ok(home.groups.some(group => group.id === 'view.views'));

const groupToDelete = home.groups.find(group => group.id === 'view.views')!;
const buttonsBefore = groupToDelete.buttons.length;
assert.ok(deleteGroupMoveButtons(data, 'view.views', 'home.service'));
assert.ok(!home.groups.some(group => group.id === 'view.views'));
assert.ok(service.buttons.length >= buttonsBefore);

const extra = addBuiltinButton(data, service, {
  id: BUILTIN_IDS.toggleBold,
  labelKey: 'button.bold',
  descKey: 'desc.bold',
  icon: 'bold',
  run: () => {},
});
assert.equal(extra.builtinId, BUILTIN_IDS.toggleBold);
assert.equal(extra.size, 'small');

// Button size is an explicit three-state enum; legacy big values are ignored.
const sizedConfig = createDefaultConfig();
sizedConfig.tabs[0].groups[0].buttons[0].size = 'large';
sizedConfig.tabs[0].groups[0].buttons[1].size = 'largeLabel';
const sizedNormalized = normalizeData(sizedConfig);
assert.equal(sizedNormalized.repaired, false);
assert.equal(sizedNormalized.data.tabs[0].groups[0].buttons[0].size, 'large');
assert.equal(sizedNormalized.data.tabs[0].groups[0].buttons[1].size, 'largeLabel');

const legacyBigConfig = createDefaultConfig();
const legacyBigButton = legacyBigConfig.tabs[0].groups[0].buttons[0] as unknown as Record<string, unknown>;
delete legacyBigButton.size;
legacyBigButton.big = true;
const legacyBigNormalized = normalizeData(legacyBigConfig);
assert.equal(legacyBigNormalized.repaired, false);
assert.equal(legacyBigNormalized.data.tabs[0].groups[0].buttons[0].size, 'small');

const invalidSizeConfig = createDefaultConfig();
(invalidSizeConfig.tabs[0].groups[0].buttons[0] as unknown as Record<string, unknown>).size = 'huge';
const invalidSizeNormalized = normalizeData(invalidSizeConfig);
assert.equal(invalidSizeNormalized.repaired, true);
assert.equal(invalidSizeNormalized.data.tabs[0].groups[0].buttons[0].size, 'small');

const repaired = normalizeData({ tabs: 'nope' });
assert.equal(repaired.repaired, true);
assert.equal(repaired.data.tabs.length, 5);

const valid = normalizeData(createDefaultConfig());
assert.equal(valid.repaired, false);
assert.equal(valid.data.wrapToolbar, false);
assert.equal(valid.data.expandGroupLabels, true);
assert.equal(valid.data.reading.align, 'left');
assert.equal(valid.data.reading.mode, 'compact');
assert.deepEqual(valid.data.reading.buttons.map(button => button.id), [
  'reading.find',
  'reading.edit',
  'reading.properties',
  'reading.hideProperties',
  'reading.readableLineLength',
  'reading.settings',
]);
assert.equal(valid.data.tabs.find(tab => tab.id === 'home')?.groups.some(group => group.pinned), true);
const paragraphButtons = valid.data.tabs
  .find(tab => tab.id === 'home')
  ?.groups.find(group => group.id === 'home.paragraph')?.buttons ?? [];
assert.deepEqual(
  paragraphButtons.map(button => button.id),
  [
    'home.styles.heading', 'home.paragraph.bullet', 'home.paragraph.numbered',
    'home.paragraph.task', 'home.paragraph.outdent', 'home.paragraph.indent',
    'home.paragraph.alignment', 'home.paragraph.quote', 'home.paragraph.blocks',
  ],
);
assert.equal(paragraphButtons.find(button => button.id === 'home.paragraph.task')?.breakAfter, undefined);
assert.equal(paragraphButtons.filter(button => button.breakAfter).length, 0);
const headingsMenu = paragraphButtons[0];
assert.equal(headingsMenu.kind, 'menu');
assert.equal(headingsMenu.icon, 'heading');
assert.equal(headingsMenu.labelKey, 'button.headings');
const alignmentMenu = paragraphButtons.find(button => button.id === 'home.paragraph.alignment')!;
assert.equal(alignmentMenu.kind, 'menu');
assert.equal(alignmentMenu.icon, 'align-justify');
assert.deepEqual(
  alignmentMenu.menuItems?.map(item => item.builtinId),
  ['align-left', 'align-center', 'align-right', 'align-justify'],
);
assert.deepEqual(
  alignmentMenu.menuItems?.map(item => item.icon),
  ['align-left', 'align-center', 'align-right', 'align-justify'],
);
assert.equal(paragraphButtons[1].labelKey, 'button.bulletedList');
assert.equal(paragraphButtons[1].hintKey, 'hint.bulletedList');
const paragraphBlocksMenu = paragraphButtons.find(button => button.id === 'home.paragraph.blocks');
assert.ok(paragraphBlocksMenu);
assert.equal(paragraphBlocksMenu?.kind, 'menu');
assert.equal(paragraphBlocksMenu?.labelKey, 'button.listsAndSections');
assert.equal(paragraphBlocksMenu?.hintKey, 'hint.listsAndSections');
assert.deepEqual(
  paragraphBlocksMenu?.menuItems?.filter(item => item.kind === 'builtin').map(item => item.builtinId),
  [
    'renumber-list',
    'move-list-item-up', 'move-list-item-down',
    'move-section-up', 'move-section-down',
  ],
);
assert.equal(
  paragraphBlocksMenu?.menuItems?.filter(item => item.kind === 'separator').length,
  1,
);
assert.equal(paragraphButtons.some(button => button.id === 'home.paragraph.lines'), false);
const tableInsertButton = valid.data.tabs.find(tab => tab.id === 'insert')
  ?.groups.find(group => group.id === 'insert.tableTools')
  ?.buttons.find(button => button.id === 'insert.objects.table');
assert.equal(tableInsertButton?.kind, 'builtin');
assert.equal(tableInsertButton?.builtinId, 'table-grid');
assert.equal(tableInsertButton?.icon, 'grid-2x2-plus');
assert.equal(tableInsertButton?.hintKey, 'hint.table');
const insertLinksButtons = valid.data.tabs.find(tab => tab.id === 'insert')
  ?.groups.find(group => group.id === 'insert.links')?.buttons;
assert.deepEqual(
  insertLinksButtons?.map(button => button.id),
  ['insert.links.dialog', 'insert.links.link', 'insert.links.note'],
);
const insertCodeButtons = valid.data.tabs.find(tab => tab.id === 'insert')
  ?.groups.find(group => group.id === 'insert.codeEquations')?.buttons;
assert.deepEqual(
  insertCodeButtons?.map(button => button.builtinId),
  ['toggle-inline-code', 'insert-code-block', 'insert-equation'],
);
assert.deepEqual(
  insertCodeButtons?.map(button => button.icon),
  ['code', 'square-code', 'sigma'],
);
const insertNoteButtons = valid.data.tabs.find(tab => tab.id === 'insert')
  ?.groups.find(group => group.id === 'insert.noteElements')?.buttons;
assert.deepEqual(
  insertNoteButtons?.map(button => button.builtinId ?? button.commandId),
  [
    'callout-menu',
    'editor:toggle-comments',
    'editor:insert-horizontal-rule',
    'table-of-contents',
    'date-time',
  ],
);
assert.deepEqual(
  insertNoteButtons?.map(button => button.icon),
  ['message-circle-warning', 'message-square', 'minus', 'table-of-contents', 'calendar'],
);
const searchGroup = valid.data.tabs.find(tab => tab.id === 'home')
  ?.groups.find(group => group.id === 'home.search');
assert.deepEqual(
  searchGroup?.buttons.map(button => button.id),
  ['review.proofing.find', 'review.proofing.replace'],
);
const tableTab = valid.data.tabs.find(tab => tab.id === 'table');
assert.ok(tableTab);
assert.equal(tableTab?.context, 'table');
assert.equal(valid.data.tabs[valid.data.tabs.length - 1], tableTab);
assert.deepEqual(
  tableTab?.groups.map(group => group.id),
  ['table.rows', 'table.columns', 'table.alignment', 'table.processing'],
);
assert.equal(
  tableTab?.groups.reduce((count, group) => count + group.buttons.length, 0),
  20,
);
assert.equal(
  tableTab?.groups.flatMap(group => group.buttons).reduce((count, button) => {
    if (button.kind === 'menu') {
      return count + (button.menuItems?.filter(item => item.kind !== 'separator').length ?? 0);
    }
    return count + 1;
  }, 0),
  22,
);
assert.deepEqual(
  tableTab?.groups[0].buttons.map(button => button.commandId),
  [
    'editor:table-row-before', 'editor:table-row-after', 'editor:table-row-copy',
    'editor:table-row-up', 'editor:table-row-down', 'editor:table-row-delete',
  ],
);
assert.equal(tableTab?.groups[0].buttons[2].breakAfter, true);
assert.equal(tableTab?.groups[0].buttons.filter(button => button.breakAfter).length, 1);
assert.deepEqual(
  tableTab?.groups[1].buttons.map(button => button.commandId),
  [
    'editor:table-col-before', 'editor:table-col-after', 'editor:table-col-copy',
    'editor:table-col-left', 'editor:table-col-right', 'editor:table-col-delete',
  ],
);
assert.equal(tableTab?.groups[1].buttons[2].breakAfter, true);
assert.deepEqual(
  tableTab?.groups[2].buttons.map(button => button.commandId ?? button.builtinId),
  [
    'editor:table-col-align-left', 'editor:table-col-align-center',
    'editor:table-col-align-right', 'table-align-default',
  ],
);
assert.deepEqual(
  tableTab?.groups[3].buttons.map(button => button.builtinId ?? button.id),
  ['table-sort-asc', 'table-sort-desc', 'table-format', 'table.data.more'],
);
const tableMoreMenu = tableTab?.groups[3].buttons[3];
assert.equal(tableMoreMenu?.kind, 'menu');
assert.equal(tableMoreMenu?.labelKey, 'button.moreTable');
assert.equal(tableMoreMenu?.hintKey, 'hint.moreTable');
assert.deepEqual(
  tableMoreMenu?.menuItems?.filter(item => item.kind !== 'separator').map(item => item.builtinId),
  ['table-remove-duplicates', 'table-transpose', 'table-table-to-text'],
);
assert.equal(
  tableMoreMenu?.menuItems?.filter(item => item.kind === 'separator').length,
  1,
);
const insertTableTools = valid.data.tabs.find(tab => tab.id === 'insert')
  ?.groups.find(group => group.id === 'insert.tableTools');
const insertObjectIds = insertTableTools?.buttons.map(button => button.id) ?? [];
assert.equal(
  insertObjectIds.indexOf('insert.objects.convertTextToTable'),
  insertObjectIds.indexOf('insert.objects.table') + 1,
);
assert.equal(
  insertTableTools?.buttons.find(button => button.id === 'insert.objects.convertTextToTable')?.icon,
  'combine',
);
assert.equal(
  valid.data.tabs.some(tab => tab.groups.some(group => group.id === 'insert.tables')),
  false,
);
assert.equal(valid.changed, false);
assert.deepEqual(
  ribbonTabs(valid.data, false).map(tab => tab.id),
  ['home', 'insert', 'utilities', 'view'],
);
assert.deepEqual(
  ribbonTabs(valid.data, true).map(tab => tab.id),
  ['home', 'insert', 'utilities', 'view', 'table'],
);
const utilitiesTab = valid.data.tabs.find(tab => tab.id === 'utilities');
assert.ok(utilitiesTab);
assert.equal(valid.data.tabs[2], utilitiesTab);
assert.deepEqual(
  utilitiesTab?.groups.map(group => group.id),
  ['utilities.processing', 'utilities.cleanup', 'utilities.lines', 'utilities.transform', 'utilities.links'],
);
const processingButtons = utilitiesTab?.groups[0].buttons ?? [];
assert.deepEqual(
  processingButtons.map(button => button.builtinId),
  ['replace-text', 'extract-matches', 'run-chain'],
);
assert.deepEqual(
  processingButtons.map(button => button.icon),
  ['replace-all', 'pickaxe', 'workflow'],
);
assert.equal(processingButtons[0].labelKey, 'button.advancedReplace');
assert.equal(processingButtons[0].id, 'utilities.transform.replace');
const cleanupButtons = utilitiesTab?.groups[1].buttons ?? [];
assert.deepEqual(
  cleanupButtons.map(button => button.builtinId ?? button.id),
  [
    'cleanup-trailing-spaces',
    'cleanup-blank-lines',
    'cleanup-invisible',
    'utilities.cleanup.markdown',
  ],
);
assert.deepEqual(
  cleanupButtons.map(button => button.icon),
  ['eraser', 'fold-vertical', 'eye-off', 'file-code'],
);
const markdownMenu = cleanupButtons[3];
assert.equal(markdownMenu.kind, 'menu');
assert.equal(markdownMenu.labelKey, 'button.markdownMarkup');
assert.equal(markdownMenu.hintKey, 'hint.markdownMarkup');
assert.deepEqual(
  markdownMenu.menuItems?.map(item => item.builtinId),
  ['cleanup-emphasis', 'cleanup-bullets'],
);
assert.deepEqual(
  markdownMenu.menuItems?.map(item => item.icon),
  ['bold', 'list'],
);
const lineButtons = utilitiesTab?.groups[2].buttons ?? [];
assert.deepEqual(
  lineButtons.map(button => button.builtinId ?? button.id),
  [
    'sort-lines', 'sort-lines-desc', 'dedupe-lines',
    'utilities.lines.joinSplit', 'utilities.lines.other',
  ],
);
assert.deepEqual(
  lineButtons.map(button => button.icon),
  ['arrow-up-down', 'arrow-down-up', 'copy-x', 'combine', 'ellipsis'],
);
const joinSplitMenu = lineButtons[3];
assert.equal(joinSplitMenu.labelKey, 'button.joinSplitLines');
assert.equal(joinSplitMenu.hintKey, 'hint.joinSplitLines');
assert.deepEqual(
  joinSplitMenu.menuItems?.filter(item => item.kind === 'builtin').map(item => item.builtinId),
  ['merge-lines', 'join-lines', 'split-lines', 'split-lines-by-separator'],
);
assert.equal(joinSplitMenu.menuItems?.filter(item => item.kind === 'separator').length, 1);
assert.equal(
  joinSplitMenu.menuItems?.find(item => item.builtinId === BUILTIN_IDS.mergeLines)?.icon,
  'chevrons-to-axis-dashed-vertical',
);
assert.equal(
  joinSplitMenu.menuItems?.find(item => item.builtinId === BUILTIN_IDS.splitLines)?.icon,
  'chevrons-from-axis-dashed-vertical',
);
const otherLinesMenu = lineButtons[4];
assert.equal(otherLinesMenu.labelKey, 'button.otherLineOperations');
assert.equal(otherLinesMenu.hintKey, 'hint.otherLineOperations');
assert.deepEqual(
  otherLinesMenu.menuItems?.filter(item => item.kind === 'builtin').map(item => item.builtinId),
  ['duplicate-line', 'move-line-up', 'move-line-down', 'reverse-lines', 'wrap-lines'],
);
assert.equal(otherLinesMenu.menuItems?.filter(item => item.kind === 'separator').length, 2);
const transformButtons = utilitiesTab?.groups[3].buttons ?? [];
assert.deepEqual(
  transformButtons.map(button => button.builtinId ?? button.id),
  [
    'typography-quotes', 'normalize-dates', 'transliterate',
    'utilities.transform.codeNames',
  ],
);
assert.deepEqual(
  transformButtons.map(button => button.icon),
  ['quote', 'calendar-clock', 'languages', 'case-sensitive'],
);
const codeNamesMenu = transformButtons[3];
assert.equal(codeNamesMenu.kind, 'menu');
assert.equal(codeNamesMenu.labelKey, 'button.codeNaming');
assert.equal(codeNamesMenu.hintKey, 'hint.codeNaming');
assert.deepEqual(
  codeNamesMenu.menuItems?.map(item => item.builtinId),
  ['camel-case', 'pascal-case', 'snake-case', 'kebab-case'],
);
const linkTools = utilitiesTab.groups[4];
assert.deepEqual(linkTools.buttons.map(button => button.builtinId ?? button.id), [
  'utilities.transform.linkConvert', 'unlink', 'delete-links',
]);
assert.deepEqual(linkTools.buttons.map(button => button.icon), ['link-2', 'unlink', 'link-2-off']);
const linkConversionMenu = linkTools.buttons[0];
assert.equal(linkConversionMenu.kind, 'menu');
assert.equal(linkConversionMenu.labelKey, 'button.linkConversion');
assert.equal(linkConversionMenu.hintKey, 'hint.linkConversion');
assert.deepEqual(
  linkConversionMenu.menuItems?.filter(item => item.kind === 'builtin').map(item => item.builtinId),
  ['cleanup-bare-urls', 'markdown-links-to-wiki', 'wiki-links-to-markdown'],
);
assert.equal(linkConversionMenu.menuItems?.filter(item => item.kind === 'separator').length, 1);
const cleanupActions = BUILTINS.filter(action => action.id.startsWith('cleanup-'));
assert.equal(cleanupActions.length, 6);
assert.ok(cleanupActions.every(action => action.commandId && action.commandPalette));
assert.equal(valid.data.utilitiesTabAdded, true);
assert.equal(valid.data.readableLineLengthAdded, true);
assert.equal(valid.data.highlightMenuAdded, true);
assert.equal(valid.data.typographyQuotesButtonAdded, true);
assert.equal(deleteTabAll(valid.data, 'table'), false);
assert.equal(deleteTabMoveGroups(valid.data, 'table', 'home'), false);
assert.equal(moveTabBy(valid.data, 'table', -1), false);
assert.equal(moveTabBy(valid.data, 'utilities', 1), true);
assert.equal(moveTabBy(valid.data, 'utilities', -1), true);

const legacy = createDefaultConfig();
legacy.tabs = legacy.tabs.filter(tab => tab.id !== 'table');
legacy.tabs.find(tab => tab.id === 'insert')?.groups.push({
  id: 'insert.tables',
  hidden: false,
  buttons: [],
});
const migrated = normalizeData(legacy);
assert.equal(migrated.repaired, false);
assert.equal(migrated.changed, true);
assert.equal(migrated.data.tabs[migrated.data.tabs.length - 1].id, 'table');
assert.equal(
  migrated.data.tabs.some(tab => tab.groups.some(group => group.id === 'insert.tables')),
  false,
);

const withoutUtilities = createDefaultConfig();
withoutUtilities.tabs = withoutUtilities.tabs.filter(tab => tab.id !== 'utilities');
withoutUtilities.utilitiesTabAdded = undefined;
const addedUtilities = normalizeData(withoutUtilities);
assert.equal(addedUtilities.changed, true);
assert.equal(addedUtilities.data.utilitiesTabAdded, true);
assert.equal(addedUtilities.data.tabs.some(tab => tab.id === 'utilities'), true);
assert.equal(addedUtilities.data.tabs[addedUtilities.data.tabs.length - 2].id, 'utilities');
assert.equal(normalizeData(addedUtilities.data).changed, false);

const utilitiesDeleted = addedUtilities.data;
utilitiesDeleted.tabs = utilitiesDeleted.tabs.filter(tab => tab.id !== 'utilities');
assert.equal(
  normalizeData(utilitiesDeleted).data.tabs.some(tab => tab.id === 'utilities'),
  false,
);

// The typography quotes button is added to the existing Utilities transform group once.
const legacyTypographyButton = createDefaultConfig();
legacyTypographyButton.typographyQuotesButtonAdded = undefined;
const legacyTransformGroup = legacyTypographyButton.tabs
  .find(tab => tab.id === 'utilities')
  ?.groups.find(group => group.id === 'utilities.transform');
assert.ok(legacyTransformGroup);
legacyTransformGroup.buttons = legacyTransformGroup.buttons.filter(
  button => button.builtinId !== BUILTIN_IDS.typographyQuotes,
);
const migratedTypographyButton = normalizeData(legacyTypographyButton);
assert.equal(migratedTypographyButton.repaired, false);
assert.equal(migratedTypographyButton.changed, true);
assert.equal(migratedTypographyButton.data.typographyQuotesButtonAdded, true);
const migratedTransformGroup = migratedTypographyButton.data.tabs
  .find(tab => tab.id === 'utilities')
  ?.groups.find(group => group.id === 'utilities.transform');
assert.deepEqual(
  migratedTransformGroup?.buttons.map(button => button.builtinId ?? button.id),
  [
    'normalize-dates', 'transliterate', 'utilities.transform.codeNames',
    'typography-quotes',
  ],
);
const migratedQuotesButton = migratedTransformGroup?.buttons
  .find(button => button.builtinId === BUILTIN_IDS.typographyQuotes);
assert.equal(migratedQuotesButton?.icon, 'quote');
assert.equal(migratedQuotesButton?.labelKey, 'button.typographyQuotes');
assert.equal(normalizeData(migratedTypographyButton.data).changed, false);

const deletedTypographyButton = migratedTypographyButton.data;
const deletedTransform = deletedTypographyButton.tabs
  .find(tab => tab.id === 'utilities')
  ?.groups.find(group => group.id === 'utilities.transform');
deletedTransform!.buttons = deletedTransform?.buttons.filter(
  button => button.builtinId !== BUILTIN_IDS.typographyQuotes,
);
const afterDeletedTypography = normalizeData(deletedTypographyButton);
assert.equal(afterDeletedTypography.changed, false);
assert.equal(
  afterDeletedTypography.data.tabs
    .find(tab => tab.id === 'utilities')
    ?.groups.find(group => group.id === 'utilities.transform')
    ?.buttons.some(button => button.builtinId === BUILTIN_IDS.typographyQuotes),
  false,
);

const collidingTypographyButton = createDefaultConfig();
collidingTypographyButton.typographyQuotesButtonAdded = undefined;
const collidingTransform = collidingTypographyButton.tabs
  .find(tab => tab.id === 'utilities')
  ?.groups.find(group => group.id === 'utilities.transform');
assert.ok(collidingTransform);
collidingTransform.buttons = collidingTransform.buttons.filter(
  button => button.builtinId !== BUILTIN_IDS.typographyQuotes,
);
collidingTransform.buttons.push({
  id: 'utilities.transform.typographyQuotes',
  kind: 'separator',
});
const migratedCollidingTypography = normalizeData(collidingTypographyButton);
const collidingTypographyButtons = migratedCollidingTypography.data.tabs
  .find(tab => tab.id === 'utilities')
  ?.groups.find(group => group.id === 'utilities.transform')
  ?.buttons ?? [];
assert.equal(
  collidingTypographyButtons.some(button => button.builtinId === BUILTIN_IDS.typographyQuotes),
  true,
);
assert.equal(
  new Set(collidingTypographyButtons.map(button => button.id)).size,
  collidingTypographyButtons.length,
);

// The line move commands are inserted into existing legacy Lines menus once.
function createLegacyLinesConfig(): { config: ReturnType<typeof createDefaultConfig>; menu: ButtonConfig } {
  const config = createDefaultConfig();
  config.lineMoveItemsAdded = undefined;
  const paragraph = config.tabs
    .find(tab => tab.id === 'home')!
    .groups.find(group => group.id === 'home.paragraph')!;
  const menu: ButtonConfig = {
    id: 'home.paragraph.lines',
    kind: 'menu',
    icon: 'arrow-up-down',
    labelKey: 'button.lines',
    hintKey: 'hint.lines',
    size: 'small',
    hidden: false,
    menuItems: [
      { id: 'legacy.lines.sort', kind: 'builtin', builtinId: BUILTIN_IDS.sortLines, labelKey: 'button.sortLines', icon: 'arrow-up-down' },
      { id: 'legacy.lines.renumber', kind: 'builtin', builtinId: BUILTIN_IDS.renumberList, labelKey: 'button.renumberList', icon: 'list-ordered' },
      { id: 'legacy.lines.moveItemUp', kind: 'builtin', builtinId: BUILTIN_IDS.moveListItemUp, labelKey: 'button.moveListItemUp', icon: 'arrow-up' },
    ],
  };
  paragraph.buttons.push(menu);
  return { config, menu };
}

const legacyLines = createLegacyLinesConfig();
const migratedLines = normalizeData(legacyLines.config);
assert.equal(migratedLines.repaired, false);
assert.equal(migratedLines.changed, true);
assert.deepEqual(
  migratedLines.data.tabs
    .find(tab => tab.id === 'home')
    ?.groups.find(group => group.id === 'home.paragraph')
    ?.buttons.find(button => button.id === 'home.paragraph.lines')
    ?.menuItems?.filter(item => item.kind === 'builtin')
    .map(item => item.builtinId),
  [
    'sort-lines',
    'renumber-list',
    'move-line-up', 'move-line-down',
    'move-list-item-up',
  ],
);
assert.equal(migratedLines.data.lineMoveItemsAdded, true);
assert.equal(normalizeData(migratedLines.data).changed, false);

const deletedLines = migratedLines.data;
const deletedLinesMenu = deletedLines.tabs
  .find(tab => tab.id === 'home')
  ?.groups.find(group => group.id === 'home.paragraph')
  ?.buttons.find(button => button.id === 'home.paragraph.lines');
deletedLinesMenu!.menuItems = deletedLinesMenu?.menuItems?.filter(
  item => item.builtinId !== BUILTIN_IDS.moveLineUp && item.builtinId !== BUILTIN_IDS.moveLineDown,
);
const afterDeletedLines = normalizeData(deletedLines);
assert.equal(afterDeletedLines.changed, false);
assert.equal(
  afterDeletedLines.data.tabs
    .find(tab => tab.id === 'home')
    ?.groups.find(group => group.id === 'home.paragraph')
    ?.buttons.find(button => button.id === 'home.paragraph.lines')
    ?.menuItems?.some(item => item.builtinId === BUILTIN_IDS.moveLineUp),
  false,
);

// The legacy migration must not alter the new lists and sections menu.
const noLinesAnchor = createDefaultConfig();
noLinesAnchor.lineMoveItemsAdded = undefined;
const newBlocksItemsBefore = structuredClone(
  noLinesAnchor.tabs
    .find(tab => tab.id === 'home')
    ?.groups.find(group => group.id === 'home.paragraph')
    ?.buttons.find(button => button.id === 'home.paragraph.blocks')
    ?.menuItems,
);
const noLinesAnchorResult = normalizeData(noLinesAnchor);
assert.equal(noLinesAnchorResult.changed, true);
assert.equal(noLinesAnchorResult.data.lineMoveItemsAdded, true);
assert.deepEqual(
  noLinesAnchorResult.data.tabs
    .find(tab => tab.id === 'home')
    ?.groups.find(group => group.id === 'home.paragraph')
    ?.buttons.find(button => button.id === 'home.paragraph.blocks')
    ?.menuItems,
  newBlocksItemsBefore,
);

const collidingLines = createLegacyLinesConfig();
collidingLines.menu.menuItems?.push({ id: 'home.paragraph.lines.moveLineUp', kind: 'separator' });
const collidingLinesResult = normalizeData(collidingLines.config);
const collidingMenuItems = collidingLinesResult.data.tabs
  .find(tab => tab.id === 'home')
  ?.groups.find(group => group.id === 'home.paragraph')
  ?.buttons.find(button => button.id === 'home.paragraph.lines')?.menuItems ?? [];
assert.equal(collidingMenuItems.some(item => item.builtinId === BUILTIN_IDS.moveLineUp), true);
assert.equal(new Set(collidingMenuItems.map(item => item.id)).size, collidingMenuItems.length);

// Highlight moves out of the More menu into its own Font menu once.
const legacyHighlight = createDefaultConfig();
legacyHighlight.highlightMenuAdded = undefined;
const legacyHighlightFont = legacyHighlight.tabs[0].groups.find(group => group.id === 'home.font')!;
legacyHighlightFont.buttons = legacyHighlightFont.buttons.filter(
  button => button.id !== 'home.font.highlight',
);
legacyHighlightFont.buttons
  .find(button => button.id === 'home.font.more')
  ?.menuItems?.push({
    id: 'home.font.more.highlight',
    kind: 'builtin',
    builtinId: BUILTIN_IDS.toggleHighlight,
    labelKey: 'button.highlight',
    icon: 'highlighter',
  });
const migratedHighlight = normalizeData(legacyHighlight);
assert.equal(migratedHighlight.repaired, false);
assert.equal(migratedHighlight.changed, true);
assert.equal(migratedHighlight.data.highlightMenuAdded, true);
const migratedHighlightFont = migratedHighlight.data.tabs[0].groups
  .find(group => group.id === 'home.font')!;
assert.deepEqual(
  migratedHighlightFont.buttons.map(button => button.id),
  [
    'home.font.family', 'home.font.size', 'home.font.bold', 'home.font.italic',
    'home.font.underline', 'home.font.strike', 'home.font.color', 'home.font.changeCase',
    'home.font.clear', 'home.font.highlight', 'home.font.more',
  ],
);
assert.ok(migratedHighlightFont.buttons
  .find(button => button.id === 'home.font.more')
  ?.menuItems
  ?.every(item => item.builtinId !== BUILTIN_IDS.toggleHighlight));
assert.equal(
  migratedHighlightFont.buttons
    .find(button => button.id === 'home.font.highlight')
    ?.menuItems
    ?.filter(item => item.kind === 'command' && item.commandId?.startsWith('editor:toggle-highlight'))
    .length,
  7,
);
assert.equal(normalizeData(migratedHighlight.data).changed, false);

// Existing custom highlight menus are not duplicated by the migration.
const customHighlight = createDefaultConfig();
customHighlight.highlightMenuAdded = undefined;
const customHighlightFont = customHighlight.tabs[0].groups.find(group => group.id === 'home.font')!;
customHighlightFont.buttons = customHighlightFont.buttons.filter(
  button => button.id !== 'home.font.highlight',
);
customHighlightFont.buttons.push({
  id: 'home.font.highlight',
  kind: 'menu',
  menuItems: [],
  icon: 'highlighter',
  size: 'small',
  hidden: false,
});
const migratedCustomHighlight = normalizeData(customHighlight);
assert.equal(migratedCustomHighlight.changed, true);
assert.equal(
  migratedCustomHighlight.data.tabs[0].groups
    .find(group => group.id === 'home.font')
    ?.buttons.filter(button => button.id === 'home.font.highlight').length,
  1,
);
assert.equal(
  migratedCustomHighlight.data.tabs[0].groups
    .find(group => group.id === 'home.font')
    ?.buttons.find(button => button.id === 'home.font.highlight')?.menuItems?.length,
  0,
);

// The readable line length toggle is inserted once into legacy View tabs and reading bars.
const legacyReadable = createDefaultConfig();
legacyReadable.readableLineLengthAdded = undefined;
const legacyDisplay = legacyReadable.tabs
  .find(tab => tab.id === 'view')
  ?.groups.find(group => group.id === 'view.display');
if (legacyDisplay) {
  legacyDisplay.buttons = legacyDisplay.buttons.filter(
    button => button.commandId !== 'editor:toggle-readable-line-length',
  );
}
legacyReadable.reading.buttons = legacyReadable.reading.buttons.filter(
  button => button.commandId !== 'editor:toggle-readable-line-length',
);
const migratedReadable = normalizeData(legacyReadable);
assert.equal(migratedReadable.repaired, false);
assert.equal(migratedReadable.changed, true);
assert.equal(migratedReadable.data.readableLineLengthAdded, true);
const migratedDisplay = migratedReadable.data.tabs
  .find(tab => tab.id === 'view')
  ?.groups.find(group => group.id === 'view.display');
assert.deepEqual(
  migratedDisplay?.buttons.map(button => button.id),
  [
    'view.display.outline',
    'view.display.collapse',
    'view.display.expand',
    'view.display.properties',
    'view.display.readableLineLength',
  ],
);
assert.deepEqual(migratedReadable.data.reading.buttons.map(button => button.id), [
  'reading.find',
  'reading.edit',
  'reading.properties',
  'reading.hideProperties',
  'reading.readableLineLength',
  'reading.settings',
]);
assert.equal(normalizeData(migratedReadable.data).changed, false);

const readableWithExisting = createDefaultConfig();
readableWithExisting.readableLineLengthAdded = undefined;
const readableResult = normalizeData(readableWithExisting);
assert.equal(
  readableResult.data.reading.buttons
    .filter(button => button.commandId === 'editor:toggle-readable-line-length').length,
  1,
);

const readableRemoved = migratedReadable.data;
const removedDisplay = readableRemoved.tabs
  .find(tab => tab.id === 'view')
  ?.groups.find(group => group.id === 'view.display');
if (removedDisplay) {
  removedDisplay.buttons = removedDisplay.buttons.filter(
    button => button.commandId !== 'editor:toggle-readable-line-length',
  );
}
readableRemoved.reading.buttons = readableRemoved.reading.buttons.filter(
  button => button.commandId !== 'editor:toggle-readable-line-length',
);
const afterReadableRemoved = normalizeData(readableRemoved);
assert.equal(afterReadableRemoved.changed, false);
assert.equal(
  afterReadableRemoved.data.reading.buttons
    .some(button => button.commandId === 'editor:toggle-readable-line-length'),
  false,
);

const legacyConvert = createDefaultConfig();
const legacyObjects = legacyConvert.tabs
  .find(tab => tab.id === 'insert')
  ?.groups.find(group => group.id === 'insert.tableTools');
assert.ok(legacyObjects);
if (legacyObjects) {
  legacyObjects.id = 'insert.objects';
  legacyObjects.buttons = legacyObjects.buttons.filter(
    button => button.id !== 'insert.objects.convertTextToTable',
  );
}
legacyConvert.tabs
  .find(tab => tab.id === 'table')
  ?.groups.find(group => group.id === 'table.processing')
  ?.buttons.push({
    id: 'table.convert.toTable',
    kind: 'builtin',
    builtinId: BUILTIN_IDS.tableTextToTable,
    icon: 'table',
    size: 'small',
    hidden: false,
  });
const converted = normalizeData(legacyConvert);
assert.equal(converted.repaired, false);
assert.equal(converted.changed, true);
assert.equal(
  converted.data.tabs
    .find(tab => tab.id === 'table')
    ?.groups.some(group => group.buttons.some(button => button.id === 'table.convert.toTable')),
  false,
);
const convertedIds = converted.data.tabs
  .find(tab => tab.id === 'insert')
  ?.groups.find(group => group.id === 'insert.objects')
  ?.buttons.map(button => button.id) ?? [];
assert.equal(
  convertedIds.indexOf('insert.objects.convertTextToTable'),
  convertedIds.indexOf('insert.objects.table') + 1,
);
assert.equal(normalizeData(converted.data).changed, false);

// A legacy conversion button also lands in the new Tables group.
const legacyConvertFallback = createDefaultConfig();
const fallbackTableTools = legacyConvertFallback.tabs
  .find(tab => tab.id === 'insert')
  ?.groups.find(group => group.id === 'insert.tableTools');
assert.ok(fallbackTableTools);
if (fallbackTableTools) {
  fallbackTableTools.buttons = fallbackTableTools.buttons.filter(
    button => button.id !== 'insert.objects.convertTextToTable',
  );
}
legacyConvertFallback.tabs
  .find(tab => tab.id === 'table')
  ?.groups.find(group => group.id === 'table.processing')
  ?.buttons.push({
    id: 'table.convert.toTable',
    kind: 'builtin',
    builtinId: BUILTIN_IDS.tableTextToTable,
    icon: 'table',
    size: 'small',
    hidden: false,
  });
const fallbackConverted = normalizeData(legacyConvertFallback);
assert.equal(fallbackConverted.changed, true);
const fallbackIds = fallbackConverted.data.tabs
  .find(tab => tab.id === 'insert')
  ?.groups.find(group => group.id === 'insert.tableTools')
  ?.buttons.map(button => button.id) ?? [];
assert.equal(
  fallbackIds.indexOf('insert.objects.convertTextToTable'),
  fallbackIds.indexOf('insert.objects.table') + 1,
);
assert.equal(normalizeData(fallbackConverted.data).changed, false);

const tableButtons = tableTab?.groups.flatMap(group => group.buttons) ?? [];
const tableActionItems = tableButtons.flatMap(button => [
  { id: button.id, icon: button.icon },
  ...(button.menuItems ?? [])
    .filter(item => item.kind !== 'separator')
    .map(item => ({ id: item.id, icon: item.icon ?? '' })),
]);
const tableIcon = (id: string): string | undefined =>
  tableActionItems.find(item => item.id === id)?.icon;
assert.equal(tableIcon('table.rows.before'), 'rows-2-plus-top');
assert.equal(tableIcon('table.rows.after'), 'rows-2-plus-bottom');
assert.equal(tableIcon('table.rows.up'), 'arrow-up');
assert.equal(tableIcon('table.rows.down'), 'arrow-down');
assert.equal(tableIcon('table.columns.before'), 'columns-2-plus-left');
assert.equal(tableIcon('table.columns.after'), 'columns-2-plus-right');
assert.equal(tableIcon('table.columns.left'), 'arrow-left');
assert.equal(tableIcon('table.columns.right'), 'arrow-right');
assert.equal(tableIcon('table.data.sortAsc'), 'sort-asc');
assert.equal(tableIcon('table.data.sortDesc'), 'sort-desc');
assert.equal(tableIcon('table.data.transpose'), 'move-3d');

const oldTableIcons = createDefaultConfig();
const oldIconValues: Record<string, string> = {
  'table.rows.before': 'arrow-up',
  'table.rows.after': 'arrow-down',
  'table.rows.up': 'arrow-up',
  'table.rows.down': 'arrow-down',
  'table.columns.before': 'arrow-left',
  'table.columns.after': 'arrow-right',
  'table.columns.left': 'arrow-left',
  'table.columns.right': 'arrow-right',
  'table.data.sortAsc': 'arrow-up-down',
  'table.data.sortDesc': 'arrow-up-down',
  'table.data.transpose': 'arrow-right-left',
};
for (const group of oldTableIcons.tabs.find(tab => tab.id === 'table')?.groups ?? []) {
  for (const button of group.buttons) {
    const oldIcon = oldIconValues[button.id];
    if (oldIcon) button.icon = oldIcon;
  }
}
const refreshedIcons = normalizeData(oldTableIcons);
assert.equal(refreshedIcons.changed, true);
const refreshedButtons = refreshedIcons.data.tabs
  .find(tab => tab.id === 'table')
  ?.groups.flatMap(group => group.buttons) ?? [];
const iconById = new Map(refreshedButtons.flatMap(button => [
  [button.id, button.icon] as const,
  ...(button.menuItems ?? [])
    .filter(item => item.kind !== 'separator')
    .map(item => [item.id, item.icon ?? ''] as const),
]));
assert.equal(iconById.get('table.rows.before'), 'arrow-up-from-line');
assert.equal(iconById.get('table.rows.up'), 'arrow-up');
assert.equal(iconById.get('table.columns.left'), 'arrow-left');
assert.equal(iconById.get('table.data.sortAsc'), 'sort-asc');
assert.equal(iconById.get('table.data.transpose'), 'move-3d');
assert.equal(normalizeData(refreshedIcons.data).changed, false);

const legacyChangeCase = createDefaultConfig();
const legacyChangeCaseButton = legacyChangeCase.tabs
  .flatMap(tab => tab.groups)
  .flatMap(group => group.buttons)
  .find(button => button.id === 'home.font.changeCase');
assert.ok(legacyChangeCaseButton);
legacyChangeCaseButton.icon = 'a-large-small';
const migratedChangeCase = normalizeData(legacyChangeCase);
assert.equal(migratedChangeCase.changed, true);
assert.equal(
  migratedChangeCase.data.tabs
    .flatMap(tab => tab.groups)
    .flatMap(group => group.buttons)
    .find(button => button.id === 'home.font.changeCase')?.icon,
  'case-upper',
);

const customChangeCase = createDefaultConfig();
const customChangeCaseButton = customChangeCase.tabs
  .flatMap(tab => tab.groups)
  .flatMap(group => group.buttons)
  .find(button => button.id === 'home.font.changeCase');
assert.ok(customChangeCaseButton);
customChangeCaseButton.icon = 'star';
const customChangeCaseResult = normalizeData(customChangeCase);
assert.equal(customChangeCaseResult.changed, false);
assert.equal(
  customChangeCaseResult.data.tabs
    .flatMap(tab => tab.groups)
    .flatMap(group => group.buttons)
    .find(button => button.id === 'home.font.changeCase')?.icon,
  'star',
);

const advancedIcons = createDefaultConfig();
const advancedIconValues: Record<string, string> = {
  'table.rows.up': 'moveRowUp',
  'table.rows.down': 'moveRowDown',
  'table.columns.left': 'moveColumnLeft',
  'table.columns.right': 'moveColumnRight',
  'table.data.sortAsc': 'sortAsc',
  'table.data.sortDesc': 'sortDesc',
  'table.data.transpose': 'transpose',
};
for (const group of advancedIcons.tabs.find(tab => tab.id === 'table')?.groups ?? []) {
  for (const button of group.buttons) {
    const oldIcon = advancedIconValues[button.id];
    if (oldIcon) button.icon = oldIcon;
  }
}
const migratedAdvanced = normalizeData(advancedIcons);
assert.equal(migratedAdvanced.changed, true);
const advancedButtons = migratedAdvanced.data.tabs
  .find(tab => tab.id === 'table')
  ?.groups.flatMap(group => group.buttons) ?? [];
const advancedIconById = new Map(advancedButtons.flatMap(button => [
  [button.id, button.icon] as const,
  ...(button.menuItems ?? [])
    .filter(item => item.kind !== 'separator')
    .map(item => [item.id, item.icon ?? ''] as const),
]));
assert.equal(advancedIconById.get('table.rows.up'), 'arrow-up');
assert.equal(advancedIconById.get('table.rows.down'), 'arrow-down');
assert.equal(advancedIconById.get('table.columns.left'), 'arrow-left');
assert.equal(advancedIconById.get('table.columns.right'), 'arrow-right');
assert.equal(advancedIconById.get('table.data.sortAsc'), 'sort-asc');
assert.equal(advancedIconById.get('table.data.sortDesc'), 'sort-desc');
assert.equal(advancedIconById.get('table.data.transpose'), 'move-3d');

const nulledSource = createDefaultConfig();
const nulledTable = nulledSource.tabs
  .find(tab => tab.id === 'insert')
  ?.groups.find(group => group.id === 'insert.tableTools')
  ?.buttons.find(button => button.id === 'insert.objects.table');
if (nulledTable) nulledTable.labelKey = null;
const nulled = normalizeData(nulledSource);
assert.equal(nulled.repaired, false);
assert.equal(
  nulled.data.tabs
    .find(tab => tab.id === 'insert')
    ?.groups.find(group => group.id === 'insert.tableTools')
    ?.buttons.find(button => button.id === 'insert.objects.table')
    ?.labelKey,
  null,
);

const hintSource = createDefaultConfig();
const hintUndo = hintSource.tabs[0].groups[0].buttons[0];
hintUndo.hint = '  My custom hint  ';
const hinted = normalizeData(hintSource);
assert.equal(hinted.repaired, false);
assert.equal(hinted.data.tabs[0].groups[0].buttons[0].hint, 'My custom hint');

const hiddenHintSource = createDefaultConfig();
hiddenHintSource.tabs[0].groups[0].buttons[0].hint = null;
const hiddenHint = normalizeData(hiddenHintSource);
assert.equal(hiddenHint.repaired, false);
assert.equal(hiddenHint.data.tabs[0].groups[0].buttons[0].hint, null);

const emptyHintSource = createDefaultConfig();
emptyHintSource.tabs[0].groups[0].buttons[0].hint = '   ';
const emptyHint = normalizeData(emptyHintSource);
assert.equal(emptyHint.repaired, false);
assert.equal(emptyHint.data.tabs[0].groups[0].buttons[0].hint, undefined);

const nulledHintKeySource = createDefaultConfig();
const nulledHintKeyTable = nulledHintKeySource.tabs
  .find(tab => tab.id === 'insert')
  ?.groups.find(group => group.id === 'insert.tableTools')
  ?.buttons.find(button => button.id === 'insert.objects.table');
if (nulledHintKeyTable) nulledHintKeyTable.hintKey = null;
const nulledHintKey = normalizeData(nulledHintKeySource);
assert.equal(nulledHintKey.repaired, false);
assert.equal(
  nulledHintKey.data.tabs
    .find(tab => tab.id === 'insert')
    ?.groups.find(group => group.id === 'insert.tableTools')
    ?.buttons.find(button => button.id === 'insert.objects.table')
    ?.hintKey,
  null,
);

const withoutReading: Record<string, unknown> = createDefaultConfig();
delete withoutReading.reading;
const withoutReadingResult = normalizeData(withoutReading);
assert.equal(withoutReadingResult.repaired, false);
assert.equal(withoutReadingResult.data.reading.mode, 'compact');
assert.equal(withoutReadingResult.data.reading.hideProperties, false);
assert.equal(withoutReadingResult.data.reading.tableSort, true);
assert.equal(withoutReadingResult.data.reading.buttons.length, 6);

const centered = createDefaultConfig();
centered.reading.align = 'center';
assert.equal(normalizeData(centered).data.reading.align, 'center');

const hiddenProperties = createDefaultConfig();
hiddenProperties.reading.hideProperties = true;
assert.equal(normalizeData(hiddenProperties).data.reading.hideProperties, true);

const tableSortDisabled = createDefaultConfig();
tableSortDisabled.reading.tableSort = false;
assert.equal(normalizeData(tableSortDisabled).data.reading.tableSort, false);

const legacyTableSort = createDefaultConfig() as unknown as Record<string, unknown>;
delete (legacyTableSort.reading as Record<string, unknown>).tableSort;
assert.equal(normalizeData(legacyTableSort).data.reading.tableSort, true);

const invalidTableSort = createDefaultConfig() as unknown as Record<string, unknown>;
(invalidTableSort.reading as Record<string, unknown>).tableSort = 'no';
const invalidTableSortResult = normalizeData(invalidTableSort);
assert.equal(invalidTableSortResult.data.reading.tableSort, true);
assert.equal(invalidTableSortResult.repaired, true);

const excludedFolders = createDefaultConfig();
assert.deepEqual(excludedFolders.reading.excludedFolders, []);
excludedFolders.reading.excludedFolders = [
  ' Dashboards\\ ',
  '/Projects//Home/',
  'Dashboards',
  '..',
];
const excludedFoldersResult = normalizeData(excludedFolders);
assert.deepEqual(
  excludedFoldersResult.data.reading.excludedFolders,
  ['Dashboards', 'Projects/Home'],
);
assert.equal(excludedFoldersResult.repaired, true);

const readingMutations = createDefaultConfig();
const readingOriginal = readingMutations.reading.buttons.map(button => button.id);
assert.equal(
  moveReadingButtonBy(readingMutations, readingOriginal[0], 1),
  true,
);
assert.deepEqual(readingMutations.reading.buttons.map(button => button.id), [
  readingOriginal[1],
  readingOriginal[0],
  readingOriginal[2],
  readingOriginal[3],
  readingOriginal[4],
  readingOriginal[5],
]);
const addedReading = addReadingCommandButton(readingMutations, {
  id: 'editor:insert-table',
  name: 'Insert table',
  icon: 'table',
} as never);
assert.equal(addedReading.commandId, 'editor:insert-table');
assert.equal(deleteReadingButton(readingMutations, addedReading.id), true);
assert.ok(!readingMutations.reading.buttons.some(button => button.id === addedReading.id));

const noHotkeySetting = createDefaultConfig() as unknown as Record<string, unknown>;
delete noHotkeySetting.showHotkeys;
const noHotkeyResult = normalizeData(noHotkeySetting);
assert.equal(noHotkeyResult.repaired, false);
assert.equal(noHotkeyResult.data.showHotkeys, true);

const hiddenHotkeys = createDefaultConfig();
hiddenHotkeys.showHotkeys = false;
assert.equal(normalizeData(hiddenHotkeys).data.showHotkeys, false);

const noLinkContextSetting: Partial<PluginData> = createDefaultConfig();
delete noLinkContextSetting.showLinkContextMenu;
const noLinkContextResult = normalizeData(noLinkContextSetting);
assert.equal(noLinkContextResult.repaired, false);
assert.equal(noLinkContextResult.data.showLinkContextMenu, true);

const hiddenLinkContext = createDefaultConfig();
hiddenLinkContext.showLinkContextMenu = false;
const hiddenLinkContextResult = normalizeData(hiddenLinkContext);
assert.equal(hiddenLinkContextResult.data.showLinkContextMenu, false);
assert.equal(hiddenLinkContextResult.repaired, false);
assert.equal(normalizeData(hiddenLinkContextResult.data).data.showLinkContextMenu, false);
assert.equal(normalizeData(hiddenLinkContextResult.data).repaired, false);

for (const invalid of [null, 'false', 0]) {
  const invalidLinkContext = normalizeData({
    ...createDefaultConfig(),
    showLinkContextMenu: invalid,
  });
  assert.equal(invalidLinkContext.data.showLinkContextMenu, true);
  assert.equal(invalidLinkContext.repaired, true);
}

const linkMenuDisabled = createDefaultConfig();
linkMenuDisabled.showLinkContextMenu = false;
const linkMenuExport = serializeSettings(linkMenuDisabled, '1.0.1');
const linkMenuImport = parseSettingsFile(linkMenuExport);
assert.equal(linkMenuImport.ok, true);
if (linkMenuImport.ok) {
  assert.equal(linkMenuImport.data.showLinkContextMenu, false);
  const mergedLinkMenu = mergePanelData(linkMenuImport.data, []);
  assert.equal(mergedLinkMenu.showLinkContextMenu, false);
  const renormalizedLinkMenu = normalizeData(mergedLinkMenu);
  assert.equal(renormalizedLinkMenu.data.showLinkContextMenu, false);
  assert.equal(renormalizedLinkMenu.repaired, false);
}

const copyData = createDefaultConfig();
const copyHome = copyData.tabs.find(tab => tab.id === 'home')!;
const copyService = copyHome.groups.find(group => group.id === 'home.service')!;
const copyInsert = copyData.tabs.find(tab => tab.id === 'insert')!;
const copiedGroup = copyGroupToTab(copyData, 'home.service', 'insert');
assert.ok(copiedGroup);
assert.notEqual(copiedGroup.id, 'home.service');
assert.equal(copiedGroup.id, 'insert.service');
assert.equal(copiedGroup.name, undefined);
assert.equal(defaultGroupName(copiedGroup.id), 'Settings');
assert.equal(copiedGroup.pinned, true);
assert.equal(copiedGroup.buttons.length, copyService.buttons.length);
assert.notEqual(copiedGroup.buttons[0].id, copyService.buttons[0].id);
assert.equal(copiedGroup.buttons[0].builtinId, 'open-settings');
assert.equal(copyInsert.groups[copyInsert.groups.length - 1], copiedGroup);
assert.equal(copyGroupToTab(copyData, 'home.service', 'home'), null);

const copyObjects = copyInsert.groups.find(group => group.id === 'insert.tableTools')!;
copyObjects.name = 'My tables';
const namedGroupCopy = copyGroupToTab(copyData, 'insert.tableTools', 'view');
assert.ok(namedGroupCopy);
assert.equal(namedGroupCopy.id, 'view.tableTools');
assert.equal(namedGroupCopy.name, 'My tables');

const copyLinks = copyInsert.groups.find(group => group.id === 'insert.links')!;
const copiedButton = copyButtonToGroup(copyData, copyService.buttons[0].id, 'insert.links');
assert.ok(copiedButton);
assert.notEqual(copiedButton.id, copyService.buttons[0].id);
assert.equal(copiedButton.builtinId, 'open-settings');
assert.equal(copiedButton.labelKey, 'button.settings');
assert.equal(copyLinks.buttons[copyLinks.buttons.length - 1], copiedButton);
assert.equal(copyButtonToGroup(copyData, copyService.buttons[0].id, 'home.service'), null);

const secondCopiedButton = copyButtonToGroup(copyData, copyService.buttons[0].id, 'view.views');
assert.ok(secondCopiedButton);
assert.notEqual(secondCopiedButton.id, copiedButton.id);

const breakData = createDefaultConfig();
const breakHome = breakData.tabs.find(tab => tab.id === 'home')!;
const breakFont = breakHome.groups.find(group => group.id === 'home.font')!;
const breakButton = breakFont.buttons[2];
breakButton.breakAfter = true;
const breakCopy = copyButtonToGroup(breakData, breakButton.id, 'home.clipboard');
assert.ok(breakCopy);
assert.equal(breakCopy.breakAfter, undefined);
assert.equal(breakButton.breakAfter, true);

assert.ok(moveButtonToIndex(breakData, breakButton.id, 'home.font', 0));
assert.equal(breakButton.breakAfter, true);
assert.ok(moveButtonToIndex(breakData, breakButton.id, 'home.clipboard', 0));
assert.equal(breakButton.breakAfter, undefined);

const mergeBreakData = createDefaultConfig();
const mergeFont = mergeBreakData.tabs[0].groups.find(group => group.id === 'home.font')!;
mergeFont.buttons[1].breakAfter = true;
assert.ok(deleteGroupMoveButtons(mergeBreakData, 'home.font', 'home.clipboard'));
const mergedBreakButton = mergeBreakData.tabs[0].groups
  .find(group => group.id === 'home.clipboard')
  ?.buttons.find(button => button.id === 'home.font.size');
assert.ok(mergedBreakButton);
assert.equal(mergedBreakButton.breakAfter, undefined);

const expandLabels = createDefaultConfig();
expandLabels.expandGroupLabels = true;
assert.equal(normalizeData(expandLabels).data.expandGroupLabels, true);

const normalizedBreak = createDefaultConfig();
const normalizedBreakFont = normalizedBreak.tabs[0].groups.find(group => group.id === 'home.font')!;
normalizedBreakFont.buttons[4].breakAfter = true;
const normalizedBreakResult = normalizeData(normalizedBreak);
assert.equal(normalizedBreakResult.repaired, false);
assert.equal(normalizedBreakResult.data.tabs[0].groups
  .find(group => group.id === 'home.font')
  ?.buttons[4].breakAfter, true);

const normalizedRequiresText = createDefaultConfig();
const requiresTextButton = normalizedRequiresText.tabs[0].groups
  .flatMap(group => group.buttons)
  .find(button => button.kind === 'command');
assert.ok(requiresTextButton);
requiresTextButton.requiresText = true;
const requiresTextResult = normalizeData(normalizedRequiresText);
assert.equal(requiresTextResult.repaired, false);
assert.equal(requiresTextResult.data.tabs[0].groups
  .flatMap(group => group.buttons)
  .find(button => button.id === requiresTextButton.id)?.requiresText, true);

const normalizedMenuRequiresText = createDefaultConfig();
const requiresTextMenu = normalizedMenuRequiresText.tabs[0].groups
  .flatMap(group => group.buttons)
  .find(button => button.kind === 'menu');
assert.ok(requiresTextMenu);
requiresTextMenu.menuItems = [{
  id: 'menu-item-requires-text',
  kind: 'command',
  commandId: 'editor:toggle-bold',
  requiresText: true,
}];
const menuRequiresTextResult = normalizeData(normalizedMenuRequiresText);
assert.equal(menuRequiresTextResult.repaired, false);
assert.equal(menuRequiresTextResult.data.tabs[0].groups
  .flatMap(group => group.buttons)
  .find(button => button.id === requiresTextMenu.id)
  ?.menuItems?.find(item => item.id === 'menu-item-requires-text')?.requiresText, true);

const copiedGroupBreakData = createDefaultConfig();
const copiedGroupFont = copiedGroupBreakData.tabs[0].groups.find(group => group.id === 'home.font')!;
copiedGroupFont.buttons[1].breakAfter = true;
const copiedFontGroup = copyGroupToTab(copiedGroupBreakData, 'home.font', 'insert');
assert.ok(copiedFontGroup);
assert.equal(copiedFontGroup.buttons[1].breakAfter, true);

const menuCopyData = createDefaultConfig();
const menuCopyStyles = menuCopyData.tabs[0].groups.find(group => group.id === 'home.paragraph')!.buttons[0];
const menuCopyClipboard = menuCopyData.tabs[0].groups.find(group => group.id === 'home.clipboard')!;
const menuCopyCut = menuCopyClipboard.buttons.find(button => button.id === 'home.clipboard.cut')!;
const menuCopyItemsBefore = menuCopyStyles.menuItems?.length ?? 0;
const copiedMenuItem = copyButtonToMenu(menuCopyData, menuCopyCut.id, menuCopyStyles.id);
assert.ok(copiedMenuItem);
assert.equal(copiedMenuItem.kind, 'builtin');
assert.equal(copiedMenuItem.builtinId, 'clipboard-cut');
assert.equal(copiedMenuItem.labelKey, undefined);
assert.equal(menuCopyStyles.menuItems?.length, menuCopyItemsBefore + 1);
assert.ok(menuCopyClipboard.buttons.some(button => button.id === menuCopyCut.id));

const menuMoveData = createDefaultConfig();
const menuMoveStyles = menuMoveData.tabs[0].groups.find(group => group.id === 'home.paragraph')!.buttons[0];
const menuMoveClipboard = menuMoveData.tabs[0].groups.find(group => group.id === 'home.clipboard')!;
const menuMoveCopy = menuMoveClipboard.buttons.find(button => button.id === 'home.clipboard.copy')!;
const movedMenuItem = moveButtonToMenu(menuMoveData, menuMoveCopy.id, menuMoveStyles.id);
assert.ok(movedMenuItem);
assert.equal(movedMenuItem.builtinId, 'clipboard-copy');
assert.ok(!menuMoveClipboard.buttons.some(button => button.id === menuMoveCopy.id));
assert.ok(menuMoveStyles.menuItems?.some(item => item.id === movedMenuItem.id));
assert.equal(moveButtonToMenu(menuMoveData, menuMoveStyles.id, menuMoveStyles.id), null);

const removeData = createDefaultConfig();
assert.equal(removeButtonsFromRibbon(removeData, ['home.clipboard.cut', 'home.clipboard.copy']), 2);
assert.ok(!removeData.tabs[0].groups
  .find(group => group.id === 'home.clipboard')
  ?.buttons.some(button => button.id === 'home.clipboard.cut'));
assert.ok(menuCopyCut);
assert.ok(menuItemFromButton(menuCopyCut, new Set())?.id);

const transferData = createDefaultConfig();
assert.deepEqual(summarizeSettings(transferData), {
  tabs: 5,
  groups: 21,
  buttons: 88,
  readingButtons: 6,
  floatingButtons: 17,
});
const exportedJson = serializeSettings(transferData, '0.4.0');
const exportedRaw = JSON.parse(exportedJson);
assert.equal(exportedRaw.format, EXPORT_FORMAT);
assert.equal(exportedRaw.formatVersion, EXPORT_FORMAT_VERSION);
assert.equal(exportedRaw.schemaVersion, EXPORT_SCHEMA_VERSION);
assert.equal(exportedRaw.data.lastTabId, undefined);
assert.equal(exportFileName(new Date(2026, 11, 8)), 'custom-ribbon-toolbar-2026-12-08.json');

const imported = parseSettingsFile(exportedJson);
assert.equal(imported.ok, true);
if (imported.ok) {
  assert.deepEqual(imported.summary, { tabs: 5, groups: 21, buttons: 88, readingButtons: 6, floatingButtons: 17 });
  assert.equal(imported.data.reading.buttons.length, 6);
  assert.equal(imported.data.floating.buttons.length, 17);
  assert.equal(imported.repaired, false);
  assert.equal(imported.pluginVersion, '0.4.0');
}

const legacyFloatingExport = JSON.parse(exportedJson);
delete legacyFloatingExport.data.floating;
const legacyFloatingImport = parseSettingsFile(JSON.stringify(legacyFloatingExport));
assert.equal(legacyFloatingImport.ok, true);
if (legacyFloatingImport.ok) {
  assert.equal(legacyFloatingImport.data.floating.enabled, false);
  assert.equal(legacyFloatingImport.data.floating.buttons.length, 17);
}

assert.deepEqual(parseSettingsFile('{'), { ok: false, error: 'invalid-json' });
assert.deepEqual(
  parseSettingsFile(JSON.stringify({ ...exportedRaw, format: 'other' })),
  { ok: false, error: 'wrong-format' },
);
assert.deepEqual(
  parseSettingsFile(JSON.stringify({ ...exportedRaw, formatVersion: 99 })),
  { ok: false, error: 'unsupported-format-version' },
);
assert.deepEqual(
  parseSettingsFile(JSON.stringify({ ...exportedRaw, schemaVersion: 99 })),
  { ok: false, error: 'unsupported-schema-version' },
);
assert.deepEqual(
  parseSettingsFile(JSON.stringify({ ...exportedRaw, data: { reading: { buttons: [] } } })),
  { ok: false, error: 'invalid-data' },
);
assert.deepEqual(
  parseSettingsFile('x'.repeat(MAX_IMPORT_SIZE + 1)),
  { ok: false, error: 'too-large' },
);

const repairedRaw = JSON.parse(exportedJson);
repairedRaw.data.tabs[0].groups[0].buttons = 'broken';
const repairedImport = parseSettingsFile(JSON.stringify(repairedRaw));
assert.equal(repairedImport.ok, true);
if (repairedImport.ok) assert.equal(repairedImport.repaired, true);

// Missing color fields fall back to defaults without being marked as repaired
const partialColors = createDefaultConfig() as unknown as Record<string, unknown>;
delete partialColors.colors;
delete partialColors.wrapToolbar;
const partialColorsResult = normalizeData(partialColors);
assert.equal(partialColorsResult.repaired, false);
assert.equal(partialColorsResult.data.wrapToolbar, false);
assert.deepEqual(partialColorsResult.data.colors, {
  font: null,
  background: null,
  recentFont: [],
  recentBackground: [],
});

const wrapped = createDefaultConfig();
wrapped.wrapToolbar = true;
assert.equal(normalizeData(wrapped).data.wrapToolbar, true);

const colorState = createDefaultConfig();
colorState.colors = {
  font: '#abc',
  background: '#FFD00066',
  recentFont: ['#abc', 'invalid', '#FF0000'],
  recentBackground: ['#448AFF59'],
};
const normalizedColors = normalizeData(colorState);
assert.equal(normalizedColors.data.colors.font, '#AABBCC');
assert.equal(normalizedColors.data.colors.background, '#FFD00066');
assert.deepEqual(normalizedColors.data.colors.recentFont, ['#AABBCC', '#FF0000']);
assert.deepEqual(normalizedColors.data.colors.recentBackground, ['#448AFF59']);
assert.equal(normalizedColors.repaired, true);

// Missing font fields fall back to defaults without being marked as repaired
const partialFonts = createDefaultConfig() as unknown as Record<string, unknown>;
delete partialFonts.fonts;
const partialFontsResult = normalizeData(partialFonts);
assert.equal(partialFontsResult.repaired, false);
assert.deepEqual(partialFontsResult.data.fonts, { recent: [], onlyInstalled: true });

const fontState = createDefaultConfig();
fontState.fonts = {
  recent: [
    'Georgia, serif',
    ' georgia,  serif ',
    'Bad;Font',
    'Times New Roman, serif',
    'Arial, sans-serif',
    'Verdana, sans-serif',
    'Consolas, monospace',
    'Courier New, Courier, monospace',
    'Trebuchet MS, Tahoma, sans-serif',
    'Calibri, Segoe UI, sans-serif',
  ],
  onlyInstalled: false,
};
const normalizedFonts = normalizeData(fontState);
assert.deepEqual(normalizedFonts.data.fonts.recent, [
  'Georgia, serif',
  'Times New Roman, serif',
  'Arial, sans-serif',
  'Verdana, sans-serif',
  'Consolas, monospace',
  'Courier New, Courier, monospace',
  'Trebuchet MS, Tahoma, sans-serif',
  'Calibri, Segoe UI, sans-serif',
]);
assert.equal(normalizedFonts.data.fonts.onlyInstalled, false);
assert.equal(normalizedFonts.repaired, true);

const floatingDefaults = createDefaultConfig().floating;
assert.equal(floatingDefaults.enabled, false);
assert.equal(floatingDefaults.placement, 'auto');
assert.equal(floatingDefaults.buttons.length, 17);
assert.ok(floatingDefaults.buttons.every(button => button.size === 'small'));

const floatingHiddenData = createDefaultConfig();
floatingHiddenData.floating.buttons[0].hidden = true;
assert.equal(floatingButtons(floatingHiddenData).length, 16);

const floatingBreakData = createDefaultConfig();
floatingBreakData.floating.buttons[2].breakAfter = true;
const floatingBreakResult = normalizeData(floatingBreakData);
assert.equal(floatingBreakResult.repaired, false);
assert.equal(floatingBreakResult.data.floating.buttons[2].breakAfter, true);

const floatingOldData = createDefaultConfig() as unknown as Record<string, unknown>;
delete floatingOldData.floating;
const floatingOldResult = normalizeData(floatingOldData);
assert.equal(floatingOldResult.repaired, false);
assert.equal(floatingOldResult.changed, true);
assert.equal(floatingOldResult.data.floating.enabled, false);
assert.equal(floatingOldResult.data.floating.buttons.length, 17);

const brokenFloatingData = createDefaultConfig();
brokenFloatingData.floating = {
  enabled: true,
  placement: 'sideways',
  buttons: 'broken',
} as never;
const brokenFloatingResult = normalizeData(brokenFloatingData);
assert.equal(brokenFloatingResult.repaired, true);
assert.equal(brokenFloatingResult.data.floating.enabled, true);
assert.equal(brokenFloatingResult.data.floating.placement, 'auto');
assert.equal(brokenFloatingResult.data.floating.buttons.length, 17);

const paletteActions = BUILTINS.filter(action => action.commandId && action.commandPalette);
assert.ok(paletteActions.length >= 20);
assert.equal(
  new Set(paletteActions.map(action => action.commandId)).size,
  paletteActions.length,
);
assert.ok(paletteActions.some(action => action.id === BUILTIN_IDS.toggleBold));
assert.ok(paletteActions.some(action => action.id === BUILTIN_IDS.alignCenter));
assert.ok(paletteActions.some(action => action.id === BUILTIN_IDS.clearFormatting));
assert.ok(paletteActions.some(action => action.id === BUILTIN_IDS.fontSize));
assert.ok(paletteActions.some(action => action.id === BUILTIN_IDS.fontFamily));
assert.ok(paletteActions.some(action => action.id === BUILTIN_IDS.tableOfContents));
assert.ok(paletteActions.some(action => action.id === BUILTIN_IDS.dateTime));
assert.ok(paletteActions.some(action => action.id === BUILTIN_IDS.calloutMenu));
assert.ok(paletteActions.some(action => action.id === BUILTIN_IDS.tableGrid));
assert.ok(paletteActions.some(action => action.id === BUILTIN_IDS.tableAlignDefault));
assert.ok(paletteActions.some(action => action.id === BUILTIN_IDS.tableSortAsc));
assert.ok(paletteActions.some(action => action.id === BUILTIN_IDS.tableTextToTable));
const dedupeLinesBuiltin = BUILTINS.find(action => action.id === BUILTIN_IDS.dedupeLines);
const dedupeTableBuiltin = BUILTINS.find(action => action.id === BUILTIN_IDS.tableRemoveDuplicates);
assert.equal(dedupeLinesBuiltin?.commandId, 'dedupe-lines');
assert.equal(dedupeTableBuiltin?.commandId, 'table-remove-duplicates');
assert.equal(dedupeTableBuiltin?.commandNameKey, 'command.removeDuplicateTableRows');
assert.notEqual(
  dedupeLinesBuiltin ? builtinCommandName(dedupeLinesBuiltin) : '',
  dedupeTableBuiltin ? builtinCommandName(dedupeTableBuiltin) : '',
);
assert.ok(paletteActions.some(action => action.id === BUILTIN_IDS.sortLines));
assert.ok(paletteActions.some(action => action.id === BUILTIN_IDS.renumberList));
assert.ok(paletteActions.some(action => action.id === BUILTIN_IDS.moveLineUp));
assert.ok(paletteActions.some(action => action.id === BUILTIN_IDS.moveLineDown));
assert.ok(paletteActions.some(action => action.id === BUILTIN_IDS.moveSectionDown));
assert.ok(paletteActions.some(action => action.id === BUILTIN_IDS.camelCase));
assert.ok(paletteActions.some(action => action.id === BUILTIN_IDS.pascalCase));
assert.ok(paletteActions.some(action => action.id === BUILTIN_IDS.snakeCase));
assert.ok(paletteActions.some(action => action.id === BUILTIN_IDS.kebabCase));
assert.ok(paletteActions.some(action => action.id === BUILTIN_IDS.markdownLinksToWiki));
assert.ok(paletteActions.some(action => action.id === BUILTIN_IDS.wikiLinksToMarkdown));

const clearFormattingAction = BUILTINS.find(action => action.id === BUILTIN_IDS.clearFormatting);
assert.equal(clearFormattingAction?.requiresSelection, true);
assert.equal(canRunBuiltin(clearFormattingAction!, null), false);
assert.equal(
  canRunBuiltin(clearFormattingAction!, { somethingSelected: () => false } as never),
  false,
);
assert.equal(
  canRunBuiltin(clearFormattingAction!, { somethingSelected: () => true } as never),
  true,
);

const linksDefaults = createDefaultConfig();
assert.deepEqual(linksDefaults.links, {
  useVault: true,
  markdownPathStyle: 'percent',
  headingText: 'path-and-heading',
});

const legacyLinks = createDefaultConfig() as unknown as Record<string, unknown>;
delete legacyLinks.links;
const legacyLinksResult = normalizeData(legacyLinks);
assert.equal(legacyLinksResult.repaired, false);
assert.equal(legacyLinksResult.changed, true);
assert.deepEqual(legacyLinksResult.data.links, linksDefaults.links);

const customLinks = createDefaultConfig();
customLinks.links = {
  useVault: false,
  markdownPathStyle: 'angle',
  headingText: 'heading',
};
assert.deepEqual(normalizeData(customLinks).data.links, customLinks.links);

const brokenLinks = createDefaultConfig() as unknown as Record<string, unknown>;
brokenLinks.links = {
  useVault: 'yes',
  markdownPathStyle: 'parens',
  headingText: 'nope',
};
const brokenLinksResult = normalizeData(brokenLinks);
assert.equal(brokenLinksResult.repaired, true);
assert.deepEqual(brokenLinksResult.data.links, linksDefaults.links);

const wrapHistoryData = createDefaultConfig();
wrapHistoryData.wrap.recent = [
  { prefix: '<div>', suffix: '</div>' },
  { prefix: '<div>', suffix: '</div>' },
  { prefix: '', suffix: '' },
  { prefix: 'a\nb', suffix: '' },
  { prefix: ' ', suffix: ' ' },
];
const normalizedWrap = normalizeData(wrapHistoryData);
assert.equal(normalizedWrap.repaired, true);
assert.deepEqual(normalizedWrap.data.wrap.recent, [
  { prefix: '<div>', suffix: '</div>' },
  { prefix: ' ', suffix: ' ' },
]);

const oldWrapData = createDefaultConfig() as unknown as Record<string, unknown>;
delete oldWrapData.wrap;
const normalizedOldWrap = normalizeData(oldWrapData);
assert.equal(normalizedOldWrap.repaired, false);
assert.deepEqual(normalizedOldWrap.data.wrap, { recent: [] });

const exportWrapData = createDefaultConfig();
exportWrapData.wrap.recent = [{ prefix: '<span>', suffix: '</span>' }];
const exportedWrap = parseSettingsFile(serializeSettings(exportWrapData, '0.9.0'));
assert.equal(exportedWrap.ok, true);
if (exportedWrap.ok) {
  assert.deepEqual(exportedWrap.data.wrap.recent, [{ prefix: '<span>', suffix: '</span>' }]);
}

const chainData = createDefaultConfig();
assert.deepEqual(chainData.chains, []);
chainData.chains = [{
  id: 'chain-1',
  name: 'Cleanup',
  scope: 'selection-or-block',
  preview: true,
  steps: [
    { id: 'step-1', builtinId: 'normalize-dates', params: { format: 'yyyy-MM-dd' } },
    { id: 'step-2', builtinId: 'unknown-step', params: { flag: true, count: 2 } },
  ],
}];
const normalizedChains = normalizeData(chainData);
assert.equal(normalizedChains.repaired, false);
assert.deepEqual(normalizedChains.data.chains, chainData.chains);

const oldChainsData = createDefaultConfig() as unknown as Record<string, unknown>;
delete oldChainsData.chains;
const normalizedOldChains = normalizeData(oldChainsData);
assert.equal(normalizedOldChains.repaired, false);
assert.equal(normalizedOldChains.changed, true);
assert.deepEqual(normalizedOldChains.data.chains, []);

const invalidChainsData = createDefaultConfig();
invalidChainsData.chains = [
  {
    id: 'same',
    name: '',
    scope: 'selection-or-block',
    steps: [
      { id: 'same-step', builtinId: 'normalize-dates', params: { bad: { nested: true }, long: 'x'.repeat(1025) } },
      { id: 'same-step', builtinId: '' },
    ],
  },
  {
    id: 'same',
    name: 'Second',
    scope: 'nope' as never,
    steps: [],
  },
];
const normalizedInvalidChains = normalizeData(invalidChainsData);
assert.equal(normalizedInvalidChains.repaired, true);
assert.equal(normalizedInvalidChains.data.chains.length, 2);
assert.notEqual(normalizedInvalidChains.data.chains[0].id, normalizedInvalidChains.data.chains[1].id);
assert.equal(normalizedInvalidChains.data.chains[0].name, 'Chain');
assert.equal(normalizedInvalidChains.data.chains[0].steps.length, 1);
assert.equal(normalizedInvalidChains.data.chains[0].steps[0].params.bad, undefined);
assert.equal(normalizedInvalidChains.data.chains[0].steps[0].params.long, undefined);
assert.equal(normalizedInvalidChains.data.chains[1].scope, 'selection-or-block');

const cappedChainsData = createDefaultConfig();
cappedChainsData.chains = Array.from({ length: 21 }, (_, index) => ({
  id: `chain-${index}`,
  name: `Chain ${index}`,
  scope: 'selection-or-block' as const,
  steps: Array.from({ length: 21 }, (_, stepIndex) => ({
    id: `step-${index}-${stepIndex}`,
    builtinId: 'normalize-dates',
    params: {},
  })),
}));
const cappedChains = normalizeData(cappedChainsData);
assert.equal(cappedChains.repaired, true);
assert.equal(cappedChains.data.chains.length, 20);
assert.equal(cappedChains.data.chains[0].steps.length, 20);

const exportChainData = createDefaultConfig();
exportChainData.chains = [{
  id: 'export-chain',
  name: 'Export chain',
  scope: 'selection-or-document-body',
  steps: [{ id: 'export-step', builtinId: 'transliterate', params: {} }],
}];
const exportedChainsJson = serializeSettings(exportChainData, '0.9.0');
const exportedChainsRaw = JSON.parse(exportedChainsJson);
assert.equal(exportedChainsRaw.data.chains, undefined);
const exportedChains = parseSettingsFile(exportedChainsJson);
assert.equal(exportedChains.ok, true);
if (exportedChains.ok) {
  assert.equal('chains' in exportedChains.data, false);
  const mergedChains = mergePanelData(exportedChains.data, exportChainData.chains);
  assert.deepEqual(mergedChains.chains, exportChainData.chains);
}

const ignoredChainsRaw = JSON.parse(exportedChainsJson);
ignoredChainsRaw.data.chains = [{
  id: 'ignored-chain',
  name: 'Ignored chain',
  scope: 'selection-or-block',
  steps: [{ id: 'ignored-step', builtinId: 'transliterate', params: {} }],
}];
const ignoredChainsImport = parseSettingsFile(JSON.stringify(ignoredChainsRaw));
assert.equal(ignoredChainsImport.ok, true);
if (ignoredChainsImport.ok) {
  assert.equal(ignoredChainsImport.repaired, false);
  assert.equal('chains' in ignoredChainsImport.data, false);
}

console.log('ALL CONFIG TESTS PASS');

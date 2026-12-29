import type { ButtonConfig, ReadingBarConfig, TabConfig } from '../types';
import { BUILTIN_IDS } from '../actions/builtin-ids';
import {
  createFontHighlightButton,
  createInsertLinkButton,
  createLinkCleanupButtons,
  createLineMoveMenuItems,
  createReadableLineLengthButton,
  createTableTab,
  createTypographyQuotesButton,
  createUtilitiesTab,
  READABLE_LINE_LENGTH_COMMAND_ID,
} from './defaults';

const CLEANUP_BUILTINS = new Set<string>([
  BUILTIN_IDS.cleanupTrailingSpaces,
  BUILTIN_IDS.cleanupBlankLines,
  BUILTIN_IDS.cleanupBareUrls,
  BUILTIN_IDS.cleanupEmphasis,
  BUILTIN_IDS.cleanupBullets,
  BUILTIN_IDS.cleanupInvisible,
]);

/** Old default icons replaced by newer defaults. */
const BUTTON_ICON_MIGRATIONS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'table.rows.before': { 'arrow-up': 'arrow-up-from-line' },
  'table.rows.after': { 'arrow-down': 'arrow-down-from-line' },
  'table.rows.up': { moveRowUp: 'arrow-up' },
  'table.rows.down': { moveRowDown: 'arrow-down' },
  'table.columns.before': { 'arrow-left': 'arrow-left-from-line' },
  'table.columns.after': { 'arrow-right': 'arrow-right-from-line' },
  'table.columns.left': { moveColumnLeft: 'arrow-left' },
  'table.columns.right': { moveColumnRight: 'arrow-right' },
  'table.data.sortAsc': { 'arrow-up-down': 'sort-asc', sortAsc: 'sort-asc' },
  'table.data.sortDesc': { 'arrow-up-down': 'sort-desc', sortDesc: 'sort-desc' },
  'table.data.transpose': { 'arrow-right-left': 'move-3d', transpose: 'move-3d' },
  'home.font.changeCase': { 'a-large-small': 'case-upper' },
};

type MakeId = (value: unknown, prefix: string, used: Set<string>) => string;

export function migrateInsertLinkLabels(buttons: ButtonConfig[], changed: { value: boolean }): void {
  for (const button of buttons) {
    for (const item of [button, ...(button.menuItems ?? [])]) {
      if (item.kind === 'builtin' && item.builtinId === BUILTIN_IDS.insertLink
        && (item.labelKey === 'insertLink.title' || item.labelKey === 'insertLink.button')) {
        delete item.labelKey;
        changed.value = true;
      }
    }
  }
}

export function migrateRibbonStructure(tabs: TabConfig[], changed: { value: boolean }): void {
  // The old Insert → Tables menu is replaced by the required Table tab.
  for (const tab of tabs) {
    const before = tab.groups.length;
    tab.groups = tab.groups.filter(group => group.id !== 'insert.tables');
    if (tab.groups.length !== before) changed.value = true;
  }

  let tableTab = tabs.find(tab => tab.id === 'table')
    ?? tabs.find(tab => tab.context === 'table');
  if (!tableTab) {
    tableTab = createTableTab();
    tabs.push(tableTab);
    changed.value = true;
  } else {
    if (tableTab.id !== 'table') {
      tableTab.id = 'table';
      changed.value = true;
    }
    if (tableTab.context !== 'table') {
      tableTab.context = 'table';
      changed.value = true;
    }
    for (const tab of tabs) {
      if (tab !== tableTab && tab.context === 'table') {
        delete tab.context;
        changed.value = true;
      }
    }
    const index = tabs.indexOf(tableTab);
    if (index !== tabs.length - 1) {
      tabs.splice(index, 1);
      tabs.push(tableTab);
      changed.value = true;
    }
  }

  // The text-to-table action moved from the Table tab to Insert → Objects.
  let convertButton: ButtonConfig | undefined;
  for (const tab of tabs) {
    for (const group of tab.groups) {
      const index = group.buttons.findIndex(button => button.id === 'table.convert.toTable');
      if (index >= 0) {
        convertButton = group.buttons.splice(index, 1)[0];
        changed.value = true;
      }
    }
  }
  if (convertButton) {
    const tableTools = tabs
      .find(tab => tab.id === 'insert')
      ?.groups.find(group => group.id === 'insert.objects' || group.id === 'insert.tableTools');
    if (tableTools && !tableTools.buttons.some(button => button.builtinId === BUILTIN_IDS.tableTextToTable)) {
      convertButton.id = 'insert.objects.convertTextToTable';
      convertButton.icon = 'combine';
      convertButton.labelKey = 'tableMenu.textToTable';
      const anchor = tableTools.buttons.findIndex(button => button.id === 'insert.objects.table');
      tableTools.buttons.splice(anchor >= 0 ? anchor + 1 : 0, 0, convertButton);
    }
  }

  // Refresh default icons that changed between builds.
  for (const tab of tabs) {
    for (const group of tab.groups) {
      for (const button of group.buttons) {
        const migration = Object.prototype.hasOwnProperty.call(BUTTON_ICON_MIGRATIONS, button.id)
          ? BUTTON_ICON_MIGRATIONS[button.id] : undefined;
        const nextIcon = migration && Object.prototype.hasOwnProperty.call(migration, button.icon)
          ? migration[button.icon] : undefined;
        if (nextIcon && nextIcon !== button.icon) {
          button.icon = nextIcon;
          changed.value = true;
        }
      }
    }
  }
}

function addLinkTools(tabs: TabConfig[], makeId: MakeId): void {
  const tools = tabs.find(tab => tab.id === 'utilities');
  if (!tools) return;
  const groups = tabs.flatMap(tab => tab.groups);
  const buttons = groups.flatMap(group => group.buttons);
  const used = new Set(buttons.map(button => button.id));
  const actions = buttons.flatMap(button => [button, ...(button.menuItems ?? [])]);
  const additions = createLinkCleanupButtons().filter(button => !actions.some(action =>
    action.builtinId === button.builtinId || action.commandId === `custom-ribbon-toolbar:${button.builtinId}`,
  ));
  for (const button of additions) button.id = makeId(button.id, 'button', used);

  // Move the actual menu (including customized items) only from its original group.
  const transform = tools.groups.find(group => group.id === 'utilities.transform');
  const index = transform?.buttons.findIndex(button =>
    button.kind === 'menu' && button.id === 'utilities.transform.linkConvert',
  ) ?? -1;
  const menu = transform && index >= 0 ? transform.buttons.splice(index, 1) : [];
  if (!menu.length && !additions.length) return;
  let links = tools.groups.find(group => group.id === 'utilities.links');
  if (!links) {
    const id = makeId('utilities.links', 'group', new Set(groups.map(group => group.id)));
    links = { id, hidden: false, buttons: [] };
    tools.groups.push(links);
  }
  links.buttons.unshift(...menu);
  links.buttons.push(...additions);
}

export function migrateInitialDefaults(
  tabs: TabConfig[],
  raw: Record<string, unknown>,
  changed: { value: boolean },
  makeId: MakeId,
): { lineMoveItemsAdded: boolean; utilitiesTabAdded: boolean; insertLinkButtonAdded: boolean; linkToolsAdded: boolean } {
  // Add the line move commands to existing "Lines" menus once, before "Move list item up".
  let lineMoveItemsAdded = raw.lineMoveItemsAdded === true;
  if (!lineMoveItemsAdded) {
    const additions = createLineMoveMenuItems();
    for (const tab of tabs) {
      for (const group of tab.groups) {
        for (const button of group.buttons) {
          const items = button.menuItems;
          if (button.kind !== 'menu' || !items) continue;
          // Only old line-utility menus receive these items. The new lists and
          // sections menu also contains moveListItemUp but has no line tools.
          const isLineUtilitiesMenu = items.some(item =>
            item.kind === 'builtin' && (
              item.builtinId === BUILTIN_IDS.sortLines
              || item.builtinId === BUILTIN_IDS.sortLinesDesc
              || item.builtinId === BUILTIN_IDS.mergeLines
              || item.builtinId === BUILTIN_IDS.splitLines
            ),
          );
          if (!isLineUtilitiesMenu) continue;
          const anchor = items.findIndex(item => item.builtinId === BUILTIN_IDS.moveListItemUp);
          if (anchor < 0) continue;
          const alreadyPresent = items.some(item =>
            item.builtinId === BUILTIN_IDS.moveLineUp
            || item.builtinId === BUILTIN_IDS.moveLineDown,
          );
          if (alreadyPresent) continue;
          const used = new Set(items.map(item => item.id));
          const inserted = additions.map(item => ({
            ...item,
            id: makeId(item.id, 'menu-item', used),
          }));
          items.splice(anchor, 0, ...inserted);
          changed.value = true;
        }
      }
    }
    lineMoveItemsAdded = true;
    changed.value = true;
  }

  // Add the Utilities tab once to layouts created before it existed.
  let utilitiesTabAdded = raw.utilitiesTabAdded === true;
  if (!utilitiesTabAdded) {
    const hasUtilitiesTab = tabs.some(tab => tab.id === 'utilities');
    const hasCleanupButton = tabs.some(tab =>
      tab.groups.some(group =>
        group.buttons.some(button =>
          button.builtinId !== undefined && CLEANUP_BUILTINS.has(button.builtinId),
        ),
      ),
    );
    if (!hasUtilitiesTab && !hasCleanupButton) {
      const tableIndex = tabs.findIndex(tab => tab.context === 'table');
      tabs.splice(tableIndex >= 0 ? tableIndex : tabs.length, 0, createUtilitiesTab());
    }
    utilitiesTabAdded = true;
    changed.value = true;
  }

  let insertLinkButtonAdded = raw.insertLinkButtonAdded === true;
  if (!insertLinkButtonAdded) {
    const group = tabs.flatMap(tab => tab.groups).find(group => group.id === 'insert.links');
    const exists = tabs.some(tab => tab.groups.some(group => group.buttons.some(button =>
      button.builtinId === BUILTIN_IDS.insertLink
      || button.commandId === 'custom-ribbon-toolbar:insert-link'
      || button.menuItems?.some(item => item.builtinId === BUILTIN_IDS.insertLink
        || item.commandId === 'custom-ribbon-toolbar:insert-link'),
    )));
    if (group && !exists) {
      const button = createInsertLinkButton();
      const used = new Set(tabs.flatMap(tab => tab.groups.flatMap(group => group.buttons.map(button => button.id))));
      button.id = makeId(button.id, 'button', used);
      group.buttons.unshift(button);
    }
    insertLinkButtonAdded = true;
    changed.value = true;
  }

  if (raw.linkToolsAdded !== true) {
    addLinkTools(tabs, makeId);
    changed.value = true;
  }
  return { lineMoveItemsAdded, utilitiesTabAdded, insertLinkButtonAdded, linkToolsAdded: true };
}

export function migrateReadingAndFontDefaults(
  tabs: TabConfig[],
  reading: ReadingBarConfig,
  raw: Record<string, unknown>,
  changed: { value: boolean },
  makeId: MakeId,
): {
  readableLineLengthAdded: boolean;
  highlightMenuAdded: boolean;
  typographyQuotesButtonAdded: boolean;
} {
  // Add the readable line length toggle once to existing View tabs and reading bars.
  let readableLineLengthAdded = raw.readableLineLengthAdded === true;
  if (!readableLineLengthAdded) {
    const display = tabs
      .find(tab => tab.id === 'view')
      ?.groups.find(group => group.id === 'view.display');
    if (
      display
      && !display.buttons.some(button => button.commandId === READABLE_LINE_LENGTH_COMMAND_ID)
    ) {
      const button = createReadableLineLengthButton('view.display.readableLineLength');
      button.id = makeId(button.id, 'button', new Set(display.buttons.map(item => item.id)));
      const anchor = display.buttons.findIndex(item => item.id === 'view.display.properties');
      display.buttons.splice(anchor >= 0 ? anchor + 1 : display.buttons.length, 0, button);
      changed.value = true;
    }
    if (!reading.buttons.some(button => button.commandId === READABLE_LINE_LENGTH_COMMAND_ID)) {
      const button = createReadableLineLengthButton('reading.readableLineLength');
      button.id = makeId(button.id, 'reading', new Set(reading.buttons.map(item => item.id)));
      const anchor = reading.buttons.findIndex(item => item.id === 'reading.settings');
      reading.buttons.splice(anchor >= 0 ? anchor : reading.buttons.length, 0, button);
      changed.value = true;
    }
    readableLineLengthAdded = true;
    changed.value = true;
  }

  // Move the old default Highlight item out of "More font formatting" into its own menu once.
  let highlightMenuAdded = raw.highlightMenuAdded === true;
  if (!highlightMenuAdded) {
    const fontGroup = tabs
      .find(tab => tab.id === 'home')
      ?.groups.find(group => group.id === 'home.font');
    if (fontGroup) {
      const more = fontGroup.buttons.find(button => button.id === 'home.font.more');
      if (more?.menuItems) {
        const before = more.menuItems.length;
        more.menuItems = more.menuItems.filter(item =>
          item.id !== 'home.font.more.highlight'
          && !(item.kind === 'builtin' && item.builtinId === BUILTIN_IDS.toggleHighlight),
        );
        if (more.menuItems.length !== before) changed.value = true;
      }
      if (!fontGroup.buttons.some(button => button.id === 'home.font.highlight')) {
        const button = createFontHighlightButton();
        button.id = makeId(button.id, 'button', new Set(fontGroup.buttons.map(item => item.id)));
        const anchor = fontGroup.buttons.findIndex(item => item.id === 'home.font.more');
        fontGroup.buttons.splice(anchor >= 0 ? anchor : fontGroup.buttons.length, 0, button);
        changed.value = true;
      }
    }
    highlightMenuAdded = true;
    changed.value = true;
  }

  // Add the typography quotes button to the Utilities transform group once.
  let typographyQuotesButtonAdded = raw.typographyQuotesButtonAdded === true;
  if (!typographyQuotesButtonAdded) {
    const transformGroup = tabs
      .find(tab => tab.id === 'utilities')
      ?.groups.find(group => group.id === 'utilities.transform');
    if (transformGroup) {
      const present = transformGroup.buttons.some(button =>
        button.id === 'utilities.transform.typographyQuotes'
        || button.builtinId === BUILTIN_IDS.typographyQuotes,
      );
      if (!present) {
        const button = createTypographyQuotesButton();
        button.id = makeId(button.id, 'button', new Set(transformGroup.buttons.map(item => item.id)));
        const anchor = transformGroup.buttons.findIndex(item => item.id === 'utilities.transform.replace');
        transformGroup.buttons.splice(
          anchor >= 0 ? anchor + 1 : transformGroup.buttons.length,
          0,
          button,
        );
        changed.value = true;
      }
    }
    typographyQuotesButtonAdded = true;
    changed.value = true;
  }

  return { readableLineLengthAdded, highlightMenuAdded, typographyQuotesButtonAdded };
}

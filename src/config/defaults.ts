import type {
  ButtonConfig,
  ColorSettings,
  FloatingBarConfig,
  FontSettings,
  GroupConfig,
  MenuItemConfig,
  PluginData,
  LinkSettings,
  ReadingBarConfig,
  TabConfig,
  WrapSettings,
} from '../types';
import type { ChainConfig } from '../chains/types';
import type { I18nKey } from '../i18n';
import { BUILTIN_IDS, type BuiltinId } from '../actions/builtin-ids';
import {
  NATIVE_TABLE_COMMANDS,
  TABLE_ACTIONS,
  type NativeTableCommandKey,
} from '../actions/table';

function command(
  id: string,
  commandId: string,
  icon: string,
  labelKey?: I18nKey,
  hintKey?: I18nKey,
): ButtonConfig {
  const result: ButtonConfig = {
    id,
    kind: 'command',
    commandId,
    icon,
    size: 'small',
    hidden: false,
  };
  if (labelKey) result.labelKey = labelKey;
  if (hintKey) result.hintKey = hintKey;
  return result;
}

export const READABLE_LINE_LENGTH_COMMAND_ID = 'editor:toggle-readable-line-length';

export function createInsertLinkButton(): ButtonConfig {
  return builtin('insert.links.dialog', BUILTIN_IDS.insertLink, 'link-2');
}

export function createReadableLineLengthButton(id: string): ButtonConfig {
  return command(
    id,
    READABLE_LINE_LENGTH_COMMAND_ID,
    'ruler',
    'button.readableLineLength',
    'hint.readableLineLength',
  );
}

function builtin(
  id: string,
  builtinId: string,
  icon: string,
  labelKey?: I18nKey,
): ButtonConfig {
  const result: ButtonConfig = {
    id,
    kind: 'builtin',
    builtinId,
    icon,
    size: 'small',
    hidden: false,
  };
  if (labelKey) result.labelKey = labelKey;
  return result;
}

function menuButton(
  id: string,
  icon: string,
  labelKey: I18nKey,
  items: MenuItemConfig[],
  hintKey?: I18nKey,
): ButtonConfig {
  const result: ButtonConfig = {
    id,
    kind: 'menu',
    menuItems: items,
    icon,
    labelKey,
    size: 'small',
    hidden: false,
  };
  if (hintKey) result.hintKey = hintKey;
  return result;
}

function withRowBreak(button: ButtonConfig): ButtonConfig {
  button.breakAfter = true;
  return button;
}

export function createHeadingMenuItems(): MenuItemConfig[] {
  return [
    { id: 'home.styles.heading.body', kind: 'builtin', builtinId: BUILTIN_IDS.headingBody, labelKey: 'common.body', icon: null },
    { id: 'home.styles.heading.separator', kind: 'separator' },
    { id: 'home.styles.heading.h1', kind: 'builtin', builtinId: BUILTIN_IDS.heading1, labelKey: 'heading.1', icon: 'heading-1' },
    { id: 'home.styles.heading.h2', kind: 'builtin', builtinId: BUILTIN_IDS.heading2, labelKey: 'heading.2', icon: 'heading-2' },
    { id: 'home.styles.heading.h3', kind: 'builtin', builtinId: BUILTIN_IDS.heading3, labelKey: 'heading.3', icon: 'heading-3' },
    { id: 'home.styles.heading.h4', kind: 'builtin', builtinId: BUILTIN_IDS.heading4, labelKey: 'heading.4', icon: 'heading-4' },
    { id: 'home.styles.heading.h5', kind: 'builtin', builtinId: BUILTIN_IDS.heading5, labelKey: 'heading.5', icon: 'heading-5' },
    { id: 'home.styles.heading.h6', kind: 'builtin', builtinId: BUILTIN_IDS.heading6, labelKey: 'heading.6', icon: 'heading-6' },
  ];
}

export function createFontMoreMenuItems(): MenuItemConfig[] {
  return [
    { id: 'home.font.more.sub', kind: 'builtin', builtinId: BUILTIN_IDS.toggleSub, labelKey: 'button.subscript', icon: 'subscript' },
    { id: 'home.font.more.sup', kind: 'builtin', builtinId: BUILTIN_IDS.toggleSup, labelKey: 'button.superscript', icon: 'superscript' },
    { id: 'home.font.more.separator', kind: 'separator' },
    { id: 'home.font.more.background', kind: 'builtin', builtinId: BUILTIN_IDS.backgroundColor, labelKey: 'button.customBackgroundColor', icon: 'paint-bucket' },
  ];
}

export const HIGHLIGHT_COMMANDS: ReadonlyArray<{ id: string; commandId: string; labelKey: I18nKey; icon: string }> = [
  { id: 'home.font.highlight.default', commandId: 'editor:toggle-highlight', labelKey: 'highlight.default', icon: 'highlighter' },
  { id: 'home.font.highlight.red', commandId: 'editor:toggle-highlight-red', labelKey: 'highlight.red', icon: 'highlight-red' },
  { id: 'home.font.highlight.orange', commandId: 'editor:toggle-highlight-orange', labelKey: 'highlight.orange', icon: 'highlight-orange' },
  { id: 'home.font.highlight.yellow', commandId: 'editor:toggle-highlight-yellow', labelKey: 'highlight.yellow', icon: 'highlight-yellow' },
  { id: 'home.font.highlight.green', commandId: 'editor:toggle-highlight-green', labelKey: 'highlight.green', icon: 'highlight-green' },
  { id: 'home.font.highlight.blue', commandId: 'editor:toggle-highlight-blue', labelKey: 'highlight.blue', icon: 'highlight-blue' },
  { id: 'home.font.highlight.purple', commandId: 'editor:toggle-highlight-purple', labelKey: 'highlight.purple', icon: 'highlight-purple' },
];

export function createHighlightMenuItems(): MenuItemConfig[] {
  return HIGHLIGHT_COMMANDS.map(item => ({
    id: item.id,
    kind: 'command' as const,
    commandId: item.commandId,
    labelKey: item.labelKey,
    icon: item.icon,
  }));
}

export function createFontHighlightButton(id = 'home.font.highlight'): ButtonConfig {
  return menuButton(
    id,
    'highlighter',
    'button.highlight',
    createHighlightMenuItems(),
    'hint.highlight',
  );
}

export function createAlignmentMenuItems(): MenuItemConfig[] {
  return [
    { id: 'home.paragraph.alignment.left', kind: 'builtin', builtinId: BUILTIN_IDS.alignLeft, labelKey: 'button.alignLeft', icon: 'align-left' },
    { id: 'home.paragraph.alignment.center', kind: 'builtin', builtinId: BUILTIN_IDS.alignCenter, labelKey: 'button.alignCenter', icon: 'align-center' },
    { id: 'home.paragraph.alignment.right', kind: 'builtin', builtinId: BUILTIN_IDS.alignRight, labelKey: 'button.alignRight', icon: 'align-right' },
    { id: 'home.paragraph.alignment.justify', kind: 'builtin', builtinId: BUILTIN_IDS.alignJustify, labelKey: 'button.alignJustify', icon: 'align-justify' },
  ];
}

/** Legacy line-move items kept for layouts saved before Lines was split. */
export function createLineMoveMenuItems(): MenuItemConfig[] {
  return [
    { id: 'home.paragraph.lines.moveLineUp', kind: 'builtin', builtinId: BUILTIN_IDS.moveLineUp, labelKey: 'button.moveLineUp', icon: 'arrow-up' },
    { id: 'home.paragraph.lines.moveLineDown', kind: 'builtin', builtinId: BUILTIN_IDS.moveLineDown, labelKey: 'button.moveLineDown', icon: 'arrow-down' },
  ];
}

export function createListsSectionsMenuItems(): MenuItemConfig[] {
  return [
    { id: 'home.paragraph.blocks.renumber', kind: 'builtin', builtinId: BUILTIN_IDS.renumberList, labelKey: 'button.renumberList', icon: 'list-ordered' },
    { id: 'home.paragraph.blocks.separator', kind: 'separator' },
    { id: 'home.paragraph.blocks.moveItemUp', kind: 'builtin', builtinId: BUILTIN_IDS.moveListItemUp, labelKey: 'button.moveListItemUp', icon: 'arrow-up' },
    { id: 'home.paragraph.blocks.moveItemDown', kind: 'builtin', builtinId: BUILTIN_IDS.moveListItemDown, labelKey: 'button.moveListItemDown', icon: 'arrow-down' },
    { id: 'home.paragraph.blocks.moveSectionUp', kind: 'builtin', builtinId: BUILTIN_IDS.moveSectionUp, labelKey: 'button.moveSectionUp', icon: 'arrow-up' },
    { id: 'home.paragraph.blocks.moveSectionDown', kind: 'builtin', builtinId: BUILTIN_IDS.moveSectionDown, labelKey: 'button.moveSectionDown', icon: 'arrow-down' },
  ];
}

export function createJoinSplitLinesMenuItems(): MenuItemConfig[] {
  return [
    { id: 'utilities.lines.merge', kind: 'builtin', builtinId: BUILTIN_IDS.mergeLines, labelKey: 'button.mergeLines', icon: 'chevrons-to-axis-dashed-vertical' },
    { id: 'utilities.lines.join', kind: 'builtin', builtinId: BUILTIN_IDS.joinLines, labelKey: 'button.joinLines', icon: 'combine' },
    { id: 'utilities.lines.joinSplit.separator', kind: 'separator' },
    { id: 'utilities.lines.splitLines', kind: 'builtin', builtinId: BUILTIN_IDS.splitLines, labelKey: 'button.splitLines', icon: 'chevrons-from-axis-dashed-vertical' },
    { id: 'utilities.lines.split', kind: 'builtin', builtinId: BUILTIN_IDS.splitLinesBySeparator, labelKey: 'button.splitBySeparator', icon: 'split' },
  ];
}

export function createOtherLinesMenuItems(): MenuItemConfig[] {
  return [
    { id: 'utilities.lines.duplicate', kind: 'builtin', builtinId: BUILTIN_IDS.duplicateLine, labelKey: 'button.duplicateLine', icon: 'copy' },
    { id: 'utilities.lines.moveLineUp', kind: 'builtin', builtinId: BUILTIN_IDS.moveLineUp, labelKey: 'button.moveLineUp', icon: 'arrow-up' },
    { id: 'utilities.lines.moveLineDown', kind: 'builtin', builtinId: BUILTIN_IDS.moveLineDown, labelKey: 'button.moveLineDown', icon: 'arrow-down' },
    { id: 'utilities.lines.other.separator1', kind: 'separator' },
    { id: 'utilities.lines.reverse', kind: 'builtin', builtinId: BUILTIN_IDS.reverseLines, labelKey: 'button.reverseLines', icon: 'arrow-right-left' },
    { id: 'utilities.lines.other.separator2', kind: 'separator' },
    { id: 'utilities.lines.wrap', kind: 'builtin', builtinId: BUILTIN_IDS.wrapLines, labelKey: 'button.wrapLines', icon: 'wrap-text' },
  ];
}

export function createCleanupMarkdownMenuItems(): MenuItemConfig[] {
  return [
    { id: 'utilities.cleanup.emphasis', kind: 'builtin', builtinId: BUILTIN_IDS.cleanupEmphasis, labelKey: 'button.cleanupEmphasis', icon: 'bold' },
    { id: 'utilities.cleanup.bullets', kind: 'builtin', builtinId: BUILTIN_IDS.cleanupBullets, labelKey: 'button.cleanupBullets', icon: 'list' },
  ];
}

export function createChangeCaseMenuItems(): MenuItemConfig[] {
  return [
    { id: 'home.font.changeCase.sentence', kind: 'builtin', builtinId: BUILTIN_IDS.sentenceCase, labelKey: 'button.sentenceCase', icon: 'case-sensitive' },
    { id: 'home.font.changeCase.lowercase', kind: 'builtin', builtinId: BUILTIN_IDS.lowercase, labelKey: 'button.lowercase', icon: 'case-lower' },
    { id: 'home.font.changeCase.uppercase', kind: 'builtin', builtinId: BUILTIN_IDS.uppercase, labelKey: 'button.uppercase', icon: 'case-upper' },
    { id: 'home.font.changeCase.capitalize', kind: 'builtin', builtinId: BUILTIN_IDS.capitalizeWords, labelKey: 'button.capitalizeWords', icon: 'case-sensitive' },
    { id: 'home.font.changeCase.toggle', kind: 'builtin', builtinId: BUILTIN_IDS.toggleCase, labelKey: 'button.toggleCase', icon: 'arrow-up-down' },
  ];
}

export function createCodeNamingMenuItems(): MenuItemConfig[] {
  return [
    { id: 'home.font.changeCase.camel', kind: 'builtin', builtinId: BUILTIN_IDS.camelCase, labelKey: 'button.camelCase', icon: 'case-sensitive' },
    { id: 'home.font.changeCase.pascal', kind: 'builtin', builtinId: BUILTIN_IDS.pascalCase, labelKey: 'button.pascalCase', icon: 'case-sensitive' },
    { id: 'home.font.changeCase.snake', kind: 'builtin', builtinId: BUILTIN_IDS.snakeCase, labelKey: 'button.snakeCase', icon: 'case-sensitive' },
    { id: 'home.font.changeCase.kebab', kind: 'builtin', builtinId: BUILTIN_IDS.kebabCase, labelKey: 'button.kebabCase', icon: 'case-sensitive' },
  ];
}

export function createLinkConversionMenuItems(): MenuItemConfig[] {
  return [
    { id: 'utilities.cleanup.bareUrls', kind: 'builtin', builtinId: BUILTIN_IDS.cleanupBareUrls, labelKey: 'button.cleanupBareUrls', icon: 'link' },
    { id: 'utilities.transform.linkConvert.separator', kind: 'separator' },
    { id: 'utilities.transform.markdownLinksToWiki', kind: 'builtin', builtinId: BUILTIN_IDS.markdownLinksToWiki, labelKey: 'button.markdownLinksToWiki', icon: 'file-symlink' },
    { id: 'utilities.transform.wikiLinksToMarkdown', kind: 'builtin', builtinId: BUILTIN_IDS.wikiLinksToMarkdown, labelKey: 'button.wikiLinksToMarkdown', icon: 'link-2' },
  ];
}

function nativeTableButton(id: string, key: NativeTableCommandKey): ButtonConfig {
  const descriptor = NATIVE_TABLE_COMMANDS[key];
  return command(
    id,
    descriptor.commandId,
    descriptor.icon,
    descriptor.labelKey,
    'hint.tableNative',
  );
}

export function createTableTab(): TabConfig {
  const actionButton = (id: string, builtinId: BuiltinId): ButtonConfig => {
    const action = TABLE_ACTIONS.find(item => item.id === builtinId);
    if (!action) throw new Error(`Unknown table action: ${builtinId}`);
    return builtin(id, builtinId, action.icon, action.labelKey);
  };
  const actionMenuItem = (id: string, builtinId: BuiltinId): MenuItemConfig => {
    const action = TABLE_ACTIONS.find(item => item.id === builtinId);
    if (!action) throw new Error(`Unknown table action: ${builtinId}`);
    return { id, kind: 'builtin', builtinId, labelKey: action.labelKey, icon: action.icon };
  };

  const rowButtons = [
    nativeTableButton('table.rows.before', 'rowBefore'),
    nativeTableButton('table.rows.after', 'rowAfter'),
    withRowBreak(nativeTableButton('table.rows.copy', 'rowCopy')),
    nativeTableButton('table.rows.up', 'rowUp'),
    nativeTableButton('table.rows.down', 'rowDown'),
    nativeTableButton('table.rows.delete', 'rowDelete'),
  ];
  const columnButtons = [
    nativeTableButton('table.columns.before', 'colBefore'),
    nativeTableButton('table.columns.after', 'colAfter'),
    withRowBreak(nativeTableButton('table.columns.copy', 'colCopy')),
    nativeTableButton('table.columns.left', 'colLeft'),
    nativeTableButton('table.columns.right', 'colRight'),
    nativeTableButton('table.columns.delete', 'colDelete'),
  ];

  return {
    id: 'table',
    hidden: false,
    context: 'table',
    groups: [
      {
        id: 'table.rows',
        hidden: false,
        buttons: rowButtons,
      },
      {
        id: 'table.columns',
        hidden: false,
        buttons: columnButtons,
      },
      {
        id: 'table.alignment',
        hidden: false,
        buttons: [
          nativeTableButton('table.alignment.left', 'alignLeft'),
          nativeTableButton('table.alignment.center', 'alignCenter'),
          nativeTableButton('table.alignment.right', 'alignRight'),
          actionButton('table.alignment.default', BUILTIN_IDS.tableAlignDefault),
        ],
      },
      {
        id: 'table.processing',
        hidden: false,
        buttons: [
          actionButton('table.data.sortAsc', BUILTIN_IDS.tableSortAsc),
          actionButton('table.data.sortDesc', BUILTIN_IDS.tableSortDesc),
          actionButton('table.data.format', BUILTIN_IDS.tableFormat),
          menuButton(
            'table.data.more',
            'ellipsis',
            'button.moreTable',
            [
              actionMenuItem('table.data.removeDuplicates', BUILTIN_IDS.tableRemoveDuplicates),
              actionMenuItem('table.data.transpose', BUILTIN_IDS.tableTranspose),
              { id: 'table.data.more.separator', kind: 'separator' },
              actionMenuItem('table.convert.toText', BUILTIN_IDS.tableTableToText),
            ],
            'hint.moreTable',
          ),
        ],
      },
    ],
  };
}

function group(id: string, buttons: ButtonConfig[], pinned = false): GroupConfig {
  const result: GroupConfig = { id, hidden: false, buttons };
  if (pinned) result.pinned = true;
  return result;
}

function tab(id: string, groups: GroupConfig[]): TabConfig {
  return { id, hidden: false, groups };
}

/**
 * Default tooltip hints for the standard buttons.
 */
export const DEFAULT_HINT_KEYS: Record<string, I18nKey> = {
  'home.paragraph.blocks': 'hint.listsAndSections',
  'home.paragraph.bullet': 'hint.bulletedList',
  'home.paragraph.numbered': 'hint.numberedList',
  'home.paragraph.task': 'hint.taskList',
  'home.paragraph.outdent': 'hint.outdent',
  'home.paragraph.indent': 'hint.indent',
  'home.paragraph.quote': 'hint.quote',
  'home.font.size': 'hint.fontSize',
  'home.font.family': 'hint.fontFamily',
  'home.font.color': 'hint.fontColor',
  'home.font.background': 'hint.backgroundColor',
  'home.font.highlight': 'hint.highlight',
  'home.font.more': 'hint.fontOptions',
  'home.font.changeCase': 'hint.changeCase',
  'home.paragraph.alignment': 'hint.alignment',
  'home.paragraph.lines': 'hint.lines',
  'insert.objects.table': 'hint.table',
  'insert.links.link': 'hint.link',
  'insert.links.note': 'hint.internalLink',
  'insert.text.toc': 'hint.tableOfContents',
  'insert.text.date': 'hint.dateTime',
  'insert.text.callout': 'hint.callout',
  'insert.text.comment': 'hint.comment',
  'insert.text.hr': 'hint.horizontalRule',
  'review.proofing.find': 'hint.find',
  'review.proofing.replace': 'hint.replace',
  'utilities.cleanup.markdown': 'hint.markdownMarkup',
  'utilities.lines.joinSplit': 'hint.joinSplitLines',
  'utilities.lines.other': 'hint.otherLineOperations',
  'utilities.transform.codeNames': 'hint.codeNaming',
  'utilities.transform.linkConvert': 'hint.linkConversion',
  'view.views.reading': 'hint.readingView',
  'view.views.source': 'hint.sourceMode',
  'view.display.outline': 'hint.outline',
  'view.display.readableLineLength': 'hint.readableLineLength',
  'view.display.collapse': 'hint.collapse',
  'view.display.expand': 'hint.expand',
  'home.styles.heading': 'hint.paragraphStyle',
  'table.data.more': 'hint.moreTable',
  'reading.find': 'hint.find',
  'reading.hideProperties': 'hint.hideProperties',
  'reading.readableLineLength': 'hint.readableLineLength',
  'floating.font.size': 'hint.fontSize',
  'floating.font.family': 'hint.fontFamily',
  'floating.font.color': 'hint.fontColor',
  'floating.font.background': 'hint.backgroundColor',
  'floating.styles.heading': 'hint.paragraphStyle',
  'floating.paragraph.alignment': 'hint.alignment',
  'floating.paragraph.bullet': 'hint.bulletedList',
  'floating.paragraph.numbered': 'hint.numberedList',
  'floating.paragraph.quote': 'hint.quote',
  'floating.insert.link': 'hint.link',
};

/**
 * Text keys retained for ribbons saved before the default menu labels changed.
 * Historical button IDs and their stored keys stay valid when those layouts load.
 */
export const LEGACY_DEFAULT_TEXT_KEYS = {
  moreFont: 'button.moreFont',
  moreFontHint: 'hint.moreFont',
  lines: 'button.lines',
  linesHint: 'hint.lines',
} as const satisfies Record<string, I18nKey>;

export function createDefaultColors(): ColorSettings {
  return {
    font: null,
    background: null,
    recentFont: [],
    recentBackground: [],
  };
}

export function createDefaultFonts(): FontSettings {
  return { recent: [], onlyInstalled: true };
}

export function createDefaultWrap(): WrapSettings {
  return { recent: [] };
}

export function createDefaultLinks(): LinkSettings {
  return {
    useVault: true,
    markdownPathStyle: 'percent',
    headingText: 'path-and-heading',
  };
}

export function createDefaultChains(): ChainConfig[] {
  return [];
}

export function createDefaultReading(): ReadingBarConfig {
  const buttons = [
    command('reading.find', 'editor:open-search', 'search', 'button.find'),
    builtin('reading.edit', BUILTIN_IDS.setEditMode, 'pencil', 'button.editMode'),
    builtin('reading.properties', BUILTIN_IDS.propertiesPopover, 'clipboard-list', 'button.properties'),
    builtin('reading.hideProperties', BUILTIN_IDS.hideReadingProperties, 'eye-off', 'button.hideProperties'),
    createReadableLineLengthButton('reading.readableLineLength'),
    builtin('reading.settings', BUILTIN_IDS.openSettings, 'settings', 'button.settings'),
  ];
  for (const button of buttons) {
    button.size = 'small';
    const hintKey = DEFAULT_HINT_KEYS[button.id];
    if (hintKey) button.hintKey = hintKey;
  }
  return {
    mode: 'compact',
    align: 'left',
    hideProperties: false,
    tableSort: true,
    excludedFolders: [],
    buttons,
  };
}

export function createDefaultFloating(): FloatingBarConfig {
  const buttons = [
    builtin('floating.font.bold', BUILTIN_IDS.toggleBold, 'bold'),
    builtin('floating.font.italic', BUILTIN_IDS.toggleItalic, 'italic'),
    builtin('floating.font.underline', BUILTIN_IDS.toggleUnderline, 'underline'),
    builtin('floating.font.strike', BUILTIN_IDS.toggleStrike, 'strikethrough'),
    builtin('floating.font.highlight', BUILTIN_IDS.toggleHighlight, 'highlighter'),
    builtin('floating.font.color', BUILTIN_IDS.fontColor, 'baseline', 'button.fontColor'),
    builtin('floating.font.background', BUILTIN_IDS.backgroundColor, 'paint-bucket', 'button.backgroundColor'),
    builtin('floating.font.size', BUILTIN_IDS.fontSize, 'a-large-small', 'button.fontSize'),
    builtin('floating.font.family', BUILTIN_IDS.fontFamily, 'type', 'button.fontFamily'),
    builtin('floating.font.clear', BUILTIN_IDS.clearFormatting, 'eraser'),
    menuButton('floating.styles.heading', 'heading', 'button.paragraphStyle', createHeadingMenuItems(), 'hint.paragraphStyle'),
    menuButton('floating.paragraph.alignment', 'align-justify', 'button.alignment', createAlignmentMenuItems(), 'hint.alignment'),
    command('floating.paragraph.bullet', 'editor:toggle-bullet-list', 'list', 'button.bulletedList'),
    command('floating.paragraph.numbered', 'editor:toggle-numbered-list', 'list-ordered', 'button.numberedList'),
    command('floating.paragraph.quote', 'editor:toggle-blockquote', 'quote', 'button.quote'),
    command('floating.insert.link', 'editor:insert-link', 'link', 'button.link'),
    builtin('floating.insert.inlineCode', BUILTIN_IDS.toggleInlineCode, 'code'),
  ];
  for (const button of buttons) {
    const hintKey = DEFAULT_HINT_KEYS[button.id];
    if (hintKey) button.hintKey = hintKey;
  }
  return {
    enabled: false,
    placement: 'auto',
    buttons,
  };
}

export function createTypographyQuotesButton(
  id = 'utilities.transform.typographyQuotes',
): ButtonConfig {
  return builtin(
    id,
    BUILTIN_IDS.typographyQuotes,
    'quote',
    'button.typographyQuotes',
  );
}

export function createLinkCleanupButtons(): ButtonConfig[] {
  return [
    builtin('utilities.links.unlink', BUILTIN_IDS.unlink, 'unlink'),
    builtin('utilities.links.delete', BUILTIN_IDS.deleteLinks, 'link-2-off'),
  ];
}

export function createUtilitiesTab(): TabConfig {
  return tab('utilities', [
    group('utilities.processing', [
      builtin(
        'utilities.transform.replace',
        BUILTIN_IDS.replaceText,
        'replace-all',
        'button.advancedReplace',
      ),
      builtin(
        'utilities.transform.extractMatches',
        BUILTIN_IDS.extractMatches,
        'pickaxe',
      ),
      builtin(
        'utilities.chains.run',
        BUILTIN_IDS.runChain,
        'workflow',
        'button.runChain',
      ),
    ]),
    group('utilities.cleanup', [
      builtin(
        'utilities.cleanup.trailingSpaces',
        BUILTIN_IDS.cleanupTrailingSpaces,
        'eraser',
        'button.cleanupTrailingSpaces',
      ),
      builtin(
        'utilities.cleanup.blankLines',
        BUILTIN_IDS.cleanupBlankLines,
        'fold-vertical',
        'button.cleanupBlankLines',
      ),
      builtin(
        'utilities.cleanup.invisible',
        BUILTIN_IDS.cleanupInvisible,
        'eye-off',
        'button.cleanupInvisible',
      ),
      menuButton(
        'utilities.cleanup.markdown',
        'file-code',
        'button.markdownMarkup',
        createCleanupMarkdownMenuItems(),
        'hint.markdownMarkup',
      ),
    ]),
    group('utilities.lines', [
      builtin(
        'utilities.lines.sortAsc',
        BUILTIN_IDS.sortLines,
        'arrow-up-down',
        'button.sortLines',
      ),
      builtin(
        'utilities.lines.sortDesc',
        BUILTIN_IDS.sortLinesDesc,
        'arrow-down-up',
        'button.sortLinesDesc',
      ),
      builtin(
        'utilities.lines.dedupe',
        BUILTIN_IDS.dedupeLines,
        'copy-x',
        'button.dedupeLines',
      ),
      menuButton(
        'utilities.lines.joinSplit',
        'combine',
        'button.joinSplitLines',
        createJoinSplitLinesMenuItems(),
        'hint.joinSplitLines',
      ),
      menuButton(
        'utilities.lines.other',
        'ellipsis',
        'button.otherLineOperations',
        createOtherLinesMenuItems(),
        'hint.otherLineOperations',
      ),
    ]),
    group('utilities.transform', [
      createTypographyQuotesButton(),
      builtin(
        'utilities.transform.normalizeDates',
        BUILTIN_IDS.normalizeDates,
        'calendar-clock',
        'button.normalizeDates',
      ),
      builtin(
        'utilities.transform.transliterate',
        BUILTIN_IDS.transliterate,
        'languages',
        'button.transliterate',
      ),
      menuButton(
        'utilities.transform.codeNames',
        'case-sensitive',
        'button.codeNaming',
        createCodeNamingMenuItems(),
        'hint.codeNaming',
      ),
    ]),
    group('utilities.links', [
      // Keep the original menu ID for saved layouts and custom hints.
      menuButton(
        'utilities.transform.linkConvert',
        'link-2',
        'button.linkConversion',
        createLinkConversionMenuItems(),
        'hint.linkConversion',
      ),
      ...createLinkCleanupButtons(),
    ]),
  ]);
}

export function createDefaultConfig(): PluginData {
  const config: PluginData = {
    version: 2,
    language: 'auto',
    showGroupLabels: true,
    showHotkeys: true,
    showLinkContextMenu: true,
    wrapToolbar: false,
    expandGroupLabels: true,
    lastTabId: 'home',
    utilitiesTabAdded: true,
    insertLinkButtonAdded: true,
    linkToolsAdded: true,
    lineMoveItemsAdded: true,
    readableLineLengthAdded: true,
    highlightMenuAdded: true,
    typographyQuotesButtonAdded: true,
    tabs: [
      tab('home', [
        group('home.history', [
          builtin('home.history.undo', BUILTIN_IDS.undo, 'undo-2'),
          builtin('home.history.redo', BUILTIN_IDS.redo, 'redo-2'),
        ]),
        group('home.clipboard', [
          builtin('home.clipboard.paste', BUILTIN_IDS.clipboardPaste, 'clipboard-paste'),
          builtin('home.clipboard.cut', BUILTIN_IDS.clipboardCut, 'scissors'),
          builtin('home.clipboard.copy', BUILTIN_IDS.clipboardCopy, 'copy'),
        ]),
        group('home.font', [
          builtin('home.font.family', BUILTIN_IDS.fontFamily, 'type', 'button.fontFamily'),
          builtin('home.font.size', BUILTIN_IDS.fontSize, 'a-large-small', 'button.fontSize'),
          builtin('home.font.bold', BUILTIN_IDS.toggleBold, 'bold'),
          builtin('home.font.italic', BUILTIN_IDS.toggleItalic, 'italic'),
          builtin('home.font.underline', BUILTIN_IDS.toggleUnderline, 'underline'),
          builtin('home.font.strike', BUILTIN_IDS.toggleStrike, 'strikethrough'),
          createFontHighlightButton(),
          builtin('home.font.color', BUILTIN_IDS.fontColor, 'baseline', 'button.fontColor'),
          menuButton(
            'home.font.changeCase',
            'case-upper',
            'button.changeCase',
            createChangeCaseMenuItems(),
            'hint.changeCase',
          ),
          builtin('home.font.clear', BUILTIN_IDS.clearFormatting, 'eraser'),
          menuButton(
            'home.font.more',
            'ellipsis',
            'button.fontOptions',
            createFontMoreMenuItems(),
            'hint.fontOptions',
          ),
        ]),
        group('home.paragraph', [
          menuButton(
            'home.styles.heading',
            'heading',
            'button.headings',
            createHeadingMenuItems(),
            'hint.paragraphStyle',
          ),
          command('home.paragraph.bullet', 'editor:toggle-bullet-list', 'list', 'button.bulletedList'),
          command('home.paragraph.numbered', 'editor:toggle-numbered-list', 'list-ordered', 'button.numberedList'),
          command('home.paragraph.task', 'editor:toggle-checklist-status', 'list-checks', 'button.taskList'),
          command('home.paragraph.outdent', 'editor:unindent-list', 'indent-decrease', 'button.outdent'),
          command('home.paragraph.indent', 'editor:indent-list', 'indent-increase', 'button.indent'),
          menuButton(
            'home.paragraph.alignment',
            'align-justify',
            'button.alignment',
            createAlignmentMenuItems(),
            'hint.alignment',
          ),
          command('home.paragraph.quote', 'editor:toggle-blockquote', 'quote', 'button.quote'),
          menuButton(
            'home.paragraph.blocks',
            'list-ordered',
            'button.listsAndSections',
            createListsSectionsMenuItems(),
            'hint.listsAndSections',
          ),
        ]),
        group('home.search', [
          command('review.proofing.find', 'editor:open-search', 'search', 'button.find'),
          command('review.proofing.replace', 'editor:open-search-replace', 'replace', 'button.replace'),
        ]),
        group('home.service', [
          builtin('home.service.settings', BUILTIN_IDS.openSettings, 'settings', 'button.settings'),
        ], true),
      ]),
      tab('insert', [
        group('insert.links', [
          createInsertLinkButton(),
          command('insert.links.link', 'editor:insert-link', 'link', 'button.link'),
          command('insert.links.note', 'editor:insert-wikilink', 'file-symlink', 'button.noteLink'),
        ]),
        group('insert.tableTools', [
          builtin('insert.objects.table', BUILTIN_IDS.tableGrid, 'grid-2x2-plus', 'button.table'),
          builtin('insert.objects.convertTextToTable', BUILTIN_IDS.tableTextToTable, 'combine', 'tableMenu.textToTable'),
        ]),
        group('insert.codeEquations', [
          builtin('insert.objects.inline', BUILTIN_IDS.toggleInlineCode, 'code'),
          builtin('insert.objects.block', BUILTIN_IDS.insertCodeBlock, 'square-code'),
          builtin('insert.objects.equation', BUILTIN_IDS.insertEquation, 'sigma'),
        ]),
        group('insert.noteElements', [
          builtin('insert.text.callout', BUILTIN_IDS.calloutMenu, 'message-circle-warning', 'button.callout'),
          command('insert.text.comment', 'editor:toggle-comments', 'message-square', 'button.comment'),
          command('insert.text.hr', 'editor:insert-horizontal-rule', 'minus', 'button.horizontalRule'),
          builtin('insert.text.toc', BUILTIN_IDS.tableOfContents, 'table-of-contents', 'button.tableOfContents'),
          builtin('insert.text.date', BUILTIN_IDS.dateTime, 'calendar', 'button.dateTime'),
        ]),
      ]),
      createUtilitiesTab(),
      tab('view', [
        group('view.views', [
          builtin('view.views.edit', BUILTIN_IDS.setEditMode, 'pencil', 'button.editMode'),
          command('view.views.source', 'editor:toggle-source', 'code-2', 'button.sourceMode'),
          command('view.views.reading', 'markdown:toggle-preview', 'book-open', 'button.readingView'),
        ]),
        group('view.display', [
          builtin('view.display.outline', BUILTIN_IDS.toggleOutline, 'list-tree', 'button.outline'),
          command('view.display.collapse', 'editor:fold-all', 'chevrons-down-up', 'button.collapseAll'),
          command('view.display.expand', 'editor:unfold-all', 'chevrons-up-down', 'button.expandAll'),
          builtin('view.display.properties', BUILTIN_IDS.propertiesPopover, 'clipboard-list', 'button.properties'),
          createReadableLineLengthButton('view.display.readableLineLength'),
        ]),
      ]),
      createTableTab(),
    ],
    reading: createDefaultReading(),
    floating: createDefaultFloating(),
    colors: createDefaultColors(),
    fonts: createDefaultFonts(),
    wrap: createDefaultWrap(),
    links: createDefaultLinks(),
    chains: createDefaultChains(),
  };

  // The default toolbar and the compact bars are intentionally icon-only.
  for (const tab of config.tabs) {
    for (const group of tab.groups) {
      for (const button of group.buttons) {
        button.size = 'small';
        const hintKey = DEFAULT_HINT_KEYS[button.id];
        if (hintKey) button.hintKey = hintKey;
      }
    }
  }
  for (const button of config.reading.buttons) {
    button.size = 'small';
    const hintKey = DEFAULT_HINT_KEYS[button.id];
    if (hintKey) button.hintKey = hintKey;
  }
  for (const button of config.floating.buttons) {
    button.size = 'small';
    const hintKey = DEFAULT_HINT_KEYS[button.id];
    if (hintKey) button.hintKey = hintKey;
  }

  return config;
}

export function cloneData<T>(value: T): T {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value)) as T;
}

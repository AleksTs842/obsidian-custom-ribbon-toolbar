import { Notice } from 'obsidian';
import type { App, Editor, MarkdownView } from 'obsidian';
import type { PluginHost } from '../types';
import { t, type I18nKey } from '../i18n';
import { BUILTIN_IDS, type BuiltinId } from './builtin-ids';
import { TYPOGRAPHY_ACTIONS } from './typography';
import {
  clearInlineFormatting,
  findAlignmentWrapper,
  hasTextTarget,
  inlineCodeSpec,
  toggleInlineMark,
  type InlineMarkSpec,
} from './format';
import { copySelection, cutSelection, pastePlainText } from './clipboard';
import {
  applyHeading,
  insertDateTime,
  insertEquation,
  insertTableOfContents,
  showCalloutMenu,
  showCodeBlockMenu,
  showHeadingMenu,
} from './insert';
import { applyAlignment } from './alignment';
import { removeCodeBlockFormatting } from './unformat';
import { openColorPicker } from './color-picker';
import { openFontFamilyPicker } from './font-picker';
import { showFontSizeMenu } from './span';
import {
  duplicateLineOrSelection,
  mergeSelectedLines,
  moveListItem,
  moveSelectedLines,
  moveSection,
  renumberLists,
  reverseSelectedLines,
  sortSelectedLines,
  sortSelectedLinesDesc,
  splitSelectedLines,
} from './lines';
import { TABLE_ACTIONS, insertTable, isEditorInTable } from './table';
import { CLEANUP_ACTIONS } from './cleanup';
import { sortLinesChainable, sortLinesDescChainable } from './sort';
import { reverseLinesChainable } from './reverse';
import { bulletedListAction, numberedListAction } from './list';
import { openTableGridPicker } from './table-grid';
import { applyCase } from './case';
import { runTransform, type TransformActionDefinition } from './run-transform';
import { normalizeDatesAction } from './dates';
import { extractMatchesAction } from './extract';
import { replaceTextAction } from './replace';
import { runWrap, wrapChainable } from './wrap';
import { dedupeLinesAction } from './dedupe';
import { joinLinesAction, splitLinesAction } from './join-split';
import { transliterateAction } from './transliterate';
import { markdownLinksToWikiAction, wikiLinksToMarkdownAction } from './link-convert';
import { applyReadingPropertiesVisibility, openPluginSettings, setEditMode } from './view';
import { openPropertiesPopover } from './properties';
import { toggleSidebarView } from '../utils/view-state';
import type { ChainableCapability } from '../chains/types';
import { registerChainable } from '../chains/registry';
import { runChainPicker } from '../chains/run';
import { openInsertLink } from './insert-link';
import { cleanEditorLinks } from './link-cleanup';

export interface BuiltinContext {
  app: App;
  plugin: PluginHost;
  view: MarkdownView;
  editor: Editor | null;
  button: HTMLElement;
}

export interface BuiltinAction {
  id: BuiltinId;
  labelKey: I18nKey;
  descKey: I18nKey;
  /** Whether the action opens a menu anchored to its button. */
  opensMenu?: boolean;
  icon: string;
  /** Command ID suffix registered by the plugin for this action. */
  commandId?: string;
  /** Whether the action is registered as an Obsidian command. */
  commandPalette?: boolean;
  /** Localized command name; defaults to labelKey. */
  commandNameKey?: I18nKey;
  /** Optional shorter caption for toolbar buttons; labelKey remains the full action name. */
  buttonLabelKey?: I18nKey;
  /** Command does work only when text is selected. */
  requiresSelection?: boolean;
  /** Command does work only on selected text or the word under the cursor. */
  requiresTextTarget?: boolean;
  /** Reserved for table actions: command is available only inside a Markdown table. */
  requiresTable?: boolean;
  /** Reserved for image actions: command is available only on an image. */
  requiresImage?: boolean;
  /** Command whose assigned hotkey should be shown for this built-in action. */
  hotkeyCommandId?: string;
  needsEditor?: boolean;
  /** Optional pure transform that makes this action available to chain constructor. */
  chainable?: ChainableCapability;
  run(ctx: BuiltinContext): void | Promise<void>;
}

const boldSpec: InlineMarkSpec = {
  id: 'bold',
  candidates: [
    { open: '***', close: '***', removeOpen: 2, removeClose: 2 },
    { open: '___', close: '___', removeOpen: 2, removeClose: 2, requireWordBoundary: true, forbidAdjacent: '_' },
    { open: '**', close: '**', removeOpen: 2, removeClose: 2, forbidAdjacent: '*' },
    { open: '__', close: '__', removeOpen: 2, removeClose: 2, requireWordBoundary: true, forbidAdjacent: '_' },
  ],
  insertOpen: '**',
  insertClose: '**',
};

const italicSpec: InlineMarkSpec = {
  id: 'italic',
  candidates: [
    { open: '***', close: '***', removeOpen: 1, removeClose: 1 },
    { open: '___', close: '___', removeOpen: 1, removeClose: 1, requireWordBoundary: true, forbidAdjacent: '_' },
    { open: '*', close: '*', removeOpen: 1, removeClose: 1, forbidAdjacent: '*' },
    { open: '_', close: '_', removeOpen: 1, removeClose: 1, requireWordBoundary: true, forbidAdjacent: '_' },
  ],
  insertOpen: '*',
  insertClose: '*',
};

const underlineSpec: InlineMarkSpec = {
  id: 'underline',
  candidates: [
    { open: '<u>', close: '</u>', removeOpen: 3, removeClose: 4 },
  ],
  insertOpen: '<u>',
  insertClose: '</u>',
};

const strikeSpec: InlineMarkSpec = {
  id: 'strike',
  candidates: [
    { open: '~~', close: '~~', removeOpen: 2, removeClose: 2 },
  ],
  insertOpen: '~~',
  insertClose: '~~',
};

const highlightSpec: InlineMarkSpec = {
  id: 'highlight',
  candidates: [
    { open: '==', close: '==', removeOpen: 2, removeClose: 2 },
  ],
  insertOpen: '==',
  insertClose: '==',
};

const supSpec: InlineMarkSpec = {
  id: 'sup',
  candidates: [
    { open: '<sup>', close: '</sup>', removeOpen: 5, removeClose: 6 },
  ],
  insertOpen: '<sup>',
  insertClose: '</sup>',
};

const subSpec: InlineMarkSpec = {
  id: 'sub',
  candidates: [
    { open: '<sub>', close: '</sub>', removeOpen: 5, removeClose: 6 },
  ],
  insertOpen: '<sub>',
  insertClose: '</sub>',
};

function runToggle(spec: InlineMarkSpec): (ctx: BuiltinContext) => void {
  return ctx => {
    if (!ctx.editor) return;
    toggleInlineMark(ctx.editor, spec);
  };
}

export function clearFormattingInEditor(editor: Editor): void {
  const selected = editor.getSelection();
  if (!selected) return;
  const from = editor.getCursor('from');
  const to = editor.getCursor('to');
  const fromOffset = editor.posToOffset(from);
  const toOffset = editor.posToOffset(to);
  const full = editor.getValue();
  const wrapper = findAlignmentWrapper(full, fromOffset, toOffset);
  const source = wrapper ? full.slice(wrapper.from, wrapper.to) : selected;
  const cleaned = clearInlineFormatting(source);
  if (cleaned === source) {
    editor.focus();
    return;
  }

  const replaceFrom = wrapper ? editor.offsetToPos(wrapper.from) : from;
  const replaceTo = wrapper ? editor.offsetToPos(wrapper.to) : to;
  const selectionStart = wrapper ? wrapper.from : fromOffset;
  editor.replaceRange(cleaned, replaceFrom, replaceTo);
  editor.setSelection(
    editor.offsetToPos(selectionStart),
    editor.offsetToPos(selectionStart + cleaned.length),
  );
  editor.focus();
}

function runClearFormatting(ctx: BuiltinContext): void {
  if (!ctx.editor) return;
  clearFormattingInEditor(ctx.editor);
}

function paletteCommand(id: string): Pick<BuiltinAction, 'commandId' | 'commandPalette'> {
  return { commandId: id, commandPalette: true };
}

function chainableFromAction(action: TransformActionDefinition): ChainableCapability {
  return {
    titleKey: action.titleKey,
    params: action.params,
    defaults: action.defaults,
    transform: action.transform,
    ...(action.validate ? { validate: action.validate } : {}),
  };
}

const TEXT_TRANSFORM_BUILTINS: BuiltinAction[] = [
  {
    id: BUILTIN_IDS.normalizeDates,
    ...paletteCommand('normalize-dates'),
    labelKey: 'button.normalizeDates',
    descKey: 'desc.normalizeDates',
    icon: 'calendar-clock',
    chainable: chainableFromAction(normalizeDatesAction),
    run: ctx => runTransform(ctx, normalizeDatesAction),
  },
  {
    id: BUILTIN_IDS.extractMatches,
    ...paletteCommand('extract-matches'),
    labelKey: 'button.extractMatches',
    descKey: 'desc.extractMatches',
    icon: 'pickaxe',
    run: ctx => runTransform(ctx, extractMatchesAction),
  },
  {
    id: BUILTIN_IDS.replaceText,
    ...paletteCommand(BUILTIN_IDS.replaceText),
    labelKey: 'button.replaceText',
    descKey: 'desc.replaceText',
    icon: 'replace-all',
    chainable: chainableFromAction(replaceTextAction),
    run: ctx => runTransform(ctx, replaceTextAction),
  },
  {
    id: BUILTIN_IDS.wrapLines,
    ...paletteCommand('wrap-lines'),
    labelKey: 'button.wrapLines',
    descKey: 'desc.wrapLines',
    icon: 'wrap-text',
    chainable: wrapChainable,
    run: ctx => runWrap(ctx),
  },
  {
    id: BUILTIN_IDS.dedupeLines,
    ...paletteCommand('dedupe-lines'),
    labelKey: 'button.dedupeLines',
    descKey: 'desc.dedupeLines',
    icon: 'copy-x',
    chainable: chainableFromAction(dedupeLinesAction),
    run: ctx => runTransform(ctx, dedupeLinesAction),
  },
  {
    id: BUILTIN_IDS.joinLines,
    ...paletteCommand('join-lines'),
    labelKey: 'button.joinLines',
    descKey: 'desc.joinLines',
    icon: 'combine',
    chainable: chainableFromAction(joinLinesAction),
    run: ctx => runTransform(ctx, joinLinesAction),
  },
  {
    id: BUILTIN_IDS.splitLinesBySeparator,
    ...paletteCommand('split-lines-by-separator'),
    labelKey: 'button.splitBySeparator',
    descKey: 'desc.splitBySeparator',
    icon: 'split',
    chainable: chainableFromAction(splitLinesAction),
    run: ctx => runTransform(ctx, splitLinesAction),
  },
  {
    id: BUILTIN_IDS.transliterate,
    ...paletteCommand('transliterate'),
    labelKey: 'button.transliterate',
    descKey: 'desc.transliterate',
    icon: 'languages',
    requiresSelection: true,
    chainable: chainableFromAction(transliterateAction),
    run: ctx => runTransform(ctx, transliterateAction),
  },
  {
    id: BUILTIN_IDS.markdownLinksToWiki,
    ...paletteCommand(markdownLinksToWikiAction.commandId),
    labelKey: 'button.markdownLinksToWiki',
    descKey: 'desc.markdownLinksToWiki',
    icon: 'file-symlink',
    chainable: chainableFromAction(markdownLinksToWikiAction),
    run: ctx => runTransform(ctx, markdownLinksToWikiAction),
  },
  {
    id: BUILTIN_IDS.wikiLinksToMarkdown,
    ...paletteCommand(wikiLinksToMarkdownAction.commandId),
    labelKey: 'button.wikiLinksToMarkdown',
    descKey: 'desc.wikiLinksToMarkdown',
    icon: 'link-2',
    chainable: chainableFromAction(wikiLinksToMarkdownAction),
    run: ctx => runTransform(ctx, wikiLinksToMarkdownAction),
  },
];

/** Full Obsidian command ID for a built-in action registered by this plugin. */
export function builtinCommandFullId(
  plugin: Pick<PluginHost, 'manifest'>,
  action: BuiltinAction | undefined,
): string | undefined {
  if (!action?.commandId) return undefined;
  return `${plugin.manifest.id}:${action.commandId}`;
}

export function builtinCommandName(action: BuiltinAction): string {
  return t(action.commandNameKey ?? action.labelKey);
}

/** Resolve only this plugin's registered commands to their localized action metadata. */
export function getBuiltinForCommand(
  plugin: Pick<PluginHost, 'manifest'>,
  commandId: string | undefined,
): BuiltinAction | undefined {
  if (!commandId || !plugin.manifest?.id) return undefined;
  return BUILTINS.find(action => action.commandPalette && builtinCommandFullId(plugin, action) === commandId);
}

/** Precomputed editor state shared by all buttons in one toolbar update. */
export interface BuiltinAvailabilityState {
  hasText: boolean;
  hasSelection: boolean;
  inTable: boolean;
}

/** Whether the editor context satisfies the action's required document state. */
export function isBuiltinContextAvailable(
  action: BuiltinAction,
  editor: Editor | null,
  inTable?: boolean,
): boolean {
  if (action.needsEditor !== false && !editor) return false;
  if (action.requiresTable) {
    const table = inTable ?? (!!editor && isEditorInTable(editor));
    if (!table) return false;
  }
  return true;
}

/** Whether a built-in action can run in the current editor context. */
export function canRunBuiltin(
  action: BuiltinAction,
  editor: Editor | null,
  state?: Partial<BuiltinAvailabilityState>,
): boolean {
  if (!isBuiltinContextAvailable(action, editor, state?.inTable)) return false;
  if (action.requiresSelection) {
    const selected = state?.hasSelection ?? (!!editor && editor.somethingSelected());
    if (!selected) return false;
  }
  if (action.requiresTextTarget && !(state?.hasText ?? hasTextTarget(editor))) return false;
  return true;
}

const TABLE_BUILTINS: BuiltinAction[] = TABLE_ACTIONS.map(action => ({
  id: action.id,
  ...paletteCommand(action.id),
  labelKey: action.labelKey,
  descKey: action.descKey,
  commandNameKey: action.commandNameKey,
  icon: action.icon,
  requiresTable: action.requiresTable !== false,
  requiresSelection: action.requiresSelection,
  run: ctx => {
    if (ctx.editor) action.run(ctx.editor);
  },
}));

const CLEANUP_BUILTINS: BuiltinAction[] = CLEANUP_ACTIONS.map(action => ({
  id: action.id,
  ...paletteCommand(action.id),
  labelKey: action.labelKey,
  descKey: action.descKey,
  icon: action.icon,
  chainable: action.chainable,
  run: ctx => {
    if (ctx.editor) action.run(ctx.editor);
  },
}));

// Typography operations are regular commands and chain steps, but are not part
// of the default toolbar layout.
const TYPOGRAPHY_BUILTINS: BuiltinAction[] = TYPOGRAPHY_ACTIONS.map(action => ({
  id: action.builtinId as BuiltinId,
  ...paletteCommand(action.commandId),
  labelKey: action.labelKey,
  descKey: action.descriptionKey,
  icon: action.icon,
  chainable: chainableFromAction(action),
  run: ctx => runTransform(ctx, action),
}));

export const BUILTINS: BuiltinAction[] = [
  {
    id: BUILTIN_IDS.insertLink,
    ...paletteCommand('insert-link'),
    labelKey: 'insertLink.command',
    buttonLabelKey: 'insertLink.button',
    descKey: 'insertLink.description',
    icon: 'link-2',
    run: openInsertLink,
  },
  {
    id: BUILTIN_IDS.unlink,
    ...paletteCommand(BUILTIN_IDS.unlink),
    labelKey: 'button.unlink',
    descKey: 'desc.unlink',
    icon: 'unlink',
    run: ({ editor }) => { if (editor) cleanEditorLinks(editor, 'unlink'); },
  },
  {
    id: BUILTIN_IDS.deleteLinks,
    ...paletteCommand(BUILTIN_IDS.deleteLinks),
    labelKey: 'button.deleteLinks',
    descKey: 'desc.deleteLinks',
    icon: 'link-2-off',
    run: ({ editor }) => { if (editor) cleanEditorLinks(editor, 'delete'); },
  },
  {
    id: BUILTIN_IDS.undo,
    labelKey: 'button.undo',
    descKey: 'desc.undo',
    icon: 'undo-2',
    hotkeyCommandId: 'editor:undo',
    run: ctx => {
      ctx.editor?.undo();
    },
  },
  {
    id: BUILTIN_IDS.redo,
    labelKey: 'button.redo',
    descKey: 'desc.redo',
    icon: 'redo-2',
    hotkeyCommandId: 'editor:redo',
    run: ctx => {
      ctx.editor?.redo();
    },
  },
  {
    id: BUILTIN_IDS.toggleBold,
    ...paletteCommand(BUILTIN_IDS.toggleBold),
    labelKey: 'button.bold',
    descKey: 'desc.bold',
    icon: 'bold',
    requiresTextTarget: true,
    hotkeyCommandId: 'editor:toggle-bold',
    run: runToggle(boldSpec),
  },
  {
    id: BUILTIN_IDS.toggleItalic,
    ...paletteCommand(BUILTIN_IDS.toggleItalic),
    labelKey: 'button.italic',
    descKey: 'desc.italic',
    icon: 'italic',
    requiresTextTarget: true,
    hotkeyCommandId: 'editor:toggle-italics',
    run: runToggle(italicSpec),
  },
  {
    id: BUILTIN_IDS.toggleUnderline,
    ...paletteCommand(BUILTIN_IDS.toggleUnderline),
    labelKey: 'button.underline',
    descKey: 'desc.underline',
    icon: 'underline',
    requiresTextTarget: true,
    run: runToggle(underlineSpec),
  },
  {
    id: BUILTIN_IDS.toggleStrike,
    ...paletteCommand(BUILTIN_IDS.toggleStrike),
    labelKey: 'button.strikethrough',
    descKey: 'desc.strikethrough',
    icon: 'strikethrough',
    requiresTextTarget: true,
    hotkeyCommandId: 'editor:toggle-strikethrough',
    run: runToggle(strikeSpec),
  },
  {
    id: BUILTIN_IDS.toggleHighlight,
    ...paletteCommand(BUILTIN_IDS.toggleHighlight),
    labelKey: 'button.highlight',
    descKey: 'desc.highlight',
    icon: 'highlighter',
    requiresTextTarget: true,
    hotkeyCommandId: 'editor:toggle-highlight',
    run: runToggle(highlightSpec),
  },
  {
    id: BUILTIN_IDS.toggleSup,
    ...paletteCommand(BUILTIN_IDS.toggleSup),
    labelKey: 'button.superscript',
    descKey: 'desc.superscript',
    icon: 'superscript',
    requiresTextTarget: true,
    run: runToggle(supSpec),
  },
  {
    id: BUILTIN_IDS.toggleSub,
    ...paletteCommand(BUILTIN_IDS.toggleSub),
    labelKey: 'button.subscript',
    descKey: 'desc.subscript',
    icon: 'subscript',
    requiresTextTarget: true,
    run: runToggle(subSpec),
  },
  {
    id: BUILTIN_IDS.toggleInlineCode,
    ...paletteCommand(BUILTIN_IDS.toggleInlineCode),
    labelKey: 'button.inlineCode',
    descKey: 'desc.inlineCode',
    icon: 'code',
    requiresTextTarget: true,
    hotkeyCommandId: 'editor:toggle-code',
    run: ctx => {
      if (!ctx.editor) return;
      const target = ctx.editor.getSelection();
      toggleInlineMark(ctx.editor, inlineCodeSpec(target));
    },
  },
  {
    id: BUILTIN_IDS.uppercase,
    ...paletteCommand(BUILTIN_IDS.uppercase),
    labelKey: 'button.uppercase',
    commandNameKey: 'command.uppercase',
    descKey: 'desc.uppercase',
    icon: 'case-upper',
    requiresTextTarget: true,
    run: ctx => {
      if (ctx.editor) applyCase(ctx.editor, 'uppercase');
    },
  },
  {
    id: BUILTIN_IDS.lowercase,
    ...paletteCommand(BUILTIN_IDS.lowercase),
    labelKey: 'button.lowercase',
    commandNameKey: 'command.lowercase',
    descKey: 'desc.lowercase',
    icon: 'case-lower',
    requiresTextTarget: true,
    run: ctx => {
      if (ctx.editor) applyCase(ctx.editor, 'lowercase');
    },
  },
  {
    id: BUILTIN_IDS.sentenceCase,
    ...paletteCommand(BUILTIN_IDS.sentenceCase),
    labelKey: 'button.sentenceCase',
    commandNameKey: 'command.sentenceCase',
    descKey: 'desc.sentenceCase',
    icon: 'case-sensitive',
    requiresTextTarget: true,
    run: ctx => {
      if (ctx.editor) applyCase(ctx.editor, 'sentence');
    },
  },
  {
    id: BUILTIN_IDS.capitalizeWords,
    ...paletteCommand(BUILTIN_IDS.capitalizeWords),
    labelKey: 'button.capitalizeWords',
    commandNameKey: 'command.capitalizeWords',
    descKey: 'desc.capitalizeWords',
    icon: 'case-sensitive',
    requiresTextTarget: true,
    run: ctx => {
      if (ctx.editor) applyCase(ctx.editor, 'capitalize');
    },
  },
  {
    id: BUILTIN_IDS.toggleCase,
    ...paletteCommand(BUILTIN_IDS.toggleCase),
    labelKey: 'button.toggleCase',
    commandNameKey: 'command.toggleCase',
    descKey: 'desc.toggleCase',
    icon: 'arrow-up-down',
    requiresTextTarget: true,
    run: ctx => {
      if (ctx.editor) applyCase(ctx.editor, 'toggle');
    },
  },
  {
    id: BUILTIN_IDS.camelCase,
    ...paletteCommand(BUILTIN_IDS.camelCase),
    labelKey: 'button.camelCase',
    descKey: 'desc.camelCase',
    icon: 'case-sensitive',
    requiresTextTarget: true,
    run: ctx => {
      if (ctx.editor) applyCase(ctx.editor, 'camel');
    },
  },
  {
    id: BUILTIN_IDS.pascalCase,
    ...paletteCommand(BUILTIN_IDS.pascalCase),
    labelKey: 'button.pascalCase',
    descKey: 'desc.pascalCase',
    icon: 'case-sensitive',
    requiresTextTarget: true,
    run: ctx => {
      if (ctx.editor) applyCase(ctx.editor, 'pascal');
    },
  },
  {
    id: BUILTIN_IDS.snakeCase,
    ...paletteCommand(BUILTIN_IDS.snakeCase),
    labelKey: 'button.snakeCase',
    descKey: 'desc.snakeCase',
    icon: 'case-sensitive',
    requiresTextTarget: true,
    run: ctx => {
      if (ctx.editor) applyCase(ctx.editor, 'snake');
    },
  },
  {
    id: BUILTIN_IDS.kebabCase,
    ...paletteCommand(BUILTIN_IDS.kebabCase),
    labelKey: 'button.kebabCase',
    descKey: 'desc.kebabCase',
    icon: 'case-sensitive',
    requiresTextTarget: true,
    run: ctx => {
      if (ctx.editor) applyCase(ctx.editor, 'kebab');
    },
  },
  {
    id: BUILTIN_IDS.fontColor,
    labelKey: 'button.fontColor',
    descKey: 'desc.fontColor',
    icon: 'baseline',
    requiresTextTarget: true,
    run: ctx => {
      if (!ctx.editor) return;
      openColorPicker({
        plugin: ctx.plugin,
        editor: ctx.editor,
        anchor: ctx.button,
        kind: 'font',
      });
    },
  },
  {
    id: BUILTIN_IDS.backgroundColor,
    labelKey: 'button.backgroundColor',
    descKey: 'desc.backgroundColor',
    icon: 'paint-bucket',
    requiresTextTarget: true,
    run: ctx => {
      if (!ctx.editor) return;
      openColorPicker({
        plugin: ctx.plugin,
        editor: ctx.editor,
        anchor: ctx.button,
        kind: 'background',
      });
    },
  },
  {
    id: BUILTIN_IDS.fontSize,
    ...paletteCommand(BUILTIN_IDS.fontSize),
    labelKey: 'button.fontSize',
    descKey: 'desc.fontSize',
    opensMenu: true,
    icon: 'a-large-small',
    requiresTextTarget: true,
    run: ctx => {
      if (ctx.editor) showFontSizeMenu(ctx.editor, ctx.button);
    },
  },
  {
    id: BUILTIN_IDS.fontFamily,
    ...paletteCommand(BUILTIN_IDS.fontFamily),
    labelKey: 'button.fontFamily',
    descKey: 'desc.fontFamily',
    icon: 'type',
    requiresTextTarget: true,
    run: ctx => {
      if (ctx.editor) openFontFamilyPicker({
        plugin: ctx.plugin,
        view: ctx.view,
        editor: ctx.editor,
        anchor: ctx.button,
      });
    },
  },
  {
    id: BUILTIN_IDS.headingMenu,
    labelKey: 'button.paragraphStyle',
    descKey: 'desc.paragraphStyle',
    opensMenu: true,
    icon: 'heading',
    run: ctx => {
      if (ctx.editor) showHeadingMenu(ctx.editor, ctx.button);
    },
  },
  {
    id: BUILTIN_IDS.headingBody,
    ...paletteCommand(BUILTIN_IDS.headingBody),
    labelKey: 'common.body',
    descKey: 'desc.heading',
    icon: 'heading',
    hotkeyCommandId: 'editor:set-heading-0',
    run: ctx => {
      if (ctx.editor) applyHeading(ctx.editor, 0);
    },
  },
  {
    id: BUILTIN_IDS.heading1,
    ...paletteCommand(BUILTIN_IDS.heading1),
    labelKey: 'heading.1',
    descKey: 'desc.heading',
    icon: 'heading-1',
    hotkeyCommandId: 'editor:set-heading-1',
    run: ctx => {
      if (ctx.editor) applyHeading(ctx.editor, 1);
    },
  },
  {
    id: BUILTIN_IDS.heading2,
    ...paletteCommand(BUILTIN_IDS.heading2),
    labelKey: 'heading.2',
    descKey: 'desc.heading',
    icon: 'heading-2',
    hotkeyCommandId: 'editor:set-heading-2',
    run: ctx => {
      if (ctx.editor) applyHeading(ctx.editor, 2);
    },
  },
  {
    id: BUILTIN_IDS.heading3,
    ...paletteCommand(BUILTIN_IDS.heading3),
    labelKey: 'heading.3',
    descKey: 'desc.heading',
    icon: 'heading-3',
    hotkeyCommandId: 'editor:set-heading-3',
    run: ctx => {
      if (ctx.editor) applyHeading(ctx.editor, 3);
    },
  },
  {
    id: BUILTIN_IDS.heading4,
    ...paletteCommand(BUILTIN_IDS.heading4),
    labelKey: 'heading.4',
    descKey: 'desc.heading',
    icon: 'heading-4',
    hotkeyCommandId: 'editor:set-heading-4',
    run: ctx => {
      if (ctx.editor) applyHeading(ctx.editor, 4);
    },
  },
  {
    id: BUILTIN_IDS.heading5,
    ...paletteCommand(BUILTIN_IDS.heading5),
    labelKey: 'heading.5',
    descKey: 'desc.heading',
    icon: 'heading-5',
    hotkeyCommandId: 'editor:set-heading-5',
    run: ctx => {
      if (ctx.editor) applyHeading(ctx.editor, 5);
    },
  },
  {
    id: BUILTIN_IDS.heading6,
    ...paletteCommand(BUILTIN_IDS.heading6),
    labelKey: 'heading.6',
    descKey: 'desc.heading',
    icon: 'heading-6',
    hotkeyCommandId: 'editor:set-heading-6',
    run: ctx => {
      if (ctx.editor) applyHeading(ctx.editor, 6);
    },
  },
  {
    id: BUILTIN_IDS.alignLeft,
    ...paletteCommand(BUILTIN_IDS.alignLeft),
    labelKey: 'button.alignLeft',
    commandNameKey: 'command.alignLeft',
    descKey: 'desc.alignLeft',
    icon: 'align-left',
    run: ctx => {
      if (ctx.editor) applyAlignment(ctx.editor, 'left');
    },
  },
  {
    id: BUILTIN_IDS.alignCenter,
    ...paletteCommand(BUILTIN_IDS.alignCenter),
    labelKey: 'button.alignCenter',
    commandNameKey: 'command.alignCenter',
    descKey: 'desc.alignCenter',
    icon: 'align-center',
    run: ctx => {
      if (ctx.editor) applyAlignment(ctx.editor, 'center');
    },
  },
  {
    id: BUILTIN_IDS.alignRight,
    ...paletteCommand(BUILTIN_IDS.alignRight),
    labelKey: 'button.alignRight',
    commandNameKey: 'command.alignRight',
    descKey: 'desc.alignRight',
    icon: 'align-right',
    run: ctx => {
      if (ctx.editor) applyAlignment(ctx.editor, 'right');
    },
  },
  {
    id: BUILTIN_IDS.alignJustify,
    ...paletteCommand(BUILTIN_IDS.alignJustify),
    labelKey: 'button.alignJustify',
    commandNameKey: 'command.alignJustify',
    descKey: 'desc.alignJustify',
    icon: 'align-justify',
    run: ctx => {
      if (ctx.editor) applyAlignment(ctx.editor, 'justify');
    },
  },
  {
    id: BUILTIN_IDS.insertEquation,
    ...paletteCommand(BUILTIN_IDS.insertEquation),
    labelKey: 'button.equation',
    commandNameKey: 'command.insertEquation',
    descKey: 'desc.equation',
    icon: 'sigma',
    run: ctx => {
      if (ctx.editor) insertEquation(ctx.editor);
    },
  },
  {
    id: BUILTIN_IDS.tableGrid,
    ...paletteCommand(BUILTIN_IDS.tableGrid),
    labelKey: 'button.table',
    descKey: 'desc.table',
    icon: 'grid-2x2-plus',
    run: ctx => {
      const editor = ctx.editor;
      if (!editor) return;
      openTableGridPicker(ctx.button, (columns, rows) => {
        insertTable(editor, columns, rows);
      });
    },
  },
  {
    id: BUILTIN_IDS.tableOfContents,
    ...paletteCommand(BUILTIN_IDS.tableOfContents),
    labelKey: 'button.tableOfContents',
    descKey: 'desc.tableOfContents',
    icon: 'table-of-contents',
    run: ctx => {
      if (!ctx.editor) return;
      if (!insertTableOfContents(ctx.editor)) new Notice(t('notice.noHeadings'));
    },
  },
  {
    id: BUILTIN_IDS.dateTime,
    ...paletteCommand(BUILTIN_IDS.dateTime),
    labelKey: 'button.dateTime',
    descKey: 'desc.dateTime',
    icon: 'calendar',
    run: ctx => {
      if (ctx.editor) insertDateTime(ctx.editor);
    },
  },
  {
    id: BUILTIN_IDS.calloutMenu,
    ...paletteCommand(BUILTIN_IDS.calloutMenu),
    labelKey: 'button.callout',
    descKey: 'desc.callout',
    opensMenu: true,
    icon: 'message-circle-warning',
    run: ctx => {
      if (ctx.editor) showCalloutMenu(ctx.app, ctx.editor, ctx.button);
    },
  },
  {
    id: BUILTIN_IDS.sortLines,
    ...paletteCommand(BUILTIN_IDS.sortLines),
    labelKey: 'button.sortLines',
    descKey: 'desc.sortLines',
    icon: 'arrow-up-down',
    chainable: sortLinesChainable,
    run: ctx => {
      if (ctx.editor) sortSelectedLines(ctx.editor);
    },
  },
  {
    id: BUILTIN_IDS.sortLinesDesc,
    ...paletteCommand(BUILTIN_IDS.sortLinesDesc),
    labelKey: 'button.sortLinesDesc',
    descKey: 'desc.sortLinesDesc',
    icon: 'arrow-down-up',
    chainable: sortLinesDescChainable,
    run: ctx => {
      if (ctx.editor) sortSelectedLinesDesc(ctx.editor);
    },
  },
  {
    id: BUILTIN_IDS.bulletedList,
    ...paletteCommand(BUILTIN_IDS.bulletedList),
    labelKey: 'button.bulletedList',
    descKey: 'desc.bulletedList',
    icon: 'list',
    chainable: chainableFromAction(bulletedListAction),
    run: ctx => runTransform(ctx, bulletedListAction),
  },
  {
    id: BUILTIN_IDS.numberedList,
    ...paletteCommand(BUILTIN_IDS.numberedList),
    labelKey: 'button.numberedList',
    descKey: 'desc.numberedList',
    icon: 'list-ordered',
    chainable: chainableFromAction(numberedListAction),
    run: ctx => runTransform(ctx, numberedListAction),
  },
  {
    id: BUILTIN_IDS.reverseLines,
    ...paletteCommand(BUILTIN_IDS.reverseLines),
    labelKey: 'button.reverseLines',
    descKey: 'desc.reverseLines',
    icon: 'arrow-right-left',
    chainable: reverseLinesChainable,
    run: ctx => {
      if (ctx.editor) reverseSelectedLines(ctx.editor);
    },
  },
  {
    id: BUILTIN_IDS.mergeLines,
    ...paletteCommand(BUILTIN_IDS.mergeLines),
    labelKey: 'button.mergeLines',
    descKey: 'desc.mergeLines',
    icon: 'chevrons-to-axis-dashed-vertical',
    run: ctx => {
      if (ctx.editor) mergeSelectedLines(ctx.editor);
    },
  },
  {
    id: BUILTIN_IDS.splitLines,
    ...paletteCommand(BUILTIN_IDS.splitLines),
    labelKey: 'button.splitLines',
    descKey: 'desc.splitLines',
    icon: 'chevrons-from-axis-dashed-vertical',
    run: ctx => {
      if (ctx.editor) splitSelectedLines(ctx.editor);
    },
  },
  {
    id: BUILTIN_IDS.duplicateLine,
    ...paletteCommand(BUILTIN_IDS.duplicateLine),
    labelKey: 'button.duplicateLine',
    descKey: 'desc.duplicateLine',
    icon: 'copy',
    run: ctx => {
      if (ctx.editor) duplicateLineOrSelection(ctx.editor);
    },
  },
  {
    id: BUILTIN_IDS.renumberList,
    ...paletteCommand(BUILTIN_IDS.renumberList),
    labelKey: 'button.renumberList',
    descKey: 'desc.renumberList',
    icon: 'list-ordered',
    run: ctx => {
      if (ctx.editor) renumberLists(ctx.editor);
    },
  },
  {
    id: BUILTIN_IDS.moveLineUp,
    ...paletteCommand(BUILTIN_IDS.moveLineUp),
    labelKey: 'button.moveLineUp',
    descKey: 'desc.moveLineUp',
    icon: 'arrow-up',
    run: ctx => {
      if (ctx.editor) moveSelectedLines(ctx.editor, 'up');
    },
  },
  {
    id: BUILTIN_IDS.moveLineDown,
    ...paletteCommand(BUILTIN_IDS.moveLineDown),
    labelKey: 'button.moveLineDown',
    descKey: 'desc.moveLineDown',
    icon: 'arrow-down',
    run: ctx => {
      if (ctx.editor) moveSelectedLines(ctx.editor, 'down');
    },
  },
  {
    id: BUILTIN_IDS.moveListItemUp,
    ...paletteCommand(BUILTIN_IDS.moveListItemUp),
    labelKey: 'button.moveListItemUp',
    descKey: 'desc.moveListItemUp',
    icon: 'arrow-up',
    run: ctx => {
      if (ctx.editor) moveListItem(ctx.editor, 'up');
    },
  },
  {
    id: BUILTIN_IDS.moveListItemDown,
    ...paletteCommand(BUILTIN_IDS.moveListItemDown),
    labelKey: 'button.moveListItemDown',
    descKey: 'desc.moveListItemDown',
    icon: 'arrow-down',
    run: ctx => {
      if (ctx.editor) moveListItem(ctx.editor, 'down');
    },
  },
  {
    id: BUILTIN_IDS.moveSectionUp,
    ...paletteCommand(BUILTIN_IDS.moveSectionUp),
    labelKey: 'button.moveSectionUp',
    descKey: 'desc.moveSectionUp',
    icon: 'arrow-up',
    run: ctx => {
      if (ctx.editor) moveSection(ctx.editor, 'up');
    },
  },
  {
    id: BUILTIN_IDS.moveSectionDown,
    ...paletteCommand(BUILTIN_IDS.moveSectionDown),
    labelKey: 'button.moveSectionDown',
    descKey: 'desc.moveSectionDown',
    icon: 'arrow-down',
    run: ctx => {
      if (ctx.editor) moveSection(ctx.editor, 'down');
    },
  },
  {
    id: BUILTIN_IDS.insertCodeBlock,
    labelKey: 'button.codeBlock',
    descKey: 'desc.codeBlock',
    opensMenu: true,
    icon: 'square-code',
    run: ctx => {
      if (ctx.editor) showCodeBlockMenu(ctx.editor, ctx.button);
    },
  },
  {
    id: BUILTIN_IDS.removeCodeBlock,
    ...paletteCommand(BUILTIN_IDS.removeCodeBlock),
    labelKey: 'button.removeCodeBlock',
    commandNameKey: 'command.removeCodeBlock',
    descKey: 'desc.removeCodeBlock',
    icon: 'remove-formatting',
    run: ctx => {
      if (!ctx.editor) return;
      if (!removeCodeBlockFormatting(ctx.editor)) {
        new Notice(t('notice.codeBlockRequired'));
      }
    },
  },
  {
    id: BUILTIN_IDS.clearFormatting,
    ...paletteCommand(BUILTIN_IDS.clearFormatting),
    requiresSelection: true,
    labelKey: 'button.clearFormatting',
    descKey: 'desc.clearFormatting',
    icon: 'eraser',
    hotkeyCommandId: 'custom-ribbon-toolbar:clear-formatting',
    run: runClearFormatting,
  },
  {
    id: BUILTIN_IDS.clipboardCut,
    labelKey: 'button.cut',
    descKey: 'desc.cut',
    icon: 'scissors',
    requiresSelection: true,
    run: cutSelection,
  },
  {
    id: BUILTIN_IDS.clipboardCopy,
    labelKey: 'button.copy',
    descKey: 'desc.copy',
    icon: 'copy',
    requiresSelection: true,
    run: copySelection,
  },
  {
    id: BUILTIN_IDS.clipboardPaste,
    labelKey: 'button.paste',
    descKey: 'desc.paste',
    icon: 'clipboard-paste',
    run: pastePlainText,
  },
  {
    id: BUILTIN_IDS.propertiesPopover,
    labelKey: 'button.properties',
    descKey: 'desc.properties',
    icon: 'clipboard-list',
    needsEditor: false,
    run: ctx => openPropertiesPopover(
      ctx.plugin,
      ctx.view,
      ctx.button,
      () => ctx.plugin.refreshBars(),
    ),
  },
  {
    id: BUILTIN_IDS.toggleOutline,
    labelKey: 'button.outline',
    descKey: 'desc.outline',
    icon: 'list-tree',
    needsEditor: false,
    run: ctx => toggleSidebarView(ctx.app, 'outline').then(() => {
      ctx.plugin.refreshActiveStates();
    }),
  },
  {
    id: BUILTIN_IDS.hideReadingProperties,
    labelKey: 'button.hideProperties',
    descKey: 'desc.hideProperties',
    icon: 'eye-off',
    needsEditor: false,
    run: ctx => {
      const hidden = !ctx.plugin.settings.reading.hideProperties;
      ctx.plugin.settings.reading.hideProperties = hidden;
      applyReadingPropertiesVisibility(hidden, ctx.view.containerEl.ownerDocument);
      void ctx.plugin.saveSettings();
      ctx.plugin.refreshBars();
    },
  },
  {
    id: BUILTIN_IDS.openSettings,
    labelKey: 'button.settings',
    descKey: 'desc.settings',
    icon: 'settings',
    hotkeyCommandId: 'custom-ribbon-toolbar:open-toolbar-settings',
    needsEditor: false,
    run: ctx => openPluginSettings(ctx.app, ctx.plugin.manifest.id),
  },
  {
    id: BUILTIN_IDS.setEditMode,
    labelKey: 'button.editMode',
    descKey: 'desc.editMode',
    icon: 'pencil',
    needsEditor: false,
    run: ctx => setEditMode(ctx.view, () => ctx.plugin.refreshBars(), ctx.plugin.unloadSignal),
  },
  {
    id: BUILTIN_IDS.runChain,
    ...paletteCommand(BUILTIN_IDS.runChain),
    labelKey: 'button.runChain',
    descKey: 'desc.runChain',
    icon: 'workflow',
    run: ctx => runChainPicker(ctx),
  },
  ...TEXT_TRANSFORM_BUILTINS,
  ...TYPOGRAPHY_BUILTINS,
  ...CLEANUP_BUILTINS,
  ...TABLE_BUILTINS,
];

const BUILTIN_MAP = new Map<string, BuiltinAction>(BUILTINS.map(action => [action.id, action]));

for (const action of BUILTINS) {
  registerChainable(action);
}

export function getBuiltin(id: string | undefined): BuiltinAction | undefined {
  return id ? BUILTIN_MAP.get(id) : undefined;
}

export function builtinLabel(action: BuiltinAction): string {
  return t(action.labelKey);
}

export function builtinButtonLabel(action: BuiltinAction): string {
  return t(action.buttonLabelKey ?? action.labelKey);
}

export function builtinDescription(action: BuiltinAction): string {
  return t(action.descKey);
}

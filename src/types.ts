import type { App, PluginManifest } from 'obsidian';
import type { I18nKey } from './i18n';
import type { ChainConfig } from './chains/types';

export type Language = 'auto' | 'en' | 'ru';
export type ReadingBarMode = 'compact' | 'hidden';
export type ReadingAlign = 'left' | 'center' | 'right';
export type FloatingPlacement = 'auto' | 'above' | 'below';
export type ButtonKind = 'command' | 'builtin' | 'menu';
export type ButtonSize = 'small' | 'large' | 'largeLabel';
export type MenuItemKind = 'command' | 'builtin' | 'separator';
export type TabContext = 'table';
export type MarkdownPathStyle = 'angle' | 'percent';
export type WikiHeadingText = 'path-and-heading' | 'path' | 'heading';

export interface ReadingBarConfig {
  mode: ReadingBarMode;
  align: ReadingAlign;
  hideProperties: boolean;
  /** Sort Markdown tables by clicking a column header in reading view. */
  tableSort: boolean;
  /** Vault-relative folders where the reading view toolbar must stay hidden. */
  excludedFolders: string[];
  buttons: ButtonConfig[];
}

/** User-chosen size of the properties popover, in CSS pixels. */
export interface PropertiesSize {
  width: number;
  height: number;
}

export interface ColorSettings {
  /** Last applied font color, #RRGGBB. null = not chosen yet. */
  font: string | null;
  /** Last applied background color, #RRGGBB or #RRGGBBAA. null = default yellow or none. */
  background: string | null;
  recentFont: string[];
  recentBackground: string[];
}

export interface FontSettings {
  /** Font family stacks in most-recently-used order. */
  recent: string[];
  /** Show only fonts reported as installed by the local-font API. */
  onlyInstalled: boolean;
}

export interface WrapRecentEntry {
  prefix: string;
  suffix: string;
}

export interface WrapSettings {
  /** Last used prefix/suffix pairs, most recent first. */
  recent: WrapRecentEntry[];
}

export interface LinkSettings {
  /** Resolve link paths and headings through the vault for toolbar commands. */
  useVault: boolean;
  /** How spaces and special characters are written in Markdown destinations. */
  markdownPathStyle: MarkdownPathStyle;
  /** Fallback display text when converting a wiki heading link without an alias to Markdown. */
  headingText: WikiHeadingText;
}

export interface PluginData {
  version: 2;
  language: Language;
  showGroupLabels: boolean;
  showHotkeys: boolean;
  /** Show single-link actions in the Markdown editor context menu. */
  showLinkContextMenu: boolean;
  /** Wrap groups and buttons to new rows instead of horizontal scrolling. */
  wrapToolbar: boolean;
  /** Expand groups so their labels are shown in full instead of truncated. */
  expandGroupLabels: boolean;
  lastTabId: string | null;
  tabs: TabConfig[];
  /** One-time marker: the Utilities tab was added to an older layout. */
  utilitiesTabAdded?: boolean;
  /** One-time marker: the link dialog button was added to the existing Links group. */
  insertLinkButtonAdded?: boolean;
  /** One-time migration of link conversion and cleanup to Tools → Links. */
  linkToolsAdded?: boolean;
  /** One-time marker: the line move commands were added to existing Lines menus. */
  lineMoveItemsAdded?: boolean;
  /** One-time marker: the readable line length toggle was added to the View tab and reading bar. */
  readableLineLengthAdded?: boolean;
  /** One-time marker: Highlight moved from More font formatting to its own Font menu. */
  highlightMenuAdded?: boolean;
  /** One-time marker: typography quotes button was added to the Utilities tab. */
  typographyQuotesButtonAdded?: boolean;
  reading: ReadingBarConfig;
  floating: FloatingBarConfig;
  /** Last resized dimensions of the properties popover. */
  propertiesSize?: PropertiesSize;
  colors: ColorSettings;
  fonts: FontSettings;
  wrap: WrapSettings;
  links: LinkSettings;
  chains: ChainConfig[];
}

export interface FloatingBarConfig {
  enabled: boolean;
  placement: FloatingPlacement;
  /** Flat list of icon-only buttons; breakAfter starts a new row. */
  buttons: ButtonConfig[];
}

export interface TabConfig {
  id: string;
  /** undefined = localized default name by id */
  name?: string;
  hidden: boolean;
  /** Contextual tabs are rendered last and only in the matching editor context. */
  context?: TabContext;
  groups: GroupConfig[];
}

export interface GroupConfig {
  id: string;
  /** undefined = localized default name by id */
  name?: string;
  hidden: boolean;
  /** Pushes the group to the right edge of the ribbon. */
  pinned?: boolean;
  buttons: ButtonConfig[];
}

export interface ButtonConfig {
  id: string;
  kind: ButtonKind;
  commandId?: string;
  builtinId?: string;
  menuItems?: MenuItemConfig[];
  icon: string;
  /** undefined = auto label (command name or builtin label) */
  label?: string;
  /** Localized default label for built-in default buttons. null = explicitly no default key. */
  labelKey?: I18nKey | null;
  /** undefined = default hint, null = no hint, string = custom hint. */
  hint?: string | null;
  /** Localized default description for built-in default command buttons. */
  hintKey?: I18nKey | null;
  size: ButtonSize;
  hidden: boolean;
  /** Start a new row after this button. undefined/false = no break. */
  breakAfter?: boolean;
  /** Disable the button unless text is selected or the cursor is on a word. */
  requiresText?: boolean;
}

export interface MenuItemConfig {
  id: string;
  kind: MenuItemKind;
  commandId?: string;
  builtinId?: string;
  /** Disable the command unless text is selected or the cursor is on a word. */
  requiresText?: boolean;
  /** undefined = icon from the command or built-in action; null = no icon */
  icon?: string | null;
  /** undefined = auto label */
  label?: string;
  /** Localized default label. null = explicitly no default key. */
  labelKey?: I18nKey | null;
  hidden?: boolean;
}

export interface ButtonTarget {
  tab: TabConfig;
  group: GroupConfig;
  button: ButtonConfig;
}

export interface PluginHost {
  app: App;
  manifest: PluginManifest;
  settings: PluginData;
  readonly unloadSignal: AbortSignal;
  saveSettings(): Promise<boolean>;
  refreshBars(): void;
  refreshActiveStates(): void;
}

export interface GroupTarget {
  tab: TabConfig;
  group: GroupConfig;
}

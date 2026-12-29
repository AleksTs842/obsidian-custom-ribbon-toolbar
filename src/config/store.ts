import type {
  ChainConfig,
  ChainScope,
  ChainStepConfig,
} from '../chains/types';
import type {
  ButtonConfig,
  ButtonTarget,
  ColorSettings,
  FloatingBarConfig,
  FontSettings,
  GroupConfig,
  GroupTarget,
  LinkSettings,
  MenuItemConfig,
  PluginData,
  PropertiesSize,
  ReadingBarConfig,
  TabConfig,
  WrapRecentEntry,
  WrapSettings,
} from '../types';
import { BUILTIN_IDS } from '../actions/builtin-ids';
import { normalizeColor, sameColor, type ColorKind } from '../actions/color';
import { isI18nKey } from '../i18n';
import { isSafeFontStack, normalizeFontStack } from '../utils/font-stack';
import { normalizeExcludedFolder } from '../utils/reading-exclusions';
import {
  createDefaultColors,
  createDefaultConfig,
  createDefaultFloating,
  createDefaultFonts,
  createDefaultLinks,
  createDefaultReading,
  createDefaultWrap,
} from './defaults';
import {
  migrateInitialDefaults,
  migrateInsertLinkLabels,
  migrateReadingAndFontDefaults,
  migrateRibbonStructure,
} from './migrations';
import { MAX_CHAINS, MAX_CHAIN_STEPS } from '../chains/constants';

const VALID_BUILTINS = new Set<string>(Object.values(BUILTIN_IDS));

const MAX_CHAIN_NAME_LENGTH = 100;
const MAX_CHAIN_PARAM_STRING = 1024;

export interface NormalizeResult {
  data: PluginData;
  repaired: boolean;
  /** Silent normalization such as a required system tab or legacy default cleanup. */
  changed: boolean;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function cleanName(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function cleanBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function cleanId(value: unknown, prefix: string, used: Set<string>): string {
  const base = typeof value === 'string' && value.trim() ? value.trim() : `${prefix}-${newIdSuffix()}`;
  let id = base;
  let n = 2;
  while (used.has(id)) {
    // Group captions use the last dot-separated segment of their ID.
    const separator = base.lastIndexOf('.') + 1;
    id = prefix === 'group'
      ? `${base.slice(0, separator)}${n++}.${base.slice(separator)}`
      : `${base}-${n++}`;
  }
  used.add(id);
  return id;
}

function newIdSuffix(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return Math.random().toString(36).slice(2, 10);
}

export function newId(prefix: string): string {
  return `${prefix}-${newIdSuffix()}`;
}

function normalizeMenuItem(raw: unknown, used: Set<string>, repaired: { value: boolean }): MenuItemConfig | null {
  if (!isObject(raw)) {
    repaired.value = true;
    return null;
  }
  const kind = raw.kind === 'command' || raw.kind === 'builtin' || raw.kind === 'separator'
    ? raw.kind
    : null;
  if (!kind) {
    repaired.value = true;
    return null;
  }
  const id = cleanId(raw.id, 'menu-item', used);
  if (id !== raw.id) repaired.value = true;

  const result: MenuItemConfig = {
    id,
    kind,
    hidden: cleanBoolean(raw.hidden, false),
  };
  if (result.hidden === false) delete result.hidden;

  const label = cleanName(raw.label);
  if (label) result.label = label;
  else if (raw.label !== undefined) repaired.value = true;

  if (raw.labelKey === null) {
    result.labelKey = null;
  } else if (raw.labelKey !== undefined) {
    const key = isI18nKey(raw.labelKey)
      ? raw.labelKey
      : undefined;
    if (key) result.labelKey = key;
    else repaired.value = true;
  }

  if (raw.icon === null) {
    result.icon = null;
  } else if (typeof raw.icon === 'string' && raw.icon.trim()) {
    result.icon = raw.icon.trim();
  } else if (raw.icon !== undefined) {
    repaired.value = true;
  }

  if (kind === 'separator') {
    return result;
  }

  if (kind === 'command') {
    const commandId = cleanName(raw.commandId);
    if (!commandId) {
      repaired.value = true;
      return null;
    }
    result.commandId = commandId;
  } else {
    const builtinId = cleanName(raw.builtinId);
    if (!builtinId || !VALID_BUILTINS.has(builtinId)) {
      repaired.value = true;
      return null;
    }
    result.builtinId = builtinId;
  }

  if (kind === 'command' && raw.requiresText === true) result.requiresText = true;
  else if (raw.requiresText !== undefined) repaired.value = true;

  return result;
}

function normalizeButton(raw: unknown, used: Set<string>, repaired: { value: boolean }): ButtonConfig | null {
  if (!isObject(raw)) {
    repaired.value = true;
    return null;
  }
  const kind = raw.kind === 'command' || raw.kind === 'builtin' || raw.kind === 'menu'
    ? raw.kind
    : null;
  if (!kind) {
    repaired.value = true;
    return null;
  }
  const id = cleanId(raw.id, 'button', used);
  if (id !== raw.id) repaired.value = true;

  const icon = typeof raw.icon === 'string' && raw.icon.trim() ? raw.icon.trim() : 'command';
  if (icon !== raw.icon) repaired.value = true;

  const size = raw.size === 'large' || raw.size === 'largeLabel' ? raw.size : 'small';
  if (raw.size !== undefined && raw.size !== size) repaired.value = true;

  const result: ButtonConfig = {
    id,
    kind,
    icon,
    size,
    hidden: cleanBoolean(raw.hidden, false),
  };

  if (raw.label !== undefined) {
    const label = cleanName(raw.label);
    if (label) result.label = label;
    else repaired.value = true;
  }

  if (raw.labelKey === null) {
    result.labelKey = null;
  } else if (raw.labelKey !== undefined) {
    const key = isI18nKey(raw.labelKey)
      ? raw.labelKey
      : undefined;
    if (key) result.labelKey = key;
    else repaired.value = true;
  }

  if (raw.hint === null) {
    result.hint = null;
  } else if (raw.hint !== undefined) {
    if (typeof raw.hint === 'string') {
      const hint = raw.hint.trim();
      if (hint) result.hint = hint;
    } else {
      repaired.value = true;
    }
  }

  if (raw.hintKey === null) {
    result.hintKey = null;
  } else if (raw.hintKey !== undefined) {
    const key = isI18nKey(raw.hintKey)
      ? raw.hintKey
      : undefined;
    if (key) result.hintKey = key;
    else repaired.value = true;
  }

  if (kind === 'command') {
    const commandId = cleanName(raw.commandId);
    if (!commandId) {
      repaired.value = true;
      return null;
    }
    result.commandId = commandId;
  } else if (kind === 'builtin') {
    const builtinId = cleanName(raw.builtinId);
    if (!builtinId || !VALID_BUILTINS.has(builtinId)) {
      repaired.value = true;
      return null;
    }
    result.builtinId = builtinId;
  } else {
    const items: MenuItemConfig[] = [];
    const itemIds = new Set<string>();
    if (Array.isArray(raw.menuItems)) {
      for (const item of raw.menuItems) {
        const normalized = normalizeMenuItem(item, itemIds, repaired);
        if (normalized) items.push(normalized);
      }
    } else if (raw.menuItems !== undefined) {
      repaired.value = true;
    }
    result.menuItems = items;
  }

  if (raw.breakAfter === true) result.breakAfter = true;
  else if (raw.breakAfter !== undefined) repaired.value = true;

  if (raw.requiresText === true) result.requiresText = true;
  else if (raw.requiresText !== undefined) repaired.value = true;

  return result;
}

function normalizeGroup(raw: unknown, used: Set<string>, repaired: { value: boolean }): GroupConfig | null {
  if (!isObject(raw)) {
    repaired.value = true;
    return null;
  }
  const id = cleanId(raw.id, 'group', used);
  if (id !== raw.id) repaired.value = true;

  const buttons: ButtonConfig[] = [];
  const buttonIds = new Set<string>();
  if (Array.isArray(raw.buttons)) {
    for (const item of raw.buttons) {
      const button = normalizeButton(item, buttonIds, repaired);
      if (button) buttons.push(button);
    }
  } else {
    repaired.value = true;
  }

  const result: GroupConfig = {
    id,
    hidden: cleanBoolean(raw.hidden, false),
    buttons,
  };
  if (raw.pinned === true) result.pinned = true;
  else if (raw.pinned !== undefined) repaired.value = true;
  const name = cleanName(raw.name);
  if (name) result.name = name;
  else if (raw.name !== undefined) repaired.value = true;

  return result;
}

function normalizeTab(raw: unknown, used: Set<string>, repaired: { value: boolean }): TabConfig | null {
  if (!isObject(raw)) {
    repaired.value = true;
    return null;
  }
  const id = cleanId(raw.id, 'tab', used);
  if (id !== raw.id) repaired.value = true;

  const groups: GroupConfig[] = [];
  const groupIds = new Set<string>();
  if (Array.isArray(raw.groups)) {
    for (const item of raw.groups) {
      const group = normalizeGroup(item, groupIds, repaired);
      if (group) groups.push(group);
    }
  } else {
    repaired.value = true;
  }

  const result: TabConfig = {
    id,
    hidden: cleanBoolean(raw.hidden, false),
    groups,
  };
  if (raw.context === 'table') result.context = 'table';
  else if (raw.context !== undefined) repaired.value = true;
  const name = cleanName(raw.name);
  if (name) result.name = name;
  else if (raw.name !== undefined) repaired.value = true;

  return result;
}

function normalizeReading(raw: unknown, repaired: { value: boolean }): ReadingBarConfig {
  if (raw === undefined) return createDefaultReading();
  if (!isObject(raw)) {
    repaired.value = true;
    return createDefaultReading();
  }

  const mode = raw.mode === 'hidden' ? 'hidden' : 'compact';
  if (raw.mode !== undefined && raw.mode !== mode) repaired.value = true;

  const align = raw.align === 'center' || raw.align === 'right' ? raw.align : 'left';
  if (raw.align !== undefined && raw.align !== align) repaired.value = true;

  const hideProperties = raw.hideProperties === true;
  if (raw.hideProperties !== undefined && raw.hideProperties !== hideProperties) {
    repaired.value = true;
  }

  const tableSort = raw.tableSort !== false;
  if (raw.tableSort !== undefined && typeof raw.tableSort !== 'boolean') {
    repaired.value = true;
  }

  const excludedFolders: string[] = [];
  if (raw.excludedFolders !== undefined) {
    if (!Array.isArray(raw.excludedFolders)) {
      repaired.value = true;
    } else {
      for (const item of raw.excludedFolders) {
        if (typeof item !== 'string') {
          repaired.value = true;
          continue;
        }
        const folder = normalizeExcludedFolder(item);
        if (!folder) {
          repaired.value = true;
          continue;
        }
        if (excludedFolders.includes(folder)) continue;
        if (excludedFolders.length >= 200) {
          repaired.value = true;
          break;
        }
        excludedFolders.push(folder);
      }
    }
  }

  if (!Array.isArray(raw.buttons)) {
    if (raw.buttons !== undefined) repaired.value = true;
    return {
      mode,
      align,
      hideProperties,
      tableSort,
      excludedFolders,
      buttons: createDefaultReading().buttons,
    };
  }

  const buttons: ButtonConfig[] = [];
  const used = new Set<string>();
  for (const item of raw.buttons) {
    const button = normalizeButton(item, used, repaired);
    if (button) buttons.push(button);
  }
  return { mode, align, hideProperties, tableSort, excludedFolders, buttons };
}

function normalizeFloating(raw: unknown, repaired: { value: boolean }): FloatingBarConfig {
  if (raw === undefined) return createDefaultFloating();
  if (!isObject(raw)) {
    repaired.value = true;
    return createDefaultFloating();
  }

  const enabled = raw.enabled === true;
  if (raw.enabled !== undefined && raw.enabled !== enabled) repaired.value = true;

  const placement = raw.placement === 'above' || raw.placement === 'below'
    ? raw.placement
    : 'auto';
  if (raw.placement !== undefined && raw.placement !== placement) repaired.value = true;

  if (!Array.isArray(raw.buttons)) {
    if (raw.buttons !== undefined) repaired.value = true;
    return { enabled, placement, buttons: createDefaultFloating().buttons };
  }

  const buttons: ButtonConfig[] = [];
  const used = new Set<string>();
  for (const item of raw.buttons) {
    const button = normalizeButton(item, used, repaired);
    if (button) buttons.push(button);
  }
  return { enabled, placement, buttons };
}

function normalizeColorList(
  raw: unknown,
  kind: ColorKind,
  repaired: { value: boolean },
): string[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    repaired.value = true;
    return [];
  }
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') {
      repaired.value = true;
      continue;
    }
    const color = normalizeColor(item, kind);
    if (!color) {
      repaired.value = true;
      continue;
    }
    if (!result.some(existing => sameColor(existing, color))) result.push(color);
    if (result.length >= 10) break;
  }
  return result;
}

function normalizeColors(raw: unknown, repaired: { value: boolean }): ColorSettings {
  const defaults = createDefaultColors();
  if (raw === undefined) return defaults;
  if (!isObject(raw)) {
    repaired.value = true;
    return defaults;
  }

  let font = defaults.font;
  if (raw.font !== undefined) {
    if (raw.font === null) {
      font = null;
    } else if (typeof raw.font === 'string') {
      const value = normalizeColor(raw.font, 'font');
      if (value) font = value;
      else repaired.value = true;
    } else {
      repaired.value = true;
    }
  }

  let background = defaults.background;
  if (raw.background !== undefined) {
    if (raw.background === null) {
      background = null;
    } else if (typeof raw.background === 'string') {
      const value = normalizeColor(raw.background, 'background');
      if (value) background = value;
      else repaired.value = true;
    } else {
      repaired.value = true;
    }
  }

  return {
    font,
    background,
    recentFont: normalizeColorList(raw.recentFont, 'font', repaired),
    recentBackground: normalizeColorList(raw.recentBackground, 'background', repaired),
  };
}

function normalizeFontRecents(raw: unknown, repaired: { value: boolean }): string[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    repaired.value = true;
    return [];
  }
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') {
      repaired.value = true;
      continue;
    }
    const stack = item.trim();
    if (!stack || !isSafeFontStack(stack)) {
      repaired.value = true;
      continue;
    }
    const key = normalizeFontStack(stack);
    if (!key || key === 'none') {
      repaired.value = true;
      continue;
    }
    if (!result.some(existing => normalizeFontStack(existing) === key)) result.push(stack);
    if (result.length >= 8) break;
  }
  return result;
}

function normalizeFonts(raw: unknown, repaired: { value: boolean }): FontSettings {
  const defaults = createDefaultFonts();
  if (raw === undefined) return defaults;
  if (!isObject(raw)) {
    repaired.value = true;
    return defaults;
  }

  let onlyInstalled = defaults.onlyInstalled;
  if (raw.onlyInstalled !== undefined) {
    if (typeof raw.onlyInstalled === 'boolean') onlyInstalled = raw.onlyInstalled;
    else repaired.value = true;
  }

  return { recent: normalizeFontRecents(raw.recent, repaired), onlyInstalled };
}

function normalizeWrap(raw: unknown, repaired: { value: boolean }): WrapSettings {
  const defaults = createDefaultWrap();
  if (raw === undefined) return defaults;
  if (!isObject(raw)) {
    repaired.value = true;
    return defaults;
  }
  if (raw.recent === undefined) return defaults;
  if (!Array.isArray(raw.recent)) {
    repaired.value = true;
    return defaults;
  }

  const recent: WrapRecentEntry[] = [];
  const seen = new Set<string>();
  for (const item of raw.recent) {
    if (recent.length >= 10) {
      repaired.value = true;
      break;
    }
    if (!isObject(item)) {
      repaired.value = true;
      continue;
    }
    const prefix = item.prefix;
    const suffix = item.suffix;
    if (typeof prefix !== 'string' || typeof suffix !== 'string') {
      repaired.value = true;
      continue;
    }
    if (prefix.length > 64 || suffix.length > 64 || /[\r\n]/u.test(prefix) || /[\r\n]/u.test(suffix)) {
      repaired.value = true;
      continue;
    }
    if (prefix === '' && suffix === '') {
      repaired.value = true;
      continue;
    }
    const key = `${prefix}\u0000${suffix}`;
    if (seen.has(key)) {
      repaired.value = true;
      continue;
    }
    seen.add(key);
    recent.push({ prefix, suffix });
  }

  return { recent };
}

function normalizePropertiesSize(
  raw: unknown,
  repaired: { value: boolean },
): PropertiesSize | undefined {
  if (raw === undefined) return undefined;
  if (!isObject(raw)) {
    repaired.value = true;
    return undefined;
  }

  const width = normalizePixelSize(raw.width, 320, 2400);
  const height = normalizePixelSize(raw.height, 220, 2000);
  if (!width || !height) {
    repaired.value = true;
    return undefined;
  }
  return { width, height };
}

function normalizePixelSize(value: unknown, min: number, max: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.round(Math.min(Math.max(min, value), max));
}

function normalizeLinks(raw: unknown, repaired: { value: boolean }): LinkSettings {
  const defaults = createDefaultLinks();
  if (raw === undefined) return defaults;
  if (!isObject(raw)) {
    repaired.value = true;
    return defaults;
  }

  let useVault = defaults.useVault;
  if (raw.useVault !== undefined) {
    if (typeof raw.useVault === 'boolean') useVault = raw.useVault;
    else repaired.value = true;
  }

  let markdownPathStyle = defaults.markdownPathStyle;
  if (raw.markdownPathStyle !== undefined) {
    if (raw.markdownPathStyle === 'angle' || raw.markdownPathStyle === 'percent') {
      markdownPathStyle = raw.markdownPathStyle;
    } else {
      repaired.value = true;
    }
  }

  let headingText = defaults.headingText;
  if (raw.headingText !== undefined) {
    if (raw.headingText === 'path-and-heading' || raw.headingText === 'path' || raw.headingText === 'heading') {
      headingText = raw.headingText;
    } else {
      repaired.value = true;
    }
  }

  return { useVault, markdownPathStyle, headingText };
}

function normalizeChainParams(
  raw: unknown,
  repaired: { value: boolean },
): ChainStepConfig['params'] {
  const params: ChainStepConfig['params'] = {};
  if (raw === undefined) return params;
  if (!isObject(raw)) {
    repaired.value = true;
    return params;
  }

  for (const [name, value] of Object.entries(raw)) {
    if (name.length === 0) {
      repaired.value = true;
      continue;
    }
    if (typeof value === 'string') {
      if (value.length > MAX_CHAIN_PARAM_STRING) {
        repaired.value = true;
        continue;
      }
      params[name] = value;
      continue;
    }
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) {
        repaired.value = true;
        continue;
      }
      params[name] = value;
      continue;
    }
    if (typeof value === 'boolean') {
      params[name] = value;
      continue;
    }
    repaired.value = true;
  }

  return params;
}

export function normalizeChains(raw: unknown, repaired: { value: boolean }): ChainConfig[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    repaired.value = true;
    return [];
  }

  const chains: ChainConfig[] = [];
  const chainIds = new Set<string>();

  for (const item of raw) {
    if (chains.length >= MAX_CHAINS) {
      repaired.value = true;
      break;
    }
    if (!isObject(item)) {
      repaired.value = true;
      continue;
    }

    const rawId = typeof item.id === 'string' ? item.id : '';
    const id = cleanId(item.id, 'chain', chainIds);
    if (id !== rawId) repaired.value = true;

    let name = typeof item.name === 'string' ? item.name.trim() : '';
    if (!name) {
      name = 'Chain';
      repaired.value = true;
    }
    if (name.length > MAX_CHAIN_NAME_LENGTH) {
      name = name.slice(0, MAX_CHAIN_NAME_LENGTH);
      repaired.value = true;
    }

    let scope: ChainScope = 'selection-or-block';
    if (item.scope === 'selection-or-document-body' || item.scope === 'selection-or-block') {
      scope = item.scope;
    } else {
      repaired.value = true;
    }

    let preview = false;
    if (item.preview !== undefined) {
      if (typeof item.preview === 'boolean') preview = item.preview;
      else repaired.value = true;
    }

    const steps: ChainStepConfig[] = [];
    const stepIds = new Set<string>();
    if (item.steps !== undefined) {
      if (!Array.isArray(item.steps)) {
        repaired.value = true;
      } else {
        for (const step of item.steps) {
          if (steps.length >= MAX_CHAIN_STEPS) {
            repaired.value = true;
            break;
          }
          if (!isObject(step)) {
            repaired.value = true;
            continue;
          }

          const builtinId = typeof step.builtinId === 'string'
            ? step.builtinId.trim()
            : '';
          if (!builtinId) {
            repaired.value = true;
            continue;
          }

          const rawStepId = typeof step.id === 'string' ? step.id : '';
          const stepId = cleanId(step.id, 'step', stepIds);
          if (stepId !== rawStepId) repaired.value = true;

          steps.push({
            id: stepId,
            builtinId,
            params: normalizeChainParams(step.params, repaired),
          });
        }
      }
    }

    chains.push({ id, name, scope, steps, preview });
  }

  return chains;
}

function repairRibbonIds(tabs: TabConfig[], repaired: { value: boolean }): void {
  const groups = tabs.flatMap(tab => tab.groups);
  const buttons = groups.flatMap(group => group.buttons);
  for (const [items, prefix] of [[groups, 'group'], [buttons, 'button']] as const) {
    // Reserve existing suffixes so repairing a duplicate does not rename another item.
    const reserved = new Set(items.map(item => item.id));
    const seen = new Set<string>();
    for (const item of items) {
      if (seen.has(item.id)) {
        item.id = cleanId(item.id, prefix, reserved);
        repaired.value = true;
      }
      seen.add(item.id);
    }
  }
}

export function normalizeData(raw: unknown): NormalizeResult {
  const repaired = { value: false };
  const changed = { value: false };
  if (!isObject(raw)) {
    return { data: createDefaultConfig(), repaired: true, changed: false };
  }

  const rawTabs = Array.isArray(raw.tabs) ? raw.tabs : createDefaultConfig().tabs;
  if (!Array.isArray(raw.tabs)) repaired.value = true;
  const tabs: TabConfig[] = [];
  const tabIds = new Set<string>();
  for (const item of rawTabs) {
    const tab = normalizeTab(item, tabIds, repaired);
    if (tab) tabs.push(tab);
  }
  repairRibbonIds(tabs, repaired);

  migrateRibbonStructure(tabs, changed);

  const initialDefaults = migrateInitialDefaults(
    tabs,
    raw,
    changed,
    cleanId,
  );

  const language = raw.language === 'en' || raw.language === 'ru' || raw.language === 'auto'
    ? raw.language
    : 'auto';
  if (language !== raw.language) repaired.value = true;

  const reading = normalizeReading(raw.reading, repaired);

  const {
    readableLineLengthAdded,
    highlightMenuAdded,
    typographyQuotesButtonAdded,
  } = migrateReadingAndFontDefaults(tabs, reading, raw, changed, cleanId);

  const floating = normalizeFloating(raw.floating, repaired);
  migrateInsertLinkLabels([
    ...tabs.flatMap(tab => tab.groups.flatMap(group => group.buttons)),
    ...reading.buttons,
    ...floating.buttons,
  ], changed);
  if (raw.floating === undefined) changed.value = true;
  const colors = normalizeColors(raw.colors, repaired);
  const fonts = normalizeFonts(raw.fonts, repaired);
  const wrap = normalizeWrap(raw.wrap, repaired);
  if (raw.wrap === undefined) changed.value = true;
  const links = normalizeLinks(raw.links, repaired);
  if (raw.links === undefined) changed.value = true;
  const chains = normalizeChains(raw.chains, repaired);
  if (raw.chains === undefined) changed.value = true;
  const propertiesSize = normalizePropertiesSize(raw.propertiesSize, repaired);
  repairRibbonIds(tabs, repaired);

  const showGroupLabels = cleanBoolean(raw.showGroupLabels, true);
  if (showGroupLabels !== raw.showGroupLabels) repaired.value = true;

  const showHotkeys = typeof raw.showHotkeys === 'boolean' ? raw.showHotkeys : true;
  if (raw.showHotkeys !== undefined && raw.showHotkeys !== showHotkeys) repaired.value = true;

  const showLinkContextMenu = cleanBoolean(raw.showLinkContextMenu, true);
  if (raw.showLinkContextMenu !== undefined && raw.showLinkContextMenu !== showLinkContextMenu) {
    repaired.value = true;
  }

  const wrapToolbar = cleanBoolean(raw.wrapToolbar, false);
  if (raw.wrapToolbar !== undefined && raw.wrapToolbar !== wrapToolbar) repaired.value = true;

  const expandGroupLabels = cleanBoolean(raw.expandGroupLabels, true);
  if (raw.expandGroupLabels !== undefined && raw.expandGroupLabels !== expandGroupLabels) {
    repaired.value = true;
  }

  let lastTabId = typeof raw.lastTabId === 'string' ? raw.lastTabId : null;
  const persistentTabs = tabs.filter(tab => !tab.hidden && tab.context !== 'table');
  if (!lastTabId || !persistentTabs.some(tab => tab.id === lastTabId)) {
    lastTabId = persistentTabs[0]?.id ?? null;
    if (lastTabId !== raw.lastTabId) repaired.value = true;
  }

  return {
    data: {
      version: 2,
      language,
      showGroupLabels,
      showHotkeys,
      showLinkContextMenu,
      wrapToolbar,
      expandGroupLabels,
      lastTabId,
      tabs,
      ...initialDefaults,
      readableLineLengthAdded,
      highlightMenuAdded,
      typographyQuotesButtonAdded,
      reading,
      floating,
      colors,
      fonts,
      wrap,
      links,
      chains,
      ...(propertiesSize ? { propertiesSize } : {}),
    },
    repaired: repaired.value,
    changed: changed.value,
  };
}

export function findTab(data: PluginData, tabId: string): TabConfig | undefined {
  return data.tabs.find(tab => tab.id === tabId);
}

export function findGroup(data: PluginData, groupId: string): GroupTarget | undefined {
  for (const tab of data.tabs) {
    const group = tab.groups.find(item => item.id === groupId);
    if (group) return { tab, group };
  }
  return undefined;
}

export function findButton(data: PluginData, buttonId: string): ButtonTarget | undefined {
  for (const tab of data.tabs) {
    for (const group of tab.groups) {
      const button = group.buttons.find(item => item.id === buttonId);
      if (button) return { tab, group, button };
    }
  }
  return undefined;
}

export function visibleTabs(data: PluginData): TabConfig[] {
  return data.tabs.filter(tab => !tab.hidden);
}

export function ribbonTabs(data: PluginData, inTable: boolean): TabConfig[] {
  const persistent = data.tabs.filter(
    tab => !tab.hidden && tab.context !== 'table',
  );
  if (!inTable) return persistent;
  const tableTab = data.tabs.find(
    tab => !tab.hidden && tab.context === 'table',
  );
  return tableTab ? [...persistent, tableTab] : persistent;
}

export function visibleGroups(tab: TabConfig): GroupConfig[] {
  return tab.groups.filter(group => !group.hidden);
}

export function visibleButtons(group: GroupConfig): ButtonConfig[] {
  return group.buttons.filter(button => !button.hidden);
}

export function readingButtons(data: PluginData): ButtonConfig[] {
  return data.reading.buttons.filter(button => !button.hidden);
}

export function floatingButtons(data: PluginData): ButtonConfig[] {
  return data.floating.buttons.filter(button => !button.hidden);
}

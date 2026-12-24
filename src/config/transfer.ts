import type { ChainConfig } from '../chains/types';
import type { PluginData } from '../types';
import { cloneData } from './defaults';
import { normalizeData } from './store';

export const EXPORT_FORMAT = 'custom-ribbon-toolbar';
export const EXPORT_FORMAT_VERSION = 1;
export const EXPORT_SCHEMA_VERSION = 3;
export const MAX_IMPORT_SIZE = 2_000_000;

/** Panel settings: everything from PluginData except the separately managed chains. */
export type PanelPluginData = Omit<PluginData, 'chains'>;

export interface SettingsSummary {
  tabs: number;
  groups: number;
  buttons: number;
  readingButtons: number;
  floatingButtons: number;
}

export type ImportError =
  | 'too-large'
  | 'invalid-json'
  | 'wrong-format'
  | 'unsupported-format-version'
  | 'unsupported-schema-version'
  | 'invalid-data';

export type ImportResult =
  | {
    ok: true;
    data: PanelPluginData;
    summary: SettingsSummary;
    pluginVersion: string;
    exportedAt: string;
    repaired: boolean;
  }
  | {
    ok: false;
    error: ImportError;
  };

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function summarizeSettings(
  data: Pick<PluginData, 'tabs' | 'reading' | 'floating'>,
): SettingsSummary {
  let groups = 0;
  let buttons = 0;
  for (const tab of data.tabs) {
    groups += tab.groups.length;
    for (const group of tab.groups) buttons += group.buttons.length;
  }
  return {
    tabs: data.tabs.length,
    groups,
    buttons,
    readingButtons: data.reading.buttons.length,
    floatingButtons: data.floating.buttons.length,
  };
}

export function serializeSettings(data: PluginData, pluginVersion: string): string {
  const {
    lastTabId: _lastTabId,
    propertiesSize: _propertiesSize,
    chains: _chains,
    ...portable
  } = cloneData(data);
  return JSON.stringify({
    format: EXPORT_FORMAT,
    formatVersion: EXPORT_FORMAT_VERSION,
    schemaVersion: EXPORT_SCHEMA_VERSION,
    pluginVersion,
    exportedAt: new Date().toISOString(),
    data: portable,
  }, null, 2);
}

export function exportFileName(now = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `custom-ribbon-toolbar-${year}-${month}-${day}.json`;
}

export function parseSettingsFile(text: string): ImportResult {
  if (text.length > MAX_IMPORT_SIZE) return { ok: false, error: 'too-large' };

  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return { ok: false, error: 'invalid-json' };
  }
  if (!isObject(raw)) return { ok: false, error: 'invalid-data' };
  if (raw.format !== EXPORT_FORMAT) return { ok: false, error: 'wrong-format' };
  if (raw.formatVersion !== EXPORT_FORMAT_VERSION) {
    return { ok: false, error: 'unsupported-format-version' };
  }
  if (raw.schemaVersion !== EXPORT_SCHEMA_VERSION) {
    return { ok: false, error: 'unsupported-schema-version' };
  }
  if (!isObject(raw.data)) return { ok: false, error: 'invalid-data' };

  const data = raw.data;
  if (!Array.isArray(data.tabs)) return { ok: false, error: 'invalid-data' };
  const tabs: unknown[] = data.tabs;
  if (tabs.length > 0 && !tabs.some(isObject)) {
    return { ok: false, error: 'invalid-data' };
  }
  if (!isObject(data.reading) || !Array.isArray(data.reading.buttons)) {
    return { ok: false, error: 'invalid-data' };
  }

  const { chains: _chains, ...panelRaw } = data;
  // normalizeData constructs new objects; unknown JSON fields need no deep clone.
  const importData = { ...panelRaw };
  if (typeof importData.lastTabId !== 'string') {
    const firstVisible = tabs.find(
      tab => isObject(tab) && tab.hidden !== true && tab.context !== 'table' && typeof tab.id === 'string',
    );
    importData.lastTabId = isObject(firstVisible) ? firstVisible.id : null;
  }

  const normalized = normalizeData(importData);
  const { chains: _normalizedChains, ...panelData } = normalized.data;
  return {
    ok: true,
    data: panelData,
    summary: summarizeSettings(panelData),
    pluginVersion: typeof raw.pluginVersion === 'string' ? raw.pluginVersion : '',
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : '',
    repaired: normalized.repaired,
  };
}

/** Re-attach the chains that are managed outside the panel settings import. */
export function mergePanelData(
  data: PanelPluginData,
  chains: ChainConfig[],
): PluginData {
  return { ...data, chains };
}

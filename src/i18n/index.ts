import { getLanguage } from 'obsidian';
import type { Language } from '../types';
import { EN, type I18nKey } from './en';
import { RU } from './ru';

export type { I18nKey };

export function isI18nKey(value: unknown): value is I18nKey {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(EN, value);
}

let languageOverride: Language = 'auto';
const languageListeners = new Set<() => void>();

export function onLanguageChange(listener: () => void): () => void {
  languageListeners.add(listener);
  return () => { languageListeners.delete(listener); };
}

export function setLanguage(language: Language): void {
  languageOverride = language;
  for (const listener of languageListeners) listener();
}

export function localizedDateTime(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return new Intl.DateTimeFormat(activeLanguage(), {
    dateStyle: 'medium', timeStyle: 'short',
  }).format(date);
}

export function activeLanguage(): 'en' | 'ru' {
  if (languageOverride === 'en' || languageOverride === 'ru') return languageOverride;
  return getLanguage().toLowerCase().startsWith('ru') ? 'ru' : 'en';
}

export function t(key: I18nKey, vars?: Record<string, string | number>): string {
  if (!isI18nKey(key)) return typeof key === 'string' ? key : '';
  const dict = activeLanguage() === 'ru' ? RU : EN;
  let value: string = dict[key] ?? EN[key] ?? key;
  if (vars) {
    for (const [name, replacement] of Object.entries(vars)) {
      value = value.split('{' + name + '}').join(String(replacement));
    }
  }
  return value;
}

/** All available translations for a key, used for language-independent search. */
export function translationsFor(key: I18nKey | null | undefined): string[] {
  if (!isI18nKey(key)) return [];
  return [EN[key], RU[key]].filter(
    (value): value is string => typeof value === 'string' && value.length > 0,
  );
}

const TAB_KEYS: Record<string, I18nKey> = {
  home: 'tab.home',
  insert: 'tab.insert',
  review: 'tab.review',
  view: 'tab.view',
  utilities: 'tab.utilities',
  table: 'tab.table',
};

const GROUP_KEYS: Record<string, I18nKey> = {
  clipboard: 'group.clipboard',
  history: 'group.history',
  service: 'group.service',
  objects: 'group.objects',
  styles: 'group.styles',
  font: 'group.font',
  paragraph: 'group.paragraph',
  editing: 'group.editing',
  tables: 'group.tables',
  tableTools: 'group.tables',
  illustrations: 'group.illustrations',
  links: 'group.links',
  code: 'group.code',
  codeEquations: 'group.codeEquations',
  text: 'group.text',
  noteElements: 'group.noteElements',
  search: 'group.search',
  blocks: 'group.listsSections',
  proofing: 'group.proofing',
  views: 'group.views',
  display: 'group.display',
  help: 'group.help',
  rows: 'group.rows',
  columns: 'group.columns',
  alignment: 'group.alignment',
  data: 'group.data',
  convert: 'group.convert',
  processing: 'group.processing',
  cleanup: 'group.cleanup',
  transform: 'group.transform',
  lines: 'group.lines',
  chains: 'group.chains',
};

export function defaultTabName(id: string): string {
  const key = Object.prototype.hasOwnProperty.call(TAB_KEYS, id) ? TAB_KEYS[id] : undefined;
  return key ? t(key) : t('settings.untitledTab');
}

export function defaultGroupName(id: string): string {
  const short = id.includes('.') ? id.slice(id.lastIndexOf('.') + 1) : id;
  const key = Object.prototype.hasOwnProperty.call(GROUP_KEYS, short) ? GROUP_KEYS[short] : undefined;
  return key ? t(key) : t('settings.untitledGroup');
}

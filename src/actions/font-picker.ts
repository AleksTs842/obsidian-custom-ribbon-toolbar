import type { Editor, EditorPosition, MarkdownView } from 'obsidian';
import type { PluginHost } from '../types';
import { t } from '../i18n';
import { openAnchoredPopover } from '../utils/anchored-popover';
import { applyIcon, applyTooltip, button, el } from '../utils/dom';
import {
  firstFontFamily,
  fontStackLabel,
  isGenericFontFamily,
  isSafeFontFamily,
  normalizeFontStack,
  quoteFontFamily,
} from '../utils/font-stack';
import { hasTextTarget } from './format';
import {
  FONT_FAMILY_GROUPS,
  collectDocumentFontStacks,
  findFontOption,
  fontOptionLabel,
  isFontInstalled,
  loadLocalFonts,
  localFonts,
  onLocalFonts,
  resolveFontFamily,
  type FontFamilyOption,
} from './fonts';
import { applySpanStyle, currentSpanStyle } from './span';
import { captureEditorOperation } from './editor-operation';

export interface FontFamilyPickerOptions {
  plugin: PluginHost;
  view: MarkdownView;
  editor: Editor;
  anchor: HTMLElement;
}

interface PickerFont {
  id: string;
  label: string;
  stack: string | null;
  search: string;
}

interface SavedTarget {
  hadSelection: boolean;
  from: EditorPosition;
  to: EditorPosition;
  cursor: EditorPosition;
}

interface PickerItem {
  font: PickerFont;
  element: HTMLButtonElement;
}

interface PickerSection {
  element: HTMLElement;
  items: PickerItem[];
  searchTerms: string[];
}

let activeCleanup: (() => void) | null = null;
let activeAnchor: HTMLElement | null = null;
let pickerCounter = 0;
let itemCounter = 0;

export function closeFontFamilyPicker(): void {
  activeCleanup?.();
}

function captureTarget(editor: Editor): SavedTarget {
  let hadSelection = false;
  try {
    hadSelection = editor.somethingSelected();
  } catch {
    hadSelection = false;
  }
  return {
    hadSelection,
    from: editor.getCursor('from'),
    to: editor.getCursor('to'),
    cursor: editor.getCursor(),
  };
}

function restoreTarget(editor: Editor, target: SavedTarget): void {
  try {
    if (target.hadSelection) editor.setSelection(target.from, target.to);
    else editor.setCursor(target.cursor);
  } catch {
    // The document may have changed while the picker was open.
  }
}

function sameStack(a: string | null, b: string | null): boolean {
  if (a === null || b === null) return a === b;
  return normalizeFontStack(a) === normalizeFontStack(b);
}

function searchText(label: string, aliases: readonly string[] = []): string {
  return `${label} ${aliases.join(' ')}`.toLowerCase();
}

function optionToFont(option: FontFamilyOption): PickerFont {
  return {
    id: option.id,
    label: fontOptionLabel(option),
    stack: option.stack,
    search: searchText(option.label ?? fontOptionLabel(option), option.aliases),
  };
}

function isMissing(stack: string | null): boolean {
  if (!stack) return false;
  if (/var\(|^(?:inherit|initial|unset|revert)$/i.test(stack.trim())) return false;
  const family = firstFontFamily(stack);
  if (!family || isGenericFontFamily(family)) return false;
  return isFontInstalled(localFonts(), family) === false;
}

function rememberRecent(plugin: PluginHost, stack: string, onlyInstalled: boolean): void {
  if (!plugin.settings.fonts) {
    plugin.settings.fonts = { recent: [], onlyInstalled };
  }
  const key = normalizeFontStack(stack);
  plugin.settings.fonts.recent = [
    stack,
    ...plugin.settings.fonts.recent.filter(item => normalizeFontStack(item) !== key),
  ].slice(0, 8);
  void plugin.saveSettings();
}

export function openFontFamilyPicker(options: FontFamilyPickerOptions): void {
  const { plugin, view, editor, anchor } = options;
  if (activeAnchor === anchor) {
    closeFontFamilyPicker();
    return;
  }
  if (!hasTextTarget(editor)) return;
  const captured = captureEditorOperation({
    app: plugin.app,
    plugin,
    view,
    editor,
    button: anchor,
  });
  if (!captured) return;
  const operation = captured;
  closeFontFamilyPicker();

  const saved = captureTarget(editor);
  const current = resolveFontFamily(currentSpanStyle(editor, 'font-family'));
  const documentFonts = collectDocumentFontStacks(editor.getValue());
  const recentStacks = plugin.settings.fonts?.recent ?? [];
  let onlyInstalled = plugin.settings.fonts?.onlyInstalled ?? true;

  let cleanup = (): void => {};
  let offLocal = (): void => {};
  let cleaned = false;
  const listId = `crt-font-list-${++pickerCounter}`;
  itemCounter = 0;

  const layer = openAnchoredPopover({
    anchor,
    ariaLabel: t('font.title'),
    className: 'crt-font-popover',
    onEscape: () => {
      if (!operation.canApply()) return;
      restoreTarget(editor, saved);
      editor.focus();
    },
    onClose: () => {
      offLocal();
      if (activeCleanup === cleanup) activeCleanup = null;
      if (activeAnchor === anchor) activeAnchor = null;
    },
  });

  const header = el('div', 'crt-popover-header crt-font-header', layer.root);
  layer.root.insertBefore(header, layer.body);

  const heading = el('div', 'crt-font-heading', header);
  el('span', 'crt-popover-title', heading, t('font.title'));
  const currentLine = el('div', 'crt-font-current', heading);
  el('span', 'crt-font-current-label', currentLine, `${t('font.current')}:`);
  const currentName = el('span', 'crt-font-current-name', currentLine, current.label);
  if (current.stack) currentName.style.setProperty('font-family', current.stack);
  const currentSample = el('span', 'crt-font-current-sample', currentLine, t('font.sample'));
  if (current.stack) currentSample.style.setProperty('font-family', current.stack);
  if (current.stack !== null) {
    const reset = button(currentLine, 'crt-font-reset', t('font.default'), () => choose(null));
    reset.textContent = t('font.default');
  }

  const closeButton = button(header, 'crt-popover-close', t('common.close'), () => {
    cleanup();
    if (!operation.canApply()) return;
    restoreTarget(editor, saved);
    editor.focus();
  });
  applyIcon(closeButton, 'x');

  const searchWrap = el('div', 'crt-font-search-wrap', layer.root);
  layer.root.insertBefore(searchWrap, layer.body);
  const searchIcon = el('span', 'crt-font-search-icon', searchWrap);
  applyIcon(searchIcon, 'search');

  const search = el('input', 'crt-font-search', searchWrap);
  search.type = 'search';
  search.placeholder = t('font.search');
  search.setAttribute('aria-label', t('font.search'));
  search.setAttribute('autocomplete', 'off');
  search.setAttribute('spellcheck', 'false');
  search.setAttribute('role', 'combobox');
  search.setAttribute('aria-autocomplete', 'list');
  search.setAttribute('aria-expanded', 'true');
  search.setAttribute('aria-haspopup', 'listbox');
  search.setAttribute('aria-controls', listId);

  const clearSearch = button(searchWrap, 'crt-font-search-clear is-hidden', t('font.clearSearch'), () => {
    search.value = '';
    setQuery('');
    search.focus();
  });
  applyIcon(clearSearch, 'x');

  const filterRow = el('div', 'crt-font-filter-row', layer.root);
  layer.root.insertBefore(filterRow, layer.body);
  filterRow.hidden = true;
  const filterButton = button(
    filterRow,
    'crt-font-filter',
    t('font.installedOnlyHint'),
    () => setOnlyInstalled(!onlyInstalled),
  );
  filterButton.setAttribute('aria-pressed', String(onlyInstalled));
  applyTooltip(filterButton, `${t('font.installedOnly')}\n${t('font.installedOnlyHint')}`);
  const filterCheck = el('span', 'crt-font-filter-check', filterButton);
  applyIcon(filterCheck, 'check');
  el('span', 'crt-font-filter-label', filterButton, t('font.installedOnly'));

  const body = layer.body;
  body.classList.add('crt-font-body');
  const list = el('div', 'crt-font-list', body);
  list.id = listId;
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', t('font.title'));

  const empty = el('div', 'crt-font-empty is-hidden', body);
  const emptyText = el('div', 'crt-font-empty-text', empty, t('font.noMatches'));
  const showAll = button(empty, 'crt-font-show-all is-hidden', t('font.showAll'), () => {
    setOnlyInstalled(false);
  });
  showAll.textContent = t('font.showAll');
  const invalid = el('div', 'crt-font-hint is-hidden', body, t('font.customInvalid'));

  let sections: PickerSection[] = [];
  let items: PickerItem[] = [];
  let query = '';
  let activeIndex = -1;
  let statusSections: HTMLElement[] = [];
  let currentMarked = false;

  const customRow = el('button', 'crt-font-item crt-font-custom', list);
  customRow.type = 'button';
  customRow.hidden = true;
  customRow.setAttribute('role', 'option');
  customRow.setAttribute('aria-selected', 'false');
  customRow.id = `${listId}-custom`;
  el('span', 'crt-font-check', customRow);
  const customName = el('span', 'crt-font-name', customRow);
  const customSample = el('span', 'crt-font-sample', customRow, t('font.sample'));
  customRow.addEventListener('mousedown', event => event.preventDefault());
  customRow.addEventListener('click', () => {
    const candidate = customCandidate();
    if (candidate) choose(candidate.stack);
  });

  function choose(stack: string | null): void {
    if (cleaned) return;
    if (!operation.canApply()) {
      cleanup();
      return;
    }
    cleanup();
    restoreTarget(editor, saved);
    editor.focus();
    const applied = applySpanStyle(editor, 'font-family', stack);
    if (applied && stack) rememberRecent(plugin, stack, onlyInstalled);
  }

  function setQuery(value: string): void {
    query = value;
    clearSearch.classList.toggle('is-hidden', value === '');
    applyFilter(true);
  }

  function filterAvailable(): boolean {
    const state = localFonts();
    return state.kind === 'ready' && state.installed.size > 0;
  }

  function updateFilterControl(): void {
    const available = filterAvailable();
    filterRow.hidden = !available;
    filterButton.classList.toggle('is-active', onlyInstalled);
    filterButton.setAttribute('aria-pressed', String(onlyInstalled));
  }

  function setOnlyInstalled(value: boolean): void {
    if (onlyInstalled === value || !filterAvailable()) return;
    onlyInstalled = value;
    if (!plugin.settings.fonts) {
      plugin.settings.fonts = { recent: [], onlyInstalled: value };
    } else {
      plugin.settings.fonts.onlyInstalled = value;
    }
    void plugin.saveSettings();
    activeIndex = -1;
    applyFilter();
    search.focus();
  }

  function addFontItems(
    parent: HTMLElement,
    section: PickerSection,
    fonts: readonly PickerFont[],
  ): void {
    for (const font of fonts) {
      const item = el('button', 'crt-font-item', parent);
      item.type = 'button';
      item.id = `${listId}-item-${++itemCounter}`;
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', 'false');

      const check = el('span', 'crt-font-check', item);
      if (!currentMarked && sameStack(font.stack, current.stack)) {
        currentMarked = true;
        item.classList.add('is-current');
        item.setAttribute('aria-selected', 'true');
        applyIcon(check, 'check');
      }

      const name = el('span', 'crt-font-name', item, font.label);
      if (font.stack) name.style.setProperty('font-family', font.stack);
      const sample = el('span', 'crt-font-sample', item, t('font.sample'));
      if (font.stack) sample.style.setProperty('font-family', font.stack);

      if (isMissing(font.stack)) {
        item.classList.add('is-unavailable');
        applyTooltip(item, `${font.label} — ${t('font.notInstalled')}\n${t('font.notInstalledHint')}`);
      } else {
        applyTooltip(item, font.label);
      }

      item.addEventListener('mousedown', event => event.preventDefault());
      item.addEventListener('mouseenter', () => {
        const entries = visibleEntries();
        const index = entries.indexOf(item);
        if (index >= 0) {
          activeIndex = index;
          highlight(entries);
        }
      });
      item.addEventListener('click', () => choose(font.stack));

      section.items.push({ element: item, font });
      items.push({ element: item, font });
    }
  }

  function addSection(
    title: string,
    fonts: readonly PickerFont[],
    searchTerms: readonly string[],
  ): void {
    if (!fonts.length) return;
    const sectionEl = el('div', 'crt-font-section', list);
    sectionEl.setAttribute('role', 'group');
    const titleId = `${listId}-section-${sections.length}`;
    const titleEl = el('div', 'crt-font-section-title', sectionEl, title);
    titleEl.id = titleId;
    sectionEl.setAttribute('aria-labelledby', titleId);
    const itemsEl = el('div', 'crt-font-section-items', sectionEl);
    itemsEl.setAttribute('role', 'presentation');
    const section: PickerSection = {
      element: sectionEl,
      items: [],
      searchTerms: [title, ...searchTerms].map(term => term.toLowerCase()),
    };
    addFontItems(itemsEl, section, fonts);
    sections.push(section);
  }

  function addStatus(title: string, text: string): void {
    const sectionEl = el('div', 'crt-font-section', list);
    el('div', 'crt-font-section-title', sectionEl, title);
    el('div', 'crt-font-loading', sectionEl, text);
    statusSections.push(sectionEl);
  }

  function recentFonts(): PickerFont[] {
    const seen = new Set<string>();
    const result: PickerFont[] = [];
    for (const stack of recentStacks) {
      if (!stack) continue;
      const option = findFontOption(stack);
      const value = option?.stack ?? stack;
      if (!value) continue;
      const key = normalizeFontStack(value);
      if (!key || key === 'none' || seen.has(key)) continue;
      seen.add(key);
      result.push({
        id: option?.id ?? `font.recent.${key}`,
        label: option ? fontOptionLabel(option) : fontStackLabel(stack),
        stack: value,
        search: searchText(
          option ? fontOptionLabel(option) : fontStackLabel(stack),
          option?.aliases ?? [],
        ),
      });
    }
    return result;
  }

  function noteFonts(): PickerFont[] {
    const result: PickerFont[] = [];
    const taken = new Set<string>();
    for (const font of recentFonts()) {
      if (font.stack) taken.add(normalizeFontStack(font.stack));
    }
    for (const font of localFontsList()) {
      if (font.stack) taken.add(normalizeFontStack(font.stack));
    }
    for (const stack of documentFonts) {
      if (findFontOption(stack)) continue;
      const key = normalizeFontStack(stack);
      if (!key || key === 'none' || taken.has(key)) continue;
      taken.add(key);
      result.push({
        id: `font.note.${key}`,
        label: fontStackLabel(stack),
        stack,
        search: searchText(fontStackLabel(stack)),
      });
    }
    return result;
  }

  function localFontsList(): PickerFont[] {
    const fonts = localFonts();
    if (fonts.kind !== 'ready') return [];
    return fonts.extra.map(name => ({
      id: `font.local.${name.toLowerCase()}`,
      label: name,
      stack: quoteFontFamily(name),
      search: searchText(name),
    }));
  }

  function rebuildSections(): void {
    const scrollTop = body.scrollTop;
    list.replaceChildren();
    sections = [];
    items = [];
    statusSections = [];
    itemCounter = 0;
    currentMarked = false;

    addSection(t('font.recent'), recentFonts(), ['recent']);
    addSection(t('font.inNote'), noteFonts(), ['note', 'заметка']);
    for (const group of FONT_FAMILY_GROUPS) {
      addSection(
        t(group.labelKey),
        group.fonts.map(optionToFont),
        [t(group.labelKey), ...(group.aliases ?? [])],
      );
    }
    addSection(t('font.local'), localFontsList(), ['local', 'локальные', 'системные']);

    const fonts = localFonts();
    if (fonts.kind === 'idle' || fonts.kind === 'pending') {
      addStatus(t('font.local'), t('font.localLoading'));
    }

    list.appendChild(customRow);
    applyFilter();
    body.scrollTop = scrollTop;
  }

  function customCandidate(): { name: string; stack: string } | null {
    const name = query.trim();
    if (!name || !isSafeFontFamily(name) || /[\r\n,]/.test(name)) return null;
    const stack = isGenericFontFamily(name) ? name.toLowerCase() : quoteFontFamily(name);
    return { name, stack };
  }

  function visibleEntries(): HTMLButtonElement[] {
    const entries = items.filter(item => !item.element.hidden).map(item => item.element);
    if (!customRow.hidden) entries.push(customRow);
    return entries;
  }

  function highlight(entries = visibleEntries()): void {
    if (entries.length === 0 || activeIndex < 0) {
      for (const entry of entries) entry.classList.remove('is-active');
      search.removeAttribute('aria-activedescendant');
      return;
    }
    activeIndex = Math.min(activeIndex, entries.length - 1);
    entries.forEach((entry, index) => {
      entry.classList.toggle('is-active', index === activeIndex);
    });
    const active = entries[activeIndex];
    search.setAttribute('aria-activedescendant', active.id);
    active.scrollIntoView?.({ block: 'nearest' });
  }

  function applyFilter(resetActive = false): void {
    const needle = query.trim().toLowerCase();
    const filterActive = onlyInstalled && filterAvailable();
    let visibleItems = 0;
    let baseMatches = 0;

    updateFilterControl();

    for (const section of sections) {
      const titleMatches = needle !== ''
        && section.searchTerms.some(term => term.startsWith(needle));
      let sectionCount = 0;
      for (const item of section.items) {
        const match = needle === ''
          || titleMatches
          || item.font.search.includes(needle);
        if (match) baseMatches += 1;
        const hiddenByFilter = match && filterActive && isMissing(item.font.stack);
        item.element.hidden = !match || hiddenByFilter;
        if (match && !hiddenByFilter) sectionCount += 1;
      }
      section.element.hidden = sectionCount === 0;
      visibleItems += sectionCount;
    }

    for (const section of statusSections) {
      section.hidden = needle !== '';
    }

    const candidate = baseMatches === 0 ? customCandidate() : null;
    customRow.hidden = !candidate;
    if (candidate) {
      customRow.setAttribute('aria-label', t('font.custom', { name: candidate.name }));
      applyTooltip(customRow, `${t('font.custom', { name: candidate.name })}\n${t('font.customHint')}`);
      customName.textContent = t('font.custom', { name: candidate.name });
      customName.style.setProperty('font-family', candidate.stack);
      customSample.style.setProperty('font-family', candidate.stack);
    }

    const invalidQuery = needle !== '' && !candidate && !isSafeFontFamily(query.trim());
    const commaQuery = needle !== '' && !candidate && /,/.test(query);
    invalid.classList.toggle('is-hidden', !(invalidQuery || commaQuery));

    // The query may match fonts that the installed-only filter hid.
    const filteredOut = needle !== ''
      && filterActive
      && baseMatches > 0
      && visibleItems === 0;
    emptyText.textContent = filteredOut ? t('font.noInstalledMatches') : t('font.noMatches');
    showAll.classList.toggle('is-hidden', !filteredOut);
    empty.classList.toggle('is-hidden', visibleItems > 0 || needle === '' || !!candidate);

    if (resetActive) activeIndex = needle !== '' ? 0 : -1;
    highlight();
    layer.place();
  }

  search.addEventListener('input', () => {
    setQuery(search.value);
  });
  search.addEventListener('keydown', event => {
    const entries = visibleEntries();
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!entries.length) return;
      if (activeIndex < 0) {
        activeIndex = event.key === 'ArrowDown' ? 0 : entries.length - 1;
      } else {
        const step = event.key === 'ArrowDown' ? 1 : -1;
        activeIndex = (activeIndex + step + entries.length) % entries.length;
      }
      highlight(entries);
      return;
    }
    if (event.key === 'Home' || event.key === 'End') {
      if (!entries.length) return;
      event.preventDefault();
      activeIndex = event.key === 'Home' ? 0 : entries.length - 1;
      highlight(entries);
      return;
    }
    if (event.key === 'Enter') {
      if (!entries.length) return;
      event.preventDefault();
      entries[activeIndex]?.click();
    }
  });

  cleanup = (): void => {
    if (cleaned) return;
    cleaned = true;
    layer.close();
  };
  activeCleanup = cleanup;
  activeAnchor = anchor;

  offLocal = onLocalFonts(() => {
    rebuildSections();
  });

  rebuildSections();
  loadLocalFonts(anchor.ownerDocument.defaultView ?? window);

  try {
    search.focus({ preventScroll: true });
  } catch {
    search.focus();
  }
  layer.place();
}

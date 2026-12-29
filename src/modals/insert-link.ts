import { Notice, prepareFuzzySearch } from 'obsidian';
import type { App, TFile } from 'obsidian';
import { t, type I18nKey } from '../i18n';
import { el } from '../utils/dom';
import { PluginModal } from './lifecycle';

interface InsertLinkOptions {
  activeFile: TFile | null;
  text: string;
  onSubmit(link: string): void;
}

let nextId = 0;

export class InsertLinkModal extends PluginModal {
  private readonly id = `crt-insert-link-${++nextId}`;
  private mode: 'note' | 'url' = 'note';
  private files: TFile[] = [];
  private matches: TFile[] = [];
  private selectedFile: TFile | null = null;
  private textInput!: HTMLInputElement;
  private searchInput!: HTMLInputElement;
  private urlInput!: HTMLInputElement;
  private headingSelect!: HTMLSelectElement;
  private formatSelect!: HTMLSelectElement;
  private list!: HTMLElement;
  private submitButton!: HTMLButtonElement;
  private opened = false;
  private clipboardRequested = false;
  private urlEdited = false;

  constructor(app: App, private readonly options: InsertLinkOptions) {
    super(app);
  }

  onOpen(): void {
    this.opened = true;
    this.modalEl.addClass('crt-insert-link-modal');
    this.titleEl.setText(t('insertLink.title'));
    this.contentEl.replaceChildren();
    this.files = this.app.vault.getMarkdownFiles().sort((a, b) => a.path.localeCompare(b.path));

    this.textInput = this.field(this.contentEl, 'input', 'text', 'insertLink.text');
    this.textInput.type = 'text';
    this.textInput.value = this.options.text;

    const modes = el('div', 'crt-insert-link-modes', this.contentEl);
    modes.setAttribute('role', 'group');
    modes.setAttribute('aria-label', t('insertLink.destination'));
    const noteButton = el('button', 'crt-modal-button', modes, t('insertLink.note'));
    const urlButton = el('button', 'crt-modal-button', modes, t('insertLink.web'));
    noteButton.type = urlButton.type = 'button';
    const notePanel = el('div', 'crt-insert-link-panel', this.contentEl);
    const urlPanel = el('div', 'crt-insert-link-panel', this.contentEl);

    this.searchInput = this.field(notePanel, 'input', 'search', 'insertLink.search');
    this.searchInput.type = 'search';
    this.searchInput.autocomplete = 'off';
    this.searchInput.setAttribute('role', 'combobox');
    this.searchInput.setAttribute('aria-autocomplete', 'list');
    this.searchInput.setAttribute('aria-expanded', 'true');
    this.searchInput.setAttribute('aria-controls', `${this.id}-list`);
    this.list = el('div', 'crt-insert-link-list', notePanel);
    this.list.id = `${this.id}-list`;
    this.list.tabIndex = 0;
    this.list.setAttribute('role', 'listbox');
    this.list.setAttribute('aria-label', t('insertLink.note'));
    this.headingSelect = this.field(notePanel, 'select', 'heading', 'insertLink.heading');
    this.formatSelect = this.field(notePanel, 'select', 'format', 'insertLink.format');
    el('option', '', this.formatSelect, t('insertLink.wiki')).value = 'wiki';
    el('option', '', this.formatSelect, t('insertLink.markdown')).value = 'markdown';

    this.urlInput = this.field(urlPanel, 'input', 'url', 'insertLink.url');
    this.urlInput.type = 'url';
    this.urlInput.addEventListener('input', () => {
      this.urlEdited = true;
      this.updateSubmit();
    });

    const actions = el('div', 'crt-modal-actions', this.contentEl);
    const cancel = el('button', 'crt-modal-button', actions, t('common.cancel'));
    cancel.type = 'button';
    cancel.addEventListener('click', () => this.close());
    this.submitButton = el('button', 'crt-modal-button mod-cta', actions, t('insertLink.insert'));
    this.submitButton.type = 'button';
    this.submitButton.addEventListener('click', () => this.submit());

    const setMode = (mode: 'note' | 'url', focus = true): void => {
      this.mode = mode;
      noteButton.setAttribute('aria-pressed', String(mode === 'note'));
      urlButton.setAttribute('aria-pressed', String(mode === 'url'));
      notePanel.hidden = mode !== 'note';
      urlPanel.hidden = mode !== 'url';
      this.updateSubmit();
      if (focus) (mode === 'note' ? this.searchInput : this.urlInput).focus();
      if (mode === 'url') void this.fillClipboardUrl();
    };
    noteButton.addEventListener('click', () => setMode('note'));
    urlButton.addEventListener('click', () => setMode('url'));
    this.searchInput.addEventListener('input', () => this.filterFiles());
    this.searchInput.addEventListener('keydown', event => this.navigate(event));
    this.list.addEventListener('keydown', event => this.navigate(event));
    // Keep native select/button keyboard behavior, including Enter on Cancel.
    this.contentEl.onkeydown = event => {
      if (event.isComposing || event.key !== 'Enter') return;
      const tag = (event.target as HTMLElement).tagName;
      if (tag === 'SELECT') {
        event.stopPropagation();
        return;
      }
      if (tag === 'BUTTON') return;
      event.preventDefault();
      event.stopPropagation();
      this.submit();
    };
    this.filterFiles();
    setMode('note', false);
    this.defer(() => (this.options.text ? this.searchInput : this.textInput).focus());
  }

  private field<K extends 'input' | 'select'>(
    parent: HTMLElement, tag: K, name: string, labelKey: I18nKey,
  ): HTMLElementTagNameMap[K] {
    const wrapper = el('div', 'crt-insert-link-field', parent);
    const label = el('label', '', wrapper, t(labelKey));
    const control = el(tag, '', wrapper);
    control.id = `${this.id}-${name}`;
    label.htmlFor = control.id;
    return control;
  }

  private filterFiles(): void {
    const query = this.searchInput.value.trim();
    if (query) {
      const search = prepareFuzzySearch(query);
      this.matches = this.files.flatMap(file => {
        const result = search(file.path);
        return result ? [{ file, score: result.score }] : [];
      }).sort((a, b) => b.score - a.score || a.file.path.localeCompare(b.file.path))
        .slice(0, 50).map(result => result.file);
    } else {
      const current = this.options.activeFile;
      this.matches = (current && this.files.includes(current)
        ? [current, ...this.files.filter(file => file !== current)]
        : this.files).slice(0, 50);
    }
    this.list.replaceChildren();
    this.list.scrollTop = 0;
    for (const [index, file] of this.matches.entries()) {
      const row = el('div', 'crt-insert-link-item', this.list);
      row.id = `${this.id}-option-${index}`;
      row.setAttribute('role', 'option');
      row.title = file.path;
      const name = el('div', 'crt-insert-link-name', row, file.basename);
      if (file === this.options.activeFile) {
        el('span', 'crt-insert-link-current', name, t('insertLink.current'));
      }
      el('div', 'crt-insert-link-folder', row, file.parent?.path ?? '/');
      row.addEventListener('click', () => {
        this.selectFile(file);
        this.list.focus();
      });
    }
    if (!this.matches.length) el('div', 'crt-picker-empty', this.list, t('insertLink.noMatches'));
    this.selectFile(this.matches[0] ?? null);
  }

  private selectFile(file: TFile | null): void {
    const previous = this.selectedFile;
    this.selectedFile = file;
    for (const [index, row] of Array.from(this.list.children).entries()) {
      const selected = !!file && this.matches[index] === file;
      row.classList.toggle('is-selected', selected);
      if (row.getAttribute('role') === 'option') row.setAttribute('aria-selected', String(selected));
    }
    const index = file ? this.matches.indexOf(file) : -1;
    for (const control of [this.searchInput, this.list]) {
      if (index >= 0) control.setAttribute('aria-activedescendant', `${this.id}-option-${index}`);
      else control.removeAttribute('aria-activedescendant');
    }
    if (previous !== file || !this.headingSelect.options.length) {
      this.headingSelect.replaceChildren();
      el('option', '', this.headingSelect, t('insertLink.wholeFile')).value = '';
      const headings = file ? this.app.metadataCache.getFileCache(file)?.headings ?? [] : [];
      for (const heading of headings) {
        el('option', '', this.headingSelect, '— '.repeat(Math.max(0, heading.level - 1)) + heading.heading)
          .value = heading.heading;
      }
      this.headingSelect.disabled = !headings.length;
      if (!headings.length) {
        const empty = el('option', '', this.headingSelect, t('insertLink.noHeadings'));
        empty.value = '';
        empty.selected = true;
      }
    }
    this.updateSubmit();
  }

  private navigate(event: KeyboardEvent): void {
    if (event.isComposing || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
    event.preventDefault();
    event.stopPropagation();
    if (!this.matches.length) return;
    const index = this.selectedFile ? this.matches.indexOf(this.selectedFile) : 0;
    const next = Math.max(0, Math.min(this.matches.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)));
    this.selectFile(this.matches[next]);
    this.list.children[next]?.scrollIntoView({ block: 'nearest' });
  }

  private updateSubmit(): void {
    this.submitButton.disabled = this.mode === 'note' ? !this.selectedFile : !this.urlInput.value.trim();
  }

  private async fillClipboardUrl(): Promise<void> {
    if (this.clipboardRequested) return;
    this.clipboardRequested = true;
    try {
      const win = this.modalEl.ownerDocument.defaultView ?? window;
      const value = (await win.navigator.clipboard.readText()).trim();
      if (!this.opened || this.urlEdited || this.urlInput.value || !/^https?:\/\//i.test(value)) return;
      const url = new URL(value);
      if (!url.hostname) return;
      this.urlInput.value = value;
      this.updateSubmit();
    } catch {
      // Clipboard access is optional; the address can always be entered manually.
    }
  }

  private submit(): void {
    if (!this.opened || this.submitButton.disabled) return;
    const text = this.textInput.value;
    let link: string;
    if (this.mode === 'url') {
      const url = this.urlInput.value.trim();
      link = `[${text || url}](${url})`;
    } else {
      const file = this.selectedFile;
      if (!file) return;
      if (this.app.vault.getFileByPath(file.path) !== file) {
        new Notice(t('insertLink.fileUnavailable'));
        return;
      }
      const heading = this.headingSelect.value;
      if (this.formatSelect.value === 'wiki') {
        const sourcePath = this.options.activeFile?.path ?? '';
        const target = file === this.options.activeFile && heading
          ? '' : this.app.metadataCache.fileToLinktext(file, sourcePath);
        const subpath = heading ? `#${heading}` : '';
        link = `[[${target}${subpath}${text ? `|${text}` : ''}]]`;
      } else {
        const subpath = heading ? `#${encodeURIComponent(heading)}` : '';
        link = `[${text || heading || file.basename}](${encodeURI(file.path)}${subpath})`;
      }
    }
    this.close();
    this.options.onSubmit(link);
  }

  onClose(): void {
    this.opened = false;
    this.contentEl.onkeydown = null;
    this.contentEl.replaceChildren();
  }
}

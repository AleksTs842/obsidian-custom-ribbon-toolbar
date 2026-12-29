import { Notice, prepareFuzzySearch } from 'obsidian';
import type { App, TFile } from 'obsidian';
import { t, type I18nKey } from '../i18n';
import { el } from '../utils/dom';
import type { ParsedLink } from '../utils/link-at-cursor';
import { replaceMarkdownDestination, replaceMarkdownLabel } from '../utils/link-parser';
import { PluginModal } from './lifecycle';

interface InsertLinkOptions {
  activeFile: TFile | null;
  text: string;
  initialLink?: ParsedLink;
  onSubmit(link: string): void;
}

type LinkFormat = 'wiki' | 'markdown';

interface LinkFormSnapshot {
  mode: 'note' | 'url';
  text: string;
  url: string;
  filePath: string | null;
  heading: string;
  format: LinkFormat;
  unresolvedTarget: string | null;
}

function replaceWikiAlias(link: ParsedLink, alias: string): string {
  if (!link.raw.startsWith('[[') || !link.raw.endsWith(']]')) return link.raw;
  const content = link.raw.slice(2, -2);
  let base: string;
  if (link.inTable) {
    const bar = content.indexOf('|');
    base = bar >= 0 ? content.slice(0, bar) : content;
    if (base.endsWith('\\')) base = base.slice(0, -1);
  } else {
    let bar = -1;
    for (let index = 0; index < content.length; index += 1) {
      if (content[index] === '\\') {
        index += 1;
        continue;
      }
      if (content[index] === '|') {
        bar = index;
        break;
      }
    }
    base = bar >= 0 ? content.slice(0, bar) : content;
  }
  if (!alias) return `[[${base}]]`;
  return `[[${base}${link.inTable ? '\\|' : '|'}${alias}]]`;
}

let nextId = 0;

function resolveRelativeNotePath(sourcePath: string, target: string): string | null {
  const normalizedTarget = target.replace(/\\/gu, '/');
  if (!normalizedTarget.startsWith('./') && !normalizedTarget.startsWith('../')) return null;
  const sourceParts = sourcePath.replace(/\\/gu, '/').split('/');
  sourceParts.pop();
  const parts = sourceParts.filter(part => part && part !== '.');
  for (const part of normalizedTarget.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (!parts.length) return null;
      parts.pop();
      continue;
    }
    parts.push(part);
  }
  return parts.join('/');
}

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
  private noteButton!: HTMLButtonElement;
  private urlButton!: HTMLButtonElement;
  private notePanel!: HTMLDivElement;
  private urlPanel!: HTMLDivElement;
  private list!: HTMLElement;
  private submitButton!: HTMLButtonElement;
  private opened = false;
  private clipboardRequested = false;
  private urlEdited = false;
  private unresolvedTarget: string | null = null;
  private missingHeading: string | null = null;
  private destinationNotice!: HTMLDivElement;
  private initialState: LinkFormSnapshot | null = null;

  constructor(app: App, private readonly options: InsertLinkOptions) {
    super(app);
  }

  private get isEditing(): boolean {
    return this.options.initialLink !== undefined;
  }

  onOpen(): void {
    this.opened = true;
    this.unresolvedTarget = null;
    this.missingHeading = null;
    this.initialState = null;
    this.modalEl.addClass('crt-insert-link-modal');
    this.titleEl.setText(t(this.isEditing ? 'insertLink.editTitle' : 'insertLink.title'));
    this.contentEl.replaceChildren();
    this.files = this.app.vault.getMarkdownFiles().sort((a, b) => a.path.localeCompare(b.path));

    this.textInput = this.field(this.contentEl, 'input', 'text', 'insertLink.text');
    this.textInput.type = 'text';
    this.textInput.value = this.options.initialLink?.text ?? this.options.text;

    const modes = el('div', 'crt-insert-link-modes', this.contentEl);
    modes.setAttribute('role', 'group');
    modes.setAttribute('aria-label', t('insertLink.destination'));
    this.noteButton = el('button', 'crt-modal-button', modes, t('insertLink.note'));
    this.urlButton = el('button', 'crt-modal-button', modes, t('insertLink.web'));
    this.noteButton.type = this.urlButton.type = 'button';
    this.notePanel = el('div', 'crt-insert-link-panel', this.contentEl);
    this.urlPanel = el('div', 'crt-insert-link-panel', this.contentEl);

    this.searchInput = this.field(this.notePanel, 'input', 'search', 'insertLink.search');
    this.searchInput.type = 'search';
    this.searchInput.autocomplete = 'off';
    this.searchInput.setAttribute('role', 'combobox');
    this.searchInput.setAttribute('aria-autocomplete', 'list');
    this.searchInput.setAttribute('aria-expanded', 'true');
    this.searchInput.setAttribute('aria-controls', `${this.id}-list`);
    this.list = el('div', 'crt-insert-link-list', this.notePanel);
    this.list.id = `${this.id}-list`;
    this.list.tabIndex = 0;
    this.list.setAttribute('role', 'listbox');
    this.list.setAttribute('aria-label', t('insertLink.note'));
    this.destinationNotice = el('div', 'crt-insert-link-notice', this.notePanel);
    this.destinationNotice.setAttribute('role', 'status');
    this.destinationNotice.hidden = true;
    this.headingSelect = this.field(this.notePanel, 'select', 'heading', 'insertLink.heading');
    this.headingSelect.addEventListener('change', () => {
      if (this.missingHeading !== null && this.headingSelect.value !== this.missingHeading) {
        this.missingHeading = null;
        this.updateDestinationNotice();
      }
    });
    this.formatSelect = this.field(this.notePanel, 'select', 'format', 'insertLink.format');
    el('option', '', this.formatSelect, t('insertLink.wiki')).value = 'wiki';
    el('option', '', this.formatSelect, t('insertLink.markdown')).value = 'markdown';
    this.formatSelect.addEventListener('change', () => this.updateSubmit());

    this.urlInput = this.field(this.urlPanel, 'input', 'url', 'insertLink.url');
    this.urlInput.type = 'url';
    this.urlInput.addEventListener('input', () => {
      this.urlEdited = true;
      this.updateSubmit();
    });

    const actions = el('div', 'crt-modal-actions', this.contentEl);
    const cancel = el('button', 'crt-modal-button', actions, t('common.cancel'));
    cancel.type = 'button';
    cancel.addEventListener('click', () => this.close());
    this.submitButton = el(
      'button',
      'crt-modal-button mod-cta',
      actions,
      t(this.isEditing ? 'common.save' : 'insertLink.insert'),
    );
    this.submitButton.type = 'button';
    this.submitButton.addEventListener('click', () => this.submit());

    this.noteButton.addEventListener('click', () => this.setMode('note'));
    this.urlButton.addEventListener('click', () => this.setMode('url'));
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
    if (this.options.initialLink) {
      this.initializeEditing(this.options.initialLink);
      this.initialState = this.readFormState();
    } else {
      this.filterFiles();
      this.setMode('note', false);
      this.defer(() => (this.options.text ? this.searchInput : this.textInput).focus());
    }
  }

  private initializeEditing(link: ParsedLink): void {
    this.textInput.value = link.text;
    if (link.kind === 'external' || link.kind === 'autolink') {
      this.urlInput.value = link.target;
      this.setMode('url', false);
      this.defer(() => this.urlInput.focus());
      return;
    }
    this.setMode('note', false);
    this.formatSelect.value = link.kind === 'wiki' ? 'wiki' : 'markdown';
    const file = this.resolveInitialFile(link);
    if (file) {
      this.filterFiles(file);
      if (link.heading) {
        const hasHeading = Array.from(this.headingSelect.options)
          .some(option => option.value === link.heading);
        if (hasHeading) {
          this.headingSelect.value = link.heading;
        } else {
          this.missingHeading = link.heading;
          const option = el('option', '', this.headingSelect, link.heading);
          option.value = link.heading;
          option.selected = true;
          this.headingSelect.value = link.heading;
          this.headingSelect.disabled = false;
          this.updateDestinationNotice();
        }
      }
    } else {
      if (link.target) {
        this.unresolvedTarget = link.target;
        this.searchInput.value = link.target;
      }
      this.filterFiles();
    }
    this.defer(() => this.searchInput.focus());
  }

  private setMode(mode: 'note' | 'url', focus = true): void {
    this.mode = mode;
    this.noteButton.setAttribute('aria-pressed', String(mode === 'note'));
    this.urlButton.setAttribute('aria-pressed', String(mode === 'url'));
    this.notePanel.hidden = mode !== 'note';
    this.urlPanel.hidden = mode !== 'url';
    this.updateSubmit();
    if (focus) (mode === 'note' ? this.searchInput : this.urlInput).focus();
    if (mode === 'url' && !this.isEditing) void this.fillClipboardUrl();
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

  private filterFiles(preferredFile?: TFile | null): void {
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
    if (preferredFile) {
      this.matches = [preferredFile, ...this.matches.filter(file => file !== preferredFile)].slice(0, 50);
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
        this.selectFile(file, true);
        this.list.focus();
      });
    }
    if (!this.matches.length) el('div', 'crt-picker-empty', this.list, t('insertLink.noMatches'));
    if (preferredFile) {
      this.selectFile(preferredFile);
    } else if (this.unresolvedTarget === null) {
      this.selectFile(this.matches[0] ?? null);
    } else {
      this.selectFile(null);
    }
  }

  private selectFile(file: TFile | null, explicit = false): void {
    const previous = this.selectedFile;
    this.selectedFile = file;
    if (explicit && file) this.unresolvedTarget = null;
    if (previous !== file) this.missingHeading = null;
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
    this.updateDestinationNotice();
    this.updateSubmit();
  }

  private updateDestinationNotice(): void {
    let message = '';
    if (this.unresolvedTarget !== null) {
      message = t('insertLink.unresolvedTarget', { target: this.unresolvedTarget });
    } else if (this.missingHeading !== null) {
      message = t('insertLink.missingHeading', { heading: this.missingHeading });
    }
    this.destinationNotice.textContent = message;
    this.destinationNotice.hidden = !message;
  }

  private navigate(event: KeyboardEvent): void {
    if (event.isComposing || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
    event.preventDefault();
    event.stopPropagation();
    if (!this.matches.length) return;
    const index = this.selectedFile ? this.matches.indexOf(this.selectedFile) : 0;
    const next = Math.max(0, Math.min(this.matches.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)));
    this.selectFile(this.matches[next], true);
    this.list.children[next]?.scrollIntoView({ block: 'nearest' });
  }

  private updateSubmit(): void {
    if (this.mode === 'url') {
      this.submitButton.disabled = !this.urlInput.value.trim();
      return;
    }
    const canUseSelectedFile = this.selectedFile !== null;
    const canKeepUnresolved = this.unresolvedTarget !== null
      && this.mode === 'note'
      && this.searchInput.value.trim() === this.unresolvedTarget.trim()
      && (!this.initialState
        || (this.formatSelect.value === 'wiki' ? 'wiki' : 'markdown') === this.initialState.format);
    this.submitButton.disabled = !canUseSelectedFile && !canKeepUnresolved;
  }

  private resolveKnownFile(path: string): TFile | null {
    if (!path) return null;
    const candidates = [path];
    if (!/\.md$/iu.test(path)) candidates.push(`${path}.md`);
    for (const candidate of candidates) {
      const file = this.app.vault.getFileByPath(candidate);
      if (file && this.files.includes(file)) return file;
    }
    return null;
  }

  private resolveInitialFile(link: ParsedLink): TFile | null {
    if (link.kind === 'external' || link.kind === 'autolink') return null;
    const sourcePath = this.options.activeFile?.path ?? '';
    if (!link.target) {
      if (
        link.heading
        && this.options.activeFile
        && this.files.includes(this.options.activeFile)
      ) {
        return this.options.activeFile;
      }
      return null;
    }

    if (link.kind === 'wiki') {
      const file = this.app.metadataCache.getFirstLinkpathDest(link.target, sourcePath);
      return file && this.files.includes(file) ? file : null;
    }

    const normalizedTarget = link.target.replace(/\\/gu, '/');
    if (normalizedTarget.startsWith('./') || normalizedTarget.startsWith('../')) {
      const relativePath = resolveRelativeNotePath(sourcePath, normalizedTarget);
      return relativePath ? this.resolveKnownFile(relativePath) : null;
    }

    const candidates = [normalizedTarget];
    if (!/\.md$/iu.test(normalizedTarget)) candidates.push(`${normalizedTarget}.md`);
    for (const candidate of candidates) {
      const file = this.app.metadataCache.getFirstLinkpathDest(candidate, sourcePath);
      if (file && this.files.includes(file)) return file;
    }
    return this.resolveKnownFile(normalizedTarget.replace(/^\/+/u, ''));
  }

  private async fillClipboardUrl(): Promise<void> {
    if (this.isEditing) return;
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

  private readFormState(): LinkFormSnapshot {
    return {
      mode: this.mode,
      text: this.textInput.value,
      url: this.urlInput.value,
      filePath: this.selectedFile?.path ?? null,
      heading: this.headingSelect.value,
      format: this.formatSelect.value === 'wiki' ? 'wiki' : 'markdown',
      unresolvedTarget: this.unresolvedTarget,
    };
  }

  private isUnchanged(): boolean {
    const initial = this.initialState;
    if (!initial) return true;
    const current = this.readFormState();
    return current.mode === initial.mode
      && current.text === initial.text
      && current.url === initial.url
      && current.filePath === initial.filePath
      && current.heading === initial.heading
      && current.format === initial.format
      && current.unresolvedTarget === initial.unresolvedTarget;
  }

  private isDestinationUnchanged(): boolean {
    const initial = this.initialState;
    if (!initial) return false;
    const current = this.readFormState();
    return current.mode === initial.mode
      && current.url === initial.url
      && current.filePath === initial.filePath
      && current.heading === initial.heading
      && current.format === initial.format
      && current.unresolvedTarget === initial.unresolvedTarget;
  }

  private buildLinkWithTitle(link: ParsedLink): string | null {
    const generated = this.buildLink();
    if (generated === null) return null;
    const titleRaw = link.markdown?.titleRaw;
    if (
      !titleRaw
      || !generated.startsWith('[')
      || generated.startsWith('[[')
      || !generated.endsWith(')')
    ) {
      return generated;
    }
    return generated.slice(0, -1) + titleRaw + ')';
  }

  private buildEditedLink(link: ParsedLink): string | null {
    if (this.isUnchanged()) return link.raw;
    const current = this.readFormState();
    const destinationUnchanged = this.isDestinationUnchanged();
    const markdown = link.markdown;

    if (link.kind === 'wiki') {
      if (destinationUnchanged) return replaceWikiAlias(link, current.text);
      return this.buildLinkWithTitle(link);
    }

    if (link.kind === 'autolink') {
      if (current.mode === 'url') {
        const url = current.url.trim();
        if (!current.text) return `<${url}>`;
        return this.buildExternalLink(current.text, url);
      }
      return this.buildLinkWithTitle(link);
    }

    if (markdown) {
      if (current.mode === 'url') {
        if (destinationUnchanged) {
          return replaceMarkdownLabel(link.raw, markdown.labelFrom, markdown.labelTo, current.text);
        }
        const url = current.url.trim();
        let updated = replaceMarkdownDestination(
          link.raw,
          markdown.destinationFrom,
          markdown.destinationTo,
          url,
        );
        if (current.text !== link.text) {
          updated = replaceMarkdownLabel(updated, markdown.labelFrom, markdown.labelTo, current.text);
        }
        return updated;
      }
      if (
        link.kind === 'markdown-internal'
        && current.mode === 'note'
        && current.format === 'markdown'
        && destinationUnchanged
      ) {
        return replaceMarkdownLabel(link.raw, markdown.labelFrom, markdown.labelTo, current.text);
      }
    }

    return this.buildLinkWithTitle(link);
  }

  private buildLink(): string | null {
    const text = this.textInput.value;
    if (this.mode === 'url') {
      const url = this.urlInput.value.trim();
      return this.buildExternalLink(text, url);
    }
    const file = this.selectedFile;
    if (!file) return null;
    if (this.app.vault.getFileByPath(file.path) !== file) {
      new Notice(t('insertLink.fileUnavailable'));
      return null;
    }
    const heading = this.headingSelect.value;
    if (this.formatSelect.value === 'wiki') {
      const sourcePath = this.options.activeFile?.path ?? '';
      const target = file === this.options.activeFile && heading
        ? '' : this.app.metadataCache.fileToLinktext(file, sourcePath);
      return this.buildWikiLink(text, target, heading);
    }
    return this.buildInternalLink(text, file, heading);
  }

  private buildExternalLink(text: string, url: string): string {
    return `[${text || url}](${url})`;
  }

  private buildInternalLink(text: string, file: TFile, heading: string): string {
    const subpath = heading ? `#${encodeURIComponent(heading)}` : '';
    const destination = `${encodeURI(file.path)}${subpath}`;
    return this.buildMarkdownLink(text || heading || file.basename, destination);
  }

  private buildWikiLink(text: string, target: string, heading: string): string {
    const subpath = heading ? `#${heading}` : '';
    return `[[${target}${subpath}${text ? `|${text}` : ''}]]`;
  }

  private buildMarkdownLink(text: string, destination: string): string {
    return `[${text}](${destination})`;
  }

  private submit(): void {
    if (!this.opened || this.submitButton.disabled) return;
    const initialLink = this.options.initialLink;
    const link = initialLink ? this.buildEditedLink(initialLink) : this.buildLink();
    if (link === null) return;
    this.close();
    this.options.onSubmit(link);
  }

  onClose(): void {
    this.opened = false;
    this.contentEl.onkeydown = null;
    this.contentEl.replaceChildren();
  }
}

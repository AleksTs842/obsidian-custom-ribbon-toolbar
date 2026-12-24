import { PluginModal } from '../modals/lifecycle';
import type { App, Command } from 'obsidian';
import { t } from '../i18n';
import { listCommands } from '../utils/commands';
import { applyIcon, applyTooltip, el, clear } from '../utils/dom';

export interface CommandPickerOptions {
  onSelect(command: Command): void;
}

export class CommandPickerModal extends PluginModal {
  private readonly options: CommandPickerOptions;
  private query = '';
  private listEl: HTMLElement | null = null;
  private emptyEl: HTMLElement | null = null;
  private firstMatch: Command | null = null;
  private allCommands: Command[] = [];

  constructor(app: App, options: CommandPickerOptions) {
    super(app);
    this.options = options;
  }

  onOpen(): void {
    this.modalEl.addClass('crt-picker-modal');
    this.titleEl.setText(t('picker.commandTitle'));
    this.contentEl.replaceChildren();
    this.allCommands = listCommands(this.app, true)
      .filter(command => !command.mobileOnly)
      .sort((a, b) => a.name.localeCompare(b.name));

    const search = el('input', 'crt-picker-search', this.contentEl);
    search.type = 'search';
    search.placeholder = t('picker.commandSearch');
    search.setAttribute('aria-label', t('picker.commandSearch'));
    search.addEventListener('input', () => {
      this.query = search.value.trim().toLowerCase();
      this.renderList();
    });
    search.addEventListener('keydown', event => {
      if (event.key === 'Enter' && this.firstMatch) {
        event.preventDefault();
        this.choose(this.firstMatch);
      }
    });

    this.listEl = el('div', 'crt-picker-list', this.contentEl);
    this.emptyEl = el('div', 'crt-picker-empty', this.contentEl, t('picker.commandEmpty'));
    this.emptyEl.addClass('is-hidden');
    this.renderList();
    this.defer(() => search.focus());
  }

  onClose(): void {
    this.contentEl.replaceChildren();
  }

  private commands(): Command[] {
    return this.allCommands;
  }

  private renderList(): void {
    if (!this.listEl || !this.emptyEl) return;
    clear(this.listEl);
    const query = this.query;
    const commands = this.commands().filter(command => {
      if (!query) return true;
      return command.name.toLowerCase().includes(query)
        || command.id.toLowerCase().includes(query);
    });

    this.firstMatch = commands[0] ?? null;
    const limit = 300;
    for (const command of commands.slice(0, limit)) {
      const row = el('button', 'crt-picker-item', this.listEl);
      row.type = 'button';
      const icon = el('span', 'crt-picker-item-icon', row);
      applyIcon(icon, command.icon ?? 'command');
      const text = el('span', 'crt-picker-item-text', row);
      el('span', 'crt-picker-item-name', text, command.name);
      el('span', 'crt-picker-item-id', text, command.id);
      applyTooltip(row, `${command.name}\n${command.id}`);
      row.addEventListener('click', () => this.choose(command));
    }

    this.emptyEl.classList.toggle('is-hidden', commands.length > 0);
    if (commands.length > limit) {
      el('div', 'crt-picker-note', this.listEl, `${limit} / ${commands.length}`);
    }
  }

  private choose(command: Command): void {
    this.options.onSelect(command);
    this.close();
  }
}

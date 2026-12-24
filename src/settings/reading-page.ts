import { Notice, Setting } from 'obsidian';
import type { Command, TFile } from 'obsidian';
import type { ButtonConfig, PluginHost } from '../types';
import { t } from '../i18n';
import { CommandPickerModal } from '../pickers/command';
import { BuiltinPickerModal } from '../pickers/builtin';
import { FilePickerModal, FolderPickerModal } from '../pickers/file';
import { MenuEditorModal } from '../modals/menu-editor';
import { HintModal } from '../modals/hint';
import type { BuiltinAction } from '../actions/builtin';
import { resolveDefaultButtonDescription } from '../bar/button';
import { applyIcon, applyTooltip, el } from '../utils/dom';
import {
  isNoteExcluded,
  listExcludedNotes,
  normalizeExcludedFolder,
  setNoteExclusion,
  waitForMetadata,
} from '../utils/reading-exclusions';
import { renderButtonRow } from './button-row';
import { renderReadingBarPreview } from './preview';
import { LocalizedSettingsPage } from './localized-page';
import {
  addReadingBuiltinButton,
  addReadingCommandButton,
  addReadingMenuButton,
  changeButtonBuiltin,
  changeButtonCommand,
  deleteReadingButton,
  moveReadingButtonBy,
  moveReadingButtonToIndex,
  removeButtonsFromRibbon,
} from './mutations';

function isAfter(event: DragEvent, element: HTMLElement): boolean {
  const rect = element.getBoundingClientRect();
  return event.clientY > rect.top + rect.height / 2;
}

export class ReadingSettingsPage extends LocalizedSettingsPage {
  private readonly plugin: PluginHost;
  private dragId: string | null = null;
  private previewOpen = false;
  private previewBody: HTMLElement | null = null;
  private exclusionsOpen = false;

  constructor(plugin: PluginHost) {
    super(plugin.unloadSignal);
    this.plugin = plugin;
  }

  display(): void {
    this.beginDisplay('settings.readingPage');
    this.containerEl.empty();
    this.containerEl.addClass('crt-reading-page');
    this.previewBody = null;

    new Setting(this.containerEl)
      .setName(t('settings.readingBar'))
      .setDesc(t('settings.readingBarDesc'))
      .addDropdown(dropdown => {
        dropdown.addOption('compact', t('settings.readingCompact'));
        dropdown.addOption('hidden', t('settings.readingHidden'));
        dropdown.setValue(this.plugin.settings.reading.mode);
        dropdown.onChange(async value => {
          this.plugin.settings.reading.mode = value === 'hidden' ? 'hidden' : 'compact';
          await this.plugin.saveSettings();
          this.plugin.refreshBars();
          this.refreshPreview();
        });
      });

    new Setting(this.containerEl)
      .setName(t('settings.readingAlign'))
      .setDesc(t('settings.readingAlignDesc'))
      .addDropdown(dropdown => {
        dropdown.addOption('left', t('settings.readingAlignLeft'));
        dropdown.addOption('center', t('settings.readingAlignCenter'));
        dropdown.addOption('right', t('settings.readingAlignRight'));
        dropdown.setValue(this.plugin.settings.reading.align);
        dropdown.onChange(async value => {
          this.plugin.settings.reading.align = value === 'center' || value === 'right' ? value : 'left';
          await this.plugin.saveSettings();
          this.plugin.refreshBars();
          this.refreshPreview();
        });
      });

    this.renderExclusions();
    this.renderPreview();

    const header = new Setting(this.containerEl)
      .setName(t('settings.readingButtons'))
      .setHeading();
    header.settingEl.classList.add('crt-reading-buttons-header');

    const addActions = el('div', 'crt-reading-add-actions', this.containerEl);
    const addCommand = el('button', 'crt-commands-button', addActions, t('settings.addCommand'));
    addCommand.type = 'button';
    addCommand.addEventListener('click', () => this.addCommand());
    const addBuiltin = el('button', 'crt-commands-button', addActions, t('settings.addBuiltin'));
    addBuiltin.type = 'button';
    addBuiltin.addEventListener('click', () => this.addBuiltin());
    const addMenu = el('button', 'crt-commands-button', addActions, t('settings.addMenu'));
    addMenu.type = 'button';
    addMenu.addEventListener('click', () => this.addMenu());

    const list = el('div', 'crt-command-list crt-reading-list', this.containerEl);
    const buttons = this.plugin.settings.reading.buttons;
    if (!buttons.length) {
      el('div', 'crt-commands-empty', list, t('settings.readingEmpty'));
    }
    buttons.forEach((config, index) => this.renderButton(list, config, index));

    this.attachListDrop(list);
  }

  hide(): void {
    this.dragId = null;
    this.previewBody = null;
  }

  private renderExclusions(): void {
    const section = el('div', 'crt-reading-exclusions', this.containerEl);
    const header = new Setting(section)
      .setName(t('settings.readingExclusions'))
      .setHeading();
    header.settingEl.classList.add('crt-reading-buttons-header');
    el('div', 'crt-hint-desc', section, t('settings.readingExclusionsDesc'));

    const actions = el('div', 'crt-reading-add-actions', section);

    const addFolder = el('button', 'crt-commands-button', actions, t('settings.addExcludedFolder'));
    addFolder.type = 'button';
    addFolder.addEventListener('click', () => {
      new FolderPickerModal(this.plugin.app, folder => {
        this.addExcludedFolder(folder.path);
      }).open();
    });

    const excludeNote = el('button', 'crt-commands-button', actions, t('settings.excludeNote'));
    excludeNote.type = 'button';
    excludeNote.addEventListener('click', () => {
      new FilePickerModal(this.plugin.app, file => {
        void this.updateNoteExclusion(file, true);
      }).open();
    });

    const current = el('button', 'crt-commands-button', actions, t('settings.excludeCurrentNote'));
    current.type = 'button';
    current.addEventListener('click', () => {
      let file: TFile | null = null;
      try {
        file = this.plugin.app.workspace.getActiveFile?.() ?? null;
      } catch {
        file = null;
      }
      if (!file || file.extension !== 'md') {
        new Notice(t('notice.markdownNoteRequired'));
        return;
      }
      void this.updateNoteExclusion(file, true);
    });

    const folders = [...this.plugin.settings.reading.excludedFolders]
      .sort((a, b) => a.localeCompare(b));
    const notes = listExcludedNotes(this.plugin.app);

    if (!folders.length && !notes.length) {
      const empty = el('div', 'crt-exclusion-list', section);
      el('div', 'crt-commands-empty', empty, t('settings.noReadingExclusions'));
      return;
    }

    const details = el('details', 'crt-exclusion-details', section);
    details.open = this.exclusionsOpen;
    const summary = el('summary', 'crt-exclusion-summary', details);
    const summaryIcon = el('span', 'crt-exclusion-summary-icon', summary);
    applyIcon(summaryIcon, 'chevron-right');
    el('span', '', summary, t('settings.readingExclusionsList', {
      count: folders.length + notes.length,
    }));
    details.addEventListener('toggle', () => {
      this.exclusionsOpen = details.open;
    });

    const list = el('div', 'crt-exclusion-list', details);
    for (const folder of folders) {
      this.renderExclusionRow(list, 'folder', folder, () => this.removeExcludedFolder(folder));
    }
    for (const file of notes) {
      this.renderExclusionRow(list, 'note', file.path, () => {
        void this.updateNoteExclusion(file, false);
      });
    }
  }

  private renderExclusionRow(
    parent: HTMLElement,
    kind: 'folder' | 'note',
    path: string,
    onRemove: () => void,
  ): void {
    const row = el('div', 'crt-exclusion-row', parent);
    const icon = el('span', 'crt-exclusion-icon', row);
    applyIcon(icon, kind === 'folder' ? 'folder' : 'file-text');
    applyTooltip(icon, t(kind === 'folder' ? 'settings.excludedFolder' : 'settings.excludedNote'));

    const label = el('span', 'crt-exclusion-path', row, path);
    label.setAttribute('title', path);

    const remove = el('button', 'crt-commands-icon-button', row);
    remove.type = 'button';
    applyIcon(remove, 'x');
    applyTooltip(
      remove,
      t(kind === 'folder' ? 'settings.removeExcludedFolder' : 'settings.removeExcludedNote'),
    );
    remove.addEventListener('click', onRemove);
  }

  private addExcludedFolder(path: string): void {
    const folder = normalizeExcludedFolder(path);
    if (!folder) return;
    const folders = this.plugin.settings.reading.excludedFolders;
    if (folders.includes(folder) || folders.length >= 200) return;
    folders.push(folder);
    this.exclusionsOpen = true;
    void this.plugin.saveSettings();
    this.plugin.refreshBars();
    this.display();
  }

  private removeExcludedFolder(folder: string): void {
    const folders = this.plugin.settings.reading.excludedFolders;
    const index = folders.indexOf(folder);
    if (index < 0) return;
    folders.splice(index, 1);
    void this.plugin.saveSettings();
    this.plugin.refreshBars();
    this.display();
  }

  private async updateNoteExclusion(file: TFile, excluded: boolean): Promise<void> {
    try {
      await setNoteExclusion(this.plugin.app, file, excluded);
      if (isNoteExcluded(this.plugin.app, file) !== excluded) {
        await waitForMetadata(this.plugin.app, file);
      }
      if (excluded) this.exclusionsOpen = true;
      this.plugin.refreshBars();
      if (this.containerEl.isConnected) this.display();
    } catch (error) {
      console.error('Custom Ribbon Toolbar: could not update note properties', error);
      new Notice(t('notice.frontmatterFailed'));
    }
  }

  private renderPreview(): void {
    const details = el('details', 'crt-commands-preview crt-reading-preview', this.containerEl);
    details.open = this.previewOpen;
    const summary = el('summary', 'crt-commands-preview-summary', details);
    applyIcon(summary.createSpan('crt-commands-preview-icon'), 'eye');
    summary.createSpan({ text: t('settings.preview') });
    this.previewBody = el('div', 'crt-commands-preview-body', details);
    details.addEventListener('toggle', () => {
      this.previewOpen = details.open;
      if (details.open) this.renderPreviewBody();
      else if (this.previewBody) this.previewBody.empty();
    });
    if (details.open) this.renderPreviewBody();
  }

  private renderPreviewBody(): void {
    if (!this.previewBody) return;
    renderReadingBarPreview(this.previewBody, this.plugin);
  }

  private refreshPreview(): void {
    if (this.previewOpen) this.renderPreviewBody();
  }

  private renderButton(list: HTMLElement, config: ButtonConfig, index: number): void {
    renderButtonRow(list, this.plugin, config, {
      canMoveUp: index > 0,
      canMoveDown: index < this.plugin.settings.reading.buttons.length - 1,
      onChange: rerender => this.commit(rerender),
      onChangeAction: () => {
        if (config.kind === 'command') this.changeCommand(config);
        else if (config.kind === 'builtin') this.changeBuiltin(config);
      },
      onEditMenu: () => this.editMenu(config),
      onEditHint: () => this.editHint(config),
      onDelete: () => {
        if (deleteReadingButton(this.plugin.settings, config.id)) this.commit();
      },
      onMove: direction => {
        if (moveReadingButtonBy(this.plugin.settings, config.id, direction)) this.commit();
      },
      attachDragHandle: handle => this.attachDrag(handle, config.id),
      attachDropTarget: row => {
        this.attachDrop(row, event => {
          if (!this.dragId) return;
          const from = this.plugin.settings.reading.buttons.findIndex(button => button.id === config.id);
          if (from < 0) return;
          const target = from + (isAfter(event, row) ? 1 : 0);
          if (moveReadingButtonToIndex(this.plugin.settings, this.dragId, target)) this.commit();
        });
      },
    });
  }

  private attachDrag(handle: HTMLElement, buttonId: string): void {
    handle.draggable = true;
    handle.addEventListener('dragstart', event => {
      this.dragId = buttonId;
      handle.classList.add('is-dragging');
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', `reading:${buttonId}`);
      }
    });
    handle.addEventListener('dragend', () => {
      this.dragId = null;
      handle.classList.remove('is-dragging');
    });
  }

  private attachDrop(element: HTMLElement, onDrop: (event: DragEvent) => void): void {
    element.addEventListener('dragover', event => {
      if (!this.dragId) return;
      event.preventDefault();
      element.classList.add('is-drop-target');
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    });
    element.addEventListener('dragleave', event => {
      if (event.relatedTarget && element.contains(event.relatedTarget as Node)) return;
      element.classList.remove('is-drop-target');
    });
    element.addEventListener('drop', event => {
      if (!this.dragId) return;
      event.preventDefault();
      event.stopPropagation();
      element.classList.remove('is-drop-target');
      onDrop(event);
      this.dragId = null;
    });
  }

  private attachListDrop(list: HTMLElement): void {
    this.attachDrop(list, () => {
      if (!this.dragId) return;
      if (moveReadingButtonToIndex(
        this.plugin.settings,
        this.dragId,
        this.plugin.settings.reading.buttons.length,
      )) {
        this.commit();
      }
    });
  }

  private commit(rerender = true): void {
    void this.plugin.saveSettings();
    this.plugin.refreshBars();
    if (rerender) this.display();
    else if (this.previewOpen) this.renderPreviewBody();
  }

  private changeCommand(config: ButtonConfig): void {
    new CommandPickerModal(this.plugin.app, {
      onSelect: (command: Command) => {
        changeButtonCommand(config, command);
        this.commit();
      },
    }).open();
  }

  private changeBuiltin(config: ButtonConfig): void {
    new BuiltinPickerModal(this.plugin.app, {
      onSelect: (action: BuiltinAction) => {
        changeButtonBuiltin(config, action);
        this.commit();
      },
    }).open();
  }

  private editMenu(config: ButtonConfig): void {
    new MenuEditorModal(this.plugin.app, this.plugin, {
      title: t('settings.editMenuTitle'),
      items: config.menuItems ?? [],
      onSave: (items, movedButtonIds) => {
        config.menuItems = items;
        removeButtonsFromRibbon(this.plugin.settings, movedButtonIds);
        this.commit();
      },
    }).open();
  }

  private editHint(config: ButtonConfig): void {
    const mode = config.hint === undefined ? 'default' : config.hint === null ? 'hidden' : 'custom';
    new HintModal(this.plugin.app, {
      title: t('settings.editHintTitle'),
      value: typeof config.hint === 'string' ? config.hint : '',
      mode,
      defaultHint: resolveDefaultButtonDescription(this.plugin, config),
      onSave: hint => {
        if (hint === undefined) delete config.hint;
        else config.hint = hint;
        this.commit();
      },
    }).open();
  }

  private addCommand(): void {
    new CommandPickerModal(this.plugin.app, {
      onSelect: (command: Command) => {
        addReadingCommandButton(this.plugin.settings, command);
        this.commit();
      },
    }).open();
  }

  private addBuiltin(): void {
    new BuiltinPickerModal(this.plugin.app, {
      onSelect: (action: BuiltinAction) => {
        addReadingBuiltinButton(this.plugin.settings, action);
        this.commit();
      },
    }).open();
  }

  private addMenu(): void {
    new MenuEditorModal(this.plugin.app, this.plugin, {
      title: t('settings.addMenuTitle'),
      items: [],
      onSave: (items, movedButtonIds) => {
        addReadingMenuButton(this.plugin.settings, items);
        removeButtonsFromRibbon(this.plugin.settings, movedButtonIds);
        this.commit();
      },
    }).open();
  }
}

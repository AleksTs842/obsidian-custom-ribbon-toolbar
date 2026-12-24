import { Setting } from 'obsidian';
import type { Command } from 'obsidian';
import type { ButtonConfig, PluginHost } from '../types';
import { t } from '../i18n';
import { CommandPickerModal } from '../pickers/command';
import { BuiltinPickerModal } from '../pickers/builtin';
import { MenuEditorModal } from '../modals/menu-editor';
import { HintModal } from '../modals/hint';
import type { BuiltinAction } from '../actions/builtin';
import { resolveDefaultButtonDescription } from '../bar/button';
import { applyIcon, applyTooltip, el } from '../utils/dom';
import { renderButtonRow } from './button-row';
import { renderFloatingBarPreview } from './preview';
import { LocalizedSettingsPage } from './localized-page';
import {
  addFloatingBuiltinButton,
  addFloatingCommandButton,
  addFloatingMenuButton,
  changeButtonBuiltin,
  changeButtonCommand,
  deleteFloatingButton,
  moveFloatingButtonBy,
  moveFloatingButtonToIndex,
} from './mutations';

function isAfter(event: DragEvent, element: HTMLElement): boolean {
  const rect = element.getBoundingClientRect();
  return event.clientY > rect.top + rect.height / 2;
}

export class FloatingSettingsPage extends LocalizedSettingsPage {
  private readonly plugin: PluginHost;
  private dragId: string | null = null;
  private previewOpen = false;
  private previewBody: HTMLElement | null = null;

  constructor(plugin: PluginHost) {
    super(plugin.unloadSignal);
    this.plugin = plugin;
  }

  display(): void {
    this.beginDisplay('settings.floatingPage');
    this.containerEl.empty();
    this.containerEl.addClass('crt-floating-page');
    this.previewBody = null;

    new Setting(this.containerEl)
      .setName(t('settings.floatingEnabled'))
      .setDesc(t('settings.floatingEnabledDesc'))
      .addToggle(toggle => {
        toggle.setValue(this.plugin.settings.floating.enabled);
        toggle.onChange(async value => {
          this.plugin.settings.floating.enabled = value;
          await this.plugin.saveSettings();
          this.plugin.refreshBars();
          this.refreshPreview();
        });
      });

    new Setting(this.containerEl)
      .setName(t('settings.floatingPlacement'))
      .setDesc(t('settings.floatingPlacementDesc'))
      .addDropdown(dropdown => {
        dropdown.addOption('auto', t('settings.floatingPlacementAuto'));
        dropdown.addOption('above', t('settings.floatingPlacementAbove'));
        dropdown.addOption('below', t('settings.floatingPlacementBelow'));
        dropdown.setValue(this.plugin.settings.floating.placement);
        dropdown.onChange(async value => {
          this.plugin.settings.floating.placement =
            value === 'above' || value === 'below' ? value : 'auto';
          await this.plugin.saveSettings();
          this.plugin.refreshBars();
          this.refreshPreview();
        });
      });

    this.renderPreview();

    const header = new Setting(this.containerEl)
      .setName(t('settings.floatingButtons'))
      .setHeading();
    header.settingEl.classList.add('crt-reading-buttons-header');
    el('div', 'crt-hint-desc', this.containerEl, t('settings.floatingHint'));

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
    const buttons = this.plugin.settings.floating.buttons;
    if (!buttons.length) {
      el('div', 'crt-commands-empty', list, t('settings.floatingEmpty'));
    }
    buttons.forEach((config, index) => this.renderButton(list, config, index));

    this.attachListDrop(list);
  }

  hide(): void {
    this.dragId = null;
    this.previewBody = null;
  }

  private renderPreview(): void {
    const details = el('details', 'crt-commands-preview crt-floating-preview-section', this.containerEl);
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
    renderFloatingBarPreview(this.previewBody, this.plugin);
  }

  private refreshPreview(): void {
    if (this.previewOpen) this.renderPreviewBody();
  }

  private renderButton(list: HTMLElement, config: ButtonConfig, index: number): void {
    renderButtonRow(list, this.plugin, config, {
      canMoveUp: index > 0,
      canMoveDown: index < this.plugin.settings.floating.buttons.length - 1,
      showSize: false,
      onChange: rerender => this.commit(rerender),
      onChangeAction: () => {
        if (config.kind === 'command') this.changeCommand(config);
        else if (config.kind === 'builtin') this.changeBuiltin(config);
      },
      onEditMenu: () => this.editMenu(config),
      onEditHint: () => this.editHint(config),
      onToggleBreak: () => {
        if (config.breakAfter) delete config.breakAfter;
        else config.breakAfter = true;
        this.commit();
      },
      onDelete: () => {
        if (deleteFloatingButton(this.plugin.settings, config.id)) this.commit();
      },
      onMove: direction => {
        if (moveFloatingButtonBy(this.plugin.settings, config.id, direction)) this.commit();
      },
      attachDragHandle: handle => this.attachDrag(handle, config.id),
      attachDropTarget: row => {
        this.attachDrop(row, event => {
          if (!this.dragId) return;
          const from = this.plugin.settings.floating.buttons.findIndex(button => button.id === config.id);
          if (from < 0) return;
          const target = from + (isAfter(event, row) ? 1 : 0);
          if (moveFloatingButtonToIndex(this.plugin.settings, this.dragId, target)) this.commit();
        });
      },
    });
    if (config.breakAfter) this.renderBreakMarker(config, list);
  }

  private renderBreakMarker(config: ButtonConfig, parent: HTMLElement): void {
    const marker = el('div', 'crt-command-break', parent);
    marker.dataset.breakAfter = config.id;
    applyTooltip(marker, t('settings.rowBreakDesc'));
    el('span', 'crt-command-break-line', marker);
    el('span', 'crt-command-break-label', marker, t('settings.rowBreak'));
    el('span', 'crt-command-break-line', marker);
    const remove = el('button', 'crt-commands-icon-button', marker);
    remove.type = 'button';
    applyIcon(remove, 'x');
    applyTooltip(remove, t('settings.removeRowBreak'));
    remove.addEventListener('click', () => {
      delete config.breakAfter;
      this.commit();
    });
  }

  private attachDrag(handle: HTMLElement, buttonId: string): void {
    handle.draggable = true;
    handle.addEventListener('dragstart', event => {
      this.dragId = buttonId;
      handle.classList.add('is-dragging');
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', `floating:${buttonId}`);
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
      if (moveFloatingButtonToIndex(
        this.plugin.settings,
        this.dragId,
        this.plugin.settings.floating.buttons.length,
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
      onSave: items => {
        config.menuItems = items;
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
        addFloatingCommandButton(this.plugin.settings, command);
        this.commit();
      },
    }).open();
  }

  private addBuiltin(): void {
    new BuiltinPickerModal(this.plugin.app, {
      onSelect: (action: BuiltinAction) => {
        addFloatingBuiltinButton(this.plugin.settings, action);
        this.commit();
      },
    }).open();
  }

  private addMenu(): void {
    new MenuEditorModal(this.plugin.app, this.plugin, {
      title: t('settings.addMenuTitle'),
      items: [],
      onSave: items => {
        addFloatingMenuButton(this.plugin.settings, items);
        this.commit();
      },
    }).open();
  }
}

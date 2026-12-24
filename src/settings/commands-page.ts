import { Menu, Notice } from 'obsidian';
import type { Command } from 'obsidian';
import type { ButtonConfig, GroupConfig, PluginHost, TabConfig } from '../types';
import { defaultGroupName, defaultTabName, t } from '../i18n';

import { CommandPickerModal } from '../pickers/command';
import { BuiltinPickerModal } from '../pickers/builtin';
import { PromptModal } from '../modals/prompt';
import { ConfirmModal } from '../modals/confirm';
import { HintModal } from '../modals/hint';
import { MenuEditorModal } from '../modals/menu-editor';
import { ButtonTargetModal, type ButtonTarget } from '../modals/button-target';
import { openDeleteGroupModal, openDeleteTabModal } from '../modals/delete';
import { LayoutPreview } from './preview';
import { applyIcon, applyTooltip, el } from '../utils/dom';
import { showMenuAt as showMenu } from '../utils/menu';
import { resolveDefaultButtonDescription } from '../bar/button';
import type { BuiltinAction } from '../actions/builtin';
import { renderButtonRow } from './button-row';
import { LocalizedSettingsPage } from './localized-page';
import {
  addBuiltinButton,
  addCommandButton,
  addGroup,
  addMenuButton,
  addTab,
  changeButtonBuiltin,
  changeButtonCommand,
  copyButtonToGroup,
  copyButtonToMenu,
  copyGroupToTab,
  deleteButton,
  deleteGroupAll,
  deleteTabAll,
  moveButtonBy,
  moveButtonToGroup,
  moveButtonToIndex,
  moveButtonToMenu,
  moveGroupBy,
  moveGroupToIndex,
  moveGroupToTab,
  moveTabBy,
  moveTabToIndex,
  removeButtonsFromRibbon,
} from './mutations';

type DragPayload =
  | { type: 'tab'; id: string }
  | { type: 'group'; id: string }
  | { type: 'button'; id: string };

let dragPayload: DragPayload | null = null;

function isAfter(event: DragEvent, element: HTMLElement, horizontal = false): boolean {
  const rect = element.getBoundingClientRect();
  return horizontal
    ? event.clientX > rect.left + rect.width / 2
    : event.clientY > rect.top + rect.height / 2;
}

export class CommandsSettingsPage extends LocalizedSettingsPage {
  private readonly plugin: PluginHost;
  private activeTabId: string | null = null;
  private expandedGroupId: string | null = null;
  private groupStateInitialized = false;
  private previewOpen = false;
  private previewBody: HTMLElement | null = null;

  constructor(plugin: PluginHost) {
    super(plugin.unloadSignal);
    this.plugin = plugin;
  }

  display(): void {
    this.beginDisplay('settings.commandsPage');
    this.containerEl.empty();
    this.containerEl.addClass('crt-commands-page');
    const tabs = this.plugin.settings.tabs;

    if (!tabs.length) {
      el('div', 'crt-commands-empty', this.containerEl, t('settings.noTabs'));
      const add = el('button', 'crt-commands-button mod-cta', this.containerEl, t('settings.addTab'));
      add.type = 'button';
      add.addEventListener('click', () => this.addTab());
      return;
    }

    this.ensureState(tabs);
    const active = this.activeTab();
    if (!active) return;

    this.renderTabs(tabs, active);
    this.renderActions(active);
    this.renderPreview();
    this.renderGroups(active);
  }

  hide(): void {
    this.previewBody = null;
  }

  private ensureState(tabs: TabConfig[]): void {
    if (!this.activeTabId) {
      const last = this.plugin.settings.lastTabId;
      this.activeTabId = last && tabs.some(tab => tab.id === last) ? last : tabs[0].id;
    }
    if (!tabs.some(tab => tab.id === this.activeTabId)) {
      this.activeTabId = tabs[0].id;
    }
    const active = this.activeTab();
    if (!active) return;
    if (!this.groupStateInitialized) {
      this.expandedGroupId = active.groups[0]?.id ?? null;
      this.groupStateInitialized = true;
    } else if (this.expandedGroupId && !active.groups.some(group => group.id === this.expandedGroupId)) {
      this.expandedGroupId = null;
    }
  }

  private activeTab(): TabConfig | null {
    return this.plugin.settings.tabs.find(tab => tab.id === this.activeTabId) ?? null;
  }

  private commit(rerender = true): void {
    void this.plugin.saveSettings();
    this.plugin.refreshBars();
    if (rerender) this.display();
    else if (this.previewOpen) this.renderPreviewBody();
  }

  private saveOnly(): void {
    this.commit(false);
  }

  private renderTabs(tabs: TabConfig[], active: TabConfig): void {
    const row = el('div', 'crt-commands-tabs-row', this.containerEl);
    const list = el('div', 'crt-commands-tabs', row);

    for (const tab of tabs) {
      const isContext = tab.context === 'table';
      const button = el('button', 'crt-commands-tab', list);
      button.type = 'button';
      button.textContent = tab.name ?? defaultTabName(tab.id);
      button.classList.toggle('is-active', tab.id === active.id);
      button.classList.toggle('is-hidden-tab', tab.hidden);
      button.classList.toggle('is-context-tab', isContext);
      button.draggable = !isContext;
      applyTooltip(
        button,
        isContext
          ? t('settings.tableTabBadge')
          : tab.hidden ? t('settings.hiddenBadge') : (tab.name ?? defaultTabName(tab.id)),
      );
      button.addEventListener('click', () => {
        this.activeTabId = tab.id;
        this.expandedGroupId = tab.groups[0]?.id ?? null;
        this.groupStateInitialized = true;
        this.display();
      });
      if (isContext) continue;
      button.addEventListener('dragstart', event => {
        dragPayload = { type: 'tab', id: tab.id };
        if (event.dataTransfer) {
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', `tab:${tab.id}`);
        }
      });
      button.addEventListener('dragend', () => {
        dragPayload = null;
      });
      this.dropTarget(button, ['tab'], (payload, after) => {
        if (payload.type !== 'tab') return;
        const index = tabs.findIndex(item => item.id === tab.id);
        if (index < 0) return;
        if (moveTabToIndex(this.plugin.settings, payload.id, index + (after ? 1 : 0))) {
          this.commit();
        }
      }, true);
    }

    this.dropTarget(list, ['tab'], payload => {
      if (payload.type !== 'tab') return;
      if (moveTabToIndex(this.plugin.settings, payload.id, tabs.length)) this.commit();
    });

    const add = el('button', 'crt-commands-icon-button', row);
    add.type = 'button';
    applyIcon(add, 'plus');
    applyTooltip(add, t('settings.addTab'));
    add.addEventListener('click', () => this.addTab());

    const manage = el('button', 'crt-commands-icon-button', row);
    manage.type = 'button';
    applyIcon(manage, 'ellipsis');
    applyTooltip(manage, t('settings.manageTab'));
    manage.addEventListener('click', () => this.tabMenu(active, manage));
  }

  private renderActions(active: TabConfig): void {
    const row = el('div', 'crt-commands-actions', this.containerEl);
    const addGroupButton = el('button', 'crt-commands-button', row);
    addGroupButton.type = 'button';
    applyIcon(addGroupButton, 'folder-plus');
    applyTooltip(addGroupButton, t('settings.addGroup'));
    addGroupButton.createSpan({ text: t('settings.addGroup') });
    addGroupButton.addEventListener('click', () => this.addGroup(active));
  }

  private renderPreview(): void {
    const details = el('details', 'crt-commands-preview', this.containerEl);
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
    const active = this.activeTab();
    if (!active) {
      this.previewBody.empty();
      return;
    }
    this.previewBody.empty();
    const preview = new LayoutPreview(this.previewBody, this.plugin);
    preview.setTab(active.id);
    preview.render();
  }

  private renderGroups(active: TabConfig): void {
    const list = el('div', 'crt-command-groups', this.containerEl);
    if (!active.groups.length) {
      el('div', 'crt-commands-empty', list, t('settings.noGroups'));
    }
    for (const group of active.groups) this.renderGroup(active, group, list);

    this.dropTarget(list, ['group'], payload => {
      if (payload.type !== 'group') return;
      if (moveGroupToIndex(this.plugin.settings, payload.id, active.id, active.groups.length)) {
        this.commit();
      }
    });
  }

  private renderGroup(active: TabConfig, group: GroupConfig, parent: HTMLElement): void {
    const expanded = group.id === this.expandedGroupId;
    const section = el('section', 'crt-command-group', parent);
    section.dataset.groupId = group.id;
    section.classList.toggle('is-hidden-item', group.hidden);

    const header = el('div', 'crt-command-group-header', section);
    this.dragHandle(header, { type: 'group', id: group.id });

    const caret = el('button', 'crt-command-caret', header);
    caret.type = 'button';
    applyIcon(caret, expanded ? 'chevron-down' : 'chevron-right');
    applyTooltip(caret, expanded ? t('settings.collapse') : t('settings.expand'));
    caret.addEventListener('click', () => {
      this.expandedGroupId = expanded ? null : group.id;
      this.display();
    });

    const name = el('input', 'crt-command-group-name', header);
    name.type = 'text';
    name.value = group.name ?? '';
    name.placeholder = defaultGroupName(group.id);
    applyTooltip(name, t('settings.groupName'));
    name.addEventListener('change', () => {
      if (name.value.trim()) group.name = name.value.trim();
      else delete group.name;
      this.saveOnly();
    });

    const tabSelect = el('select', 'dropdown crt-command-group-tab', header);
    applyTooltip(tabSelect, t('settings.moveToTab'));
    for (const tab of this.plugin.settings.tabs) {
      const option = el('option', '', tabSelect, tab.name ?? defaultTabName(tab.id));
      option.value = tab.id;
    }
    tabSelect.value = active.id;
    tabSelect.addEventListener('change', () => {
      if (tabSelect.value === active.id) return;
      if (moveGroupToTab(this.plugin.settings, group.id, tabSelect.value)) this.commit();
    });

    if (group.pinned) {
      const pin = el('span', 'crt-command-pin', header);
      applyIcon(pin, 'pin');
      applyTooltip(pin, t('settings.pinRight'));
    }

    el('span', 'crt-command-group-count', header, t('settings.buttonCount', { count: group.buttons.length }));

    const menuButton = el('button', 'crt-commands-icon-button', header);
    menuButton.type = 'button';
    applyIcon(menuButton, 'ellipsis');
    applyTooltip(menuButton, t('settings.manageGroup'));
    menuButton.addEventListener('click', () => this.groupMenu(active, group, menuButton));

    this.dropTarget(header, ['group'], (payload, after) => {
      if (payload.type !== 'group') return;
      const index = active.groups.findIndex(item => item.id === group.id);
      if (index < 0) return;
      if (moveGroupToIndex(this.plugin.settings, payload.id, active.id, index + (after ? 1 : 0))) {
        this.commit();
      }
    });

    if (!expanded) return;

    const buttons = el('div', 'crt-command-list', section);
    if (!group.buttons.length) {
      el('div', 'crt-commands-empty-inline', buttons, t('settings.noButtons'));
    }
    for (const config of group.buttons) {
      this.renderButton(group, config, buttons);
      if (config.breakAfter) this.renderBreakMarker(config, buttons);
    }

    const addActions = el('div', 'crt-command-add-actions', section);
    const addCommand = el('button', 'crt-commands-button', addActions, t('settings.addCommand'));
    addCommand.type = 'button';
    addCommand.addEventListener('click', () => this.addCommand(group));
    const addBuiltin = el('button', 'crt-commands-button', addActions, t('settings.addBuiltin'));
    addBuiltin.type = 'button';
    addBuiltin.addEventListener('click', () => this.addBuiltin(group));
    const addMenu = el('button', 'crt-commands-button', addActions, t('settings.addMenu'));
    addMenu.type = 'button';
    addMenu.addEventListener('click', () => this.addMenu(group));

    this.dropTarget(buttons, ['button'], payload => {
      if (payload.type !== 'button') return;
      if (moveButtonToGroup(this.plugin.settings, payload.id, group.id)) {
        this.commit();
      }
    });
  }

  private renderButton(group: GroupConfig, config: ButtonConfig, parent: HTMLElement): void {
    const index = group.buttons.findIndex(item => item.id === config.id);
    const row = renderButtonRow(parent, this.plugin, config, {
      canMoveUp: index > 0,
      canMoveDown: index >= 0 && index < group.buttons.length - 1,
      onChange: rerender => {
        if (rerender) this.commit();
        else this.saveOnly();
      },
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
        if (deleteButton(this.plugin.settings, config.id)) this.commit();
      },
      onMove: direction => {
        if (moveButtonBy(this.plugin.settings, config.id, direction)) this.commit();
      },
      onMoveTo: anchor => this.openTargetPicker(config, 'move', anchor),
      onCopyTo: anchor => this.openTargetPicker(config, 'copy', anchor),
      attachDragHandle: handle => this.attachDragHandle(handle, { type: 'button', id: config.id }),
      attachDropTarget: rowEl => {
        this.dropTarget(rowEl, ['button'], (payload, after) => {
          if (payload.type !== 'button') return;
          const target = group.buttons.findIndex(item => item.id === config.id);
          if (target < 0) return;
          if (moveButtonToIndex(
            this.plugin.settings,
            payload.id,
            group.id,
            target + (after ? 1 : 0),
          )) {
            this.commit();
          }
        });
      },
    });
    row.dataset.groupId = group.id;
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

  private openTargetPicker(
    config: ButtonConfig,
    mode: 'move' | 'copy',
    _anchor: HTMLElement,
  ): void {
    new ButtonTargetModal(this.plugin.app, this.plugin, {
      mode,
      source: config,
      onSelect: target => this.applyTarget(config, mode, target),
    }).open();
  }

  private applyTarget(config: ButtonConfig, mode: 'move' | 'copy', target: ButtonTarget): void {
    if (target.type === 'group') {
      if (mode === 'move') {
        if (moveButtonToGroup(this.plugin.settings, config.id, target.groupId)) {
          new Notice(t('notice.movedToGroup', { name: target.label }));
          this.commit();
        }
      } else if (copyButtonToGroup(this.plugin.settings, config.id, target.groupId)) {
        new Notice(t('notice.copiedToGroup', { name: target.label }));
        this.commit();
      }
      return;
    }

    if (mode === 'move') {
      if (moveButtonToMenu(this.plugin.settings, config.id, target.menuButtonId)) {
        new Notice(t('notice.movedToMenu', { name: target.label }));
        this.commit();
      }
    } else if (copyButtonToMenu(this.plugin.settings, config.id, target.menuButtonId)) {
      new Notice(t('notice.copiedToMenu', { name: target.label }));
      this.commit();
    }
  }

  private tabMenu(tab: TabConfig, anchor: HTMLElement): void {
    const menu = new Menu();
    const isContext = tab.context === 'table';
    if (isContext) {
      menu.addItem(item => item
        .setTitle(t('settings.tableTabBadge'))
        .setIcon('table')
        .setDisabled(true));
    }
    menu.addItem(item => item.setTitle(t('settings.renameTab')).setIcon('pencil').onClick(() => {
      new PromptModal(this.plugin.app, {
        title: t('settings.tabName'),
        value: tab.name ?? '',
        placeholder: defaultTabName(tab.id),
        allowEmpty: true,
        onSubmit: value => {
          if (value.trim()) tab.name = value.trim();
          else delete tab.name;
          this.commit();
        },
      }).open();
    }));
    menu.addItem(item => item
      .setTitle(tab.hidden ? t('settings.show') : t('settings.hide'))
      .setIcon(tab.hidden ? 'eye' : 'eye-off')
      .onClick(() => {
        tab.hidden = !tab.hidden;
        this.commit();
      }));
    if (!isContext) {
      menu.addItem(item => item.setTitle(t('settings.moveTabLeft')).setIcon('arrow-left').onClick(() => {
        if (moveTabBy(this.plugin.settings, tab.id, -1)) this.commit();
      }));
      menu.addItem(item => item.setTitle(t('settings.moveTabRight')).setIcon('arrow-right').onClick(() => {
        if (moveTabBy(this.plugin.settings, tab.id, 1)) this.commit();
      }));
      menu.addSeparator();
      menu.addItem(item => item.setTitle(t('settings.delete')).setIcon('trash-2').onClick(() => this.deleteTab(tab)));
    }
    showMenu(menu, anchor);
  }

  private groupMenu(active: TabConfig, group: GroupConfig, anchor: HTMLElement): void {
    const menu = new Menu();
    menu.addItem(item => item.setTitle(t('settings.moveToTab')).setIcon('arrow-right-left').onClick(() => {
      this.moveGroupMenu(active, group, anchor);
    }));
    menu.addItem(item => item.setTitle(t('settings.copyToTab')).setIcon('copy').onClick(() => {
      this.copyGroupMenu(active, group, anchor);
    }));
    menu.addItem(item => item
      .setTitle(group.hidden ? t('settings.show') : t('settings.hide'))
      .setIcon(group.hidden ? 'eye' : 'eye-off')
      .onClick(() => {
        group.hidden = !group.hidden;
        this.commit();
      }));
    menu.addItem(item => item
      .setTitle(group.pinned ? t('settings.unpinRight') : t('settings.pinRight'))
      .setIcon(group.pinned ? 'pin-off' : 'pin')
      .onClick(() => {
        group.pinned = !group.pinned;
        this.commit();
      }));
    menu.addItem(item => item.setTitle(t('settings.moveUp')).setIcon('arrow-up').onClick(() => {
      if (moveGroupBy(this.plugin.settings, group.id, -1)) this.commit();
    }));
    menu.addItem(item => item.setTitle(t('settings.moveDown')).setIcon('arrow-down').onClick(() => {
      if (moveGroupBy(this.plugin.settings, group.id, 1)) this.commit();
    }));
    menu.addSeparator();
    menu.addItem(item => item.setTitle(t('settings.delete')).setIcon('trash-2').onClick(() => this.deleteGroup(group)));
    showMenu(menu, anchor);
  }

  private moveGroupMenu(active: TabConfig, group: GroupConfig, anchor: HTMLElement): void {
    const menu = new Menu();
    let count = 0;
    for (const tab of this.plugin.settings.tabs) {
      if (tab.id === active.id) continue;
      count += 1;
      menu.addItem(item => item
        .setTitle(tab.name ?? defaultTabName(tab.id))
        .onClick(() => {
          if (moveGroupToTab(this.plugin.settings, group.id, tab.id)) this.commit();
        }));
    }
    if (!count) menu.addItem(item => item.setTitle(t('common.none')).setDisabled(true));
    showMenu(menu, anchor);
  }

  private copyGroupMenu(active: TabConfig, group: GroupConfig, anchor: HTMLElement): void {
    const menu = new Menu();
    let count = 0;
    for (const tab of this.plugin.settings.tabs) {
      if (tab.id === active.id) continue;
      count += 1;
      const name = tab.name ?? defaultTabName(tab.id);
      menu.addItem(item => item.setTitle(name).onClick(() => {
        const copy = copyGroupToTab(this.plugin.settings, group.id, tab.id);
        if (!copy) return;
        new Notice(t('notice.copiedToTab', { name }));
        this.commit();
      }));
    }
    if (!count) menu.addItem(item => item.setTitle(t('common.none')).setDisabled(true));
    showMenu(menu, anchor);
  }

  private editMenu(config: ButtonConfig): void {
    new MenuEditorModal(this.plugin.app, this.plugin, {
      title: t('settings.editMenuTitle'),
      items: config.menuItems ?? [],
      allowToolbarImport: true,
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

  private addTab(): void {
    new PromptModal(this.plugin.app, {
      title: t('settings.addTabTitle'),
      placeholder: t('settings.tabName'),
      onSubmit: name => {
        const tab = addTab(this.plugin.settings, name);
        this.activeTabId = tab.id;
        this.expandedGroupId = null;
        this.groupStateInitialized = true;
        this.commit();
      },
    }).open();
  }

  private addGroup(active: TabConfig): void {
    new PromptModal(this.plugin.app, {
      title: t('settings.addGroupTitle'),
      placeholder: t('settings.groupName'),
      onSubmit: name => {
        const group = addGroup(this.plugin.settings, active, name);
        this.expandedGroupId = group.id;
        this.groupStateInitialized = true;
        this.commit();
      },
    }).open();
  }

  private addCommand(group: GroupConfig): void {
    new CommandPickerModal(this.plugin.app, {
      onSelect: (command: Command) => {
        addCommandButton(this.plugin.settings, group, command);
        this.expandedGroupId = group.id;
        this.commit();
      },
    }).open();
  }

  private addBuiltin(group: GroupConfig): void {
    new BuiltinPickerModal(this.plugin.app, {
      onSelect: (action: BuiltinAction) => {
        addBuiltinButton(this.plugin.settings, group, action);
        this.expandedGroupId = group.id;
        this.commit();
      },
    }).open();
  }

  private addMenu(group: GroupConfig): void {
    new MenuEditorModal(this.plugin.app, this.plugin, {
      title: t('settings.addMenuTitle'),
      items: [],
      allowToolbarImport: true,
      onSave: (items, movedButtonIds) => {
        const config = addMenuButton(this.plugin.settings, group);
        config.menuItems = items;
        removeButtonsFromRibbon(this.plugin.settings, movedButtonIds);
        this.expandedGroupId = group.id;
        this.commit();
      },
    }).open();
  }

  private changeCommand(config: ButtonConfig): void {
    new CommandPickerModal(this.plugin.app, {
      onSelect: command => {
        changeButtonCommand(config, command);
        this.commit();
      },
    }).open();
  }

  private changeBuiltin(config: ButtonConfig): void {
    new BuiltinPickerModal(this.plugin.app, {
      onSelect: action => {
        changeButtonBuiltin(config, action);
        this.commit();
      },
    }).open();
  }

  private deleteTab(tab: TabConfig): void {
    if (!tab.groups.length) {
      new ConfirmModal(this.plugin.app, {
        title: t('settings.deleteTabTitle'),
        message: t('settings.deleteTabDesc', { count: 0 }),
        danger: true,
        onConfirm: () => {
          deleteTabAll(this.plugin.settings, tab.id);
          this.activeTabId = null;
          this.expandedGroupId = null;
          this.groupStateInitialized = false;
          this.commit();
        },
      }).open();
      return;
    }
    openDeleteTabModal(this.plugin.app, this.plugin.settings, tab, () => {
      this.activeTabId = null;
      this.expandedGroupId = null;
      this.groupStateInitialized = false;
      this.commit();
    });
  }

  private deleteGroup(group: GroupConfig): void {
    if (!group.buttons.length) {
      new ConfirmModal(this.plugin.app, {
        title: t('settings.deleteGroupTitle'),
        message: t('settings.deleteGroupDesc', { count: 0 }),
        danger: true,
        onConfirm: () => {
          deleteGroupAll(this.plugin.settings, group.id);
          this.expandedGroupId = null;
          this.commit();
        },
      }).open();
      return;
    }
    openDeleteGroupModal(this.plugin.app, this.plugin.settings, group, () => {
      this.expandedGroupId = null;
      this.commit();
    });
  }

  private dragHandle(parent: HTMLElement, payload: DragPayload): void {
    const handle = el('span', 'crt-drag-handle', parent);
    handle.setAttribute('role', 'button');
    handle.tabIndex = 0;
    applyIcon(handle, 'grip-vertical');
    applyTooltip(handle, t('settings.drag'));
    this.attachDragHandle(handle, payload);
  }

  private attachDragHandle(handle: HTMLElement, payload: DragPayload): void {
    handle.draggable = true;
    handle.addEventListener('dragstart', event => {
      dragPayload = payload;
      handle.classList.add('is-dragging');
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', `${payload.type}:${payload.id}`);
      }
    });
    handle.addEventListener('dragend', () => {
      dragPayload = null;
      handle.classList.remove('is-dragging');
    });
  }

  private dropTarget(
    element: HTMLElement,
    types: DragPayload['type'][],
    onDrop: (payload: DragPayload, after: boolean) => void,
    horizontal = false,
  ): void {
    element.addEventListener('dragover', event => {
      if (!dragPayload || !types.includes(dragPayload.type)) return;
      event.preventDefault();
      event.stopPropagation();
      element.classList.add('is-drop-target');
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    });
    element.addEventListener('dragleave', event => {
      if (event.relatedTarget && element.contains(event.relatedTarget as Node)) return;
      element.classList.remove('is-drop-target');
    });
    element.addEventListener('drop', event => {
      if (!dragPayload || !types.includes(dragPayload.type)) return;
      event.preventDefault();
      event.stopPropagation();
      element.classList.remove('is-drop-target');
      const payload = dragPayload;
      dragPayload = null;
      onDrop(payload, isAfter(event, element, horizontal));
    });
  }
}

import { PluginModal } from './lifecycle';
import type { App } from 'obsidian';
import type { GroupConfig, PluginData, TabConfig } from '../types';
import { defaultGroupName, defaultTabName, t } from '../i18n';
import { el } from '../utils/dom';
import { deleteGroupAll, deleteGroupMoveButtons, deleteTabAll, deleteTabMoveGroups } from '../settings/mutations';

interface DeleteOptions {
  title: string;
  message: string;
  items: Array<{ id: string; label: string }>;
  moveLabel: string;
  onMove(targetId: string): boolean;
  onDelete(): boolean;
  onDone(): void;
}

class DeleteModal extends PluginModal {
  private readonly options: DeleteOptions;

  constructor(app: App, options: DeleteOptions) {
    super(app);
    this.options = options;
  }

  onOpen(): void {
    this.modalEl.addClass('crt-confirm-modal');
    this.titleEl.setText(this.options.title);
    this.contentEl.replaceChildren();
    el('div', 'crt-confirm-message', this.contentEl, this.options.message);

    const select = el('select', 'dropdown crt-delete-select', this.contentEl);
    for (const item of this.options.items) {
      const option = el('option', '', select, item.label);
      option.value = item.id;
    }

    const actions = el('div', 'crt-modal-actions', this.contentEl);
    const cancel = el('button', 'crt-modal-button', actions, t('common.cancel'));
    cancel.type = 'button';
    cancel.addEventListener('click', () => this.close());

    const move = el('button', 'crt-modal-button mod-cta', actions, this.options.moveLabel);
    move.type = 'button';
    move.disabled = !this.options.items.length;
    move.addEventListener('click', () => {
      const target = select.value;
      if (!target) return;
      if (this.options.onMove(target)) {
        this.options.onDone();
        this.close();
      }
    });

    const remove = el('button', 'crt-modal-button mod-warning', actions, t('settings.deleteAll'));
    remove.type = 'button';
    remove.addEventListener('click', () => {
      if (this.options.onDelete()) {
        this.options.onDone();
        this.close();
      }
    });

    this.defer(() => (move.disabled ? remove : move).focus());
  }

  onClose(): void {
    this.contentEl.replaceChildren();
  }
}

export function openDeleteTabModal(
  app: App,
  data: PluginData,
  tab: TabConfig,
  onDone: () => void,
): void {
  const others = data.tabs.filter(item => item.id !== tab.id);
  new DeleteModal(app, {
    title: t('settings.deleteTabTitle'),
    message: t('settings.deleteTabDesc', { count: tab.groups.length }),
    items: others.map(item => ({ id: item.id, label: item.name ?? defaultTabName(item.id) })),
    moveLabel: t('settings.moveGroupsTo'),
    onMove: target => deleteTabMoveGroups(data, tab.id, target),
    onDelete: () => deleteTabAll(data, tab.id),
    onDone,
  }).open();
}

export function openDeleteGroupModal(
  app: App,
  data: PluginData,
  group: GroupConfig,
  onDone: () => void,
): void {
  const others = data.tabs.flatMap(tab => tab.groups).filter(item => item.id !== group.id);
  new DeleteModal(app, {
    title: t('settings.deleteGroupTitle'),
    message: t('settings.deleteGroupDesc', { count: group.buttons.length }),
    items: others.map(item => ({ id: item.id, label: item.name ?? defaultGroupName(item.id) })),
    moveLabel: t('settings.moveButtonsTo'),
    onMove: target => deleteGroupMoveButtons(data, group.id, target),
    onDelete: () => deleteGroupAll(data, group.id),
    onDone,
  }).open();
}

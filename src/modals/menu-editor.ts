import { PluginModal } from './lifecycle';
import type { App } from 'obsidian';
import type { MenuItemConfig, PluginHost } from '../types';
import { t } from '../i18n';
import { CommandPickerModal } from '../pickers/command';
import { BuiltinPickerModal } from '../pickers/builtin';
import { IconPickerModal } from '../pickers/icon';
import { menuItemKindIcon, resolveMenuItemIcon, resolveMenuItemLabel } from '../bar/menu';
import { applyIcon, applyTooltip, el } from '../utils/dom';
import { newId } from '../config/store';
import { cloneData } from '../config/defaults';
import { ToolbarButtonsModal } from './toolbar-buttons';
import { menuItemFromButton } from '../settings/mutations';

export interface MenuEditorOptions {
  title: string;
  items: MenuItemConfig[];
  allowToolbarImport?: boolean;
  onSave(items: MenuItemConfig[], movedButtonIds: string[]): void;
}

export class MenuEditorModal extends PluginModal {
  private readonly plugin: PluginHost;
  private readonly options: MenuEditorOptions;
  private items: MenuItemConfig[];
  private readonly movedItems = new Map<string, string>();
  private listEl: HTMLElement | null = null;

  constructor(app: App, plugin: PluginHost, options: MenuEditorOptions) {
    super(app);
    this.plugin = plugin;
    this.options = options;
    this.items = cloneData(options.items);
  }

  onOpen(): void {
    this.modalEl.addClass('crt-menu-editor-modal');
    this.titleEl.setText(this.options.title);
    this.render();
  }

  onClose(): void {
    this.contentEl.replaceChildren();
    this.listEl = null;
  }

  private render(): void {
    this.contentEl.replaceChildren();
    el('div', 'crt-hint-desc', this.contentEl, t('settings.menuItems'));

    this.listEl = el('div', 'crt-menu-editor-list', this.contentEl);
    if (!this.items.length) {
      el('div', 'crt-commands-empty', this.listEl, t('settings.menuEmpty'));
    }
    this.items.forEach((item, index) => this.renderItem(item, index));

    const add = el('div', 'crt-menu-editor-add', this.contentEl);
    const addCommand = el('button', 'crt-commands-button', add, t('settings.addCommand'));
    addCommand.type = 'button';
    addCommand.addEventListener('click', () => this.addCommand());
    const addBuiltin = el('button', 'crt-commands-button', add, t('settings.addBuiltin'));
    addBuiltin.type = 'button';
    addBuiltin.addEventListener('click', () => this.addBuiltin());
    const addSeparator = el('button', 'crt-commands-button', add, t('settings.addMenuItemSeparator'));
    addSeparator.type = 'button';
    addSeparator.addEventListener('click', () => {
      this.items.push({ id: newId('menu-item'), kind: 'separator' });
      this.render();
    });
    if (this.options.allowToolbarImport) {
      const addFromToolbar = el('button', 'crt-commands-button', add, t('settings.addFromToolbar'));
      addFromToolbar.type = 'button';
      addFromToolbar.addEventListener('click', () => this.addFromToolbar());
    }

    const actions = el('div', 'crt-modal-actions', this.contentEl);
    const cancel = el('button', 'crt-modal-button', actions, t('common.cancel'));
    cancel.type = 'button';
    cancel.addEventListener('click', () => this.close());
    const save = el('button', 'crt-modal-button mod-cta', actions, t('common.ok'));
    save.type = 'button';
    save.addEventListener('click', () => {
      const itemIds = new Set(this.items.map(item => item.id));
      const movedButtonIds = [...this.movedItems]
        .filter(([, itemId]) => itemIds.has(itemId))
        .map(([buttonId]) => buttonId);
      this.options.onSave(this.items, movedButtonIds);
      this.close();
    });
  }

  private renderItem(item: MenuItemConfig, index: number): void {
    if (!this.listEl) return;
    const row = el(
      'div',
      'crt-menu-editor-row'
        + (item.kind === 'separator' ? ' is-separator' : '')
        + (item.hidden ? ' is-hidden-item' : ''),
      this.listEl,
    );

    if (item.kind === 'separator') {
      const kind = el('span', 'crt-command-kind', row);
      applyIcon(kind, 'minus');
      el('span', 'crt-menu-editor-separator', row, t('settings.separator'));
    } else {
      const icon = el('button', 'crt-command-icon', row);
      icon.type = 'button';
      applyIcon(icon, resolveMenuItemIcon(this.plugin, item) ?? 'command');
      applyTooltip(icon, t('settings.icon'));
      icon.addEventListener('click', () => {
        new IconPickerModal(this.plugin.app, {
          current: resolveMenuItemIcon(this.plugin, item),
          onSelect: selected => {
            item.icon = selected;
            this.render();
          },
        }).open();
      });

      const kind = el('span', 'crt-command-kind', row);
      applyIcon(kind, menuItemKindIcon(item));
      applyTooltip(kind, item.kind === 'command' ? t('settings.command') : t('settings.builtin'));

      const label = el('input', 'crt-command-label', row);
      label.type = 'text';
      label.value = item.label ?? '';
      label.placeholder = resolveMenuItemLabel(this.plugin, item);
      label.setAttribute('aria-label', t('settings.buttonLabel'));
      label.addEventListener('change', () => {
        if (label.value.trim()) item.label = label.value.trim();
        else delete item.label;
      });
    }

    const actions = el('div', 'crt-menu-editor-actions', row);
    const up = el('button', 'crt-commands-icon-button', actions);
    up.type = 'button';
    applyIcon(up, 'arrow-up');
    applyTooltip(up, t('settings.moveUp'));
    up.disabled = index === 0;
    up.addEventListener('click', () => this.move(index, -1));

    const down = el('button', 'crt-commands-icon-button', actions);
    down.type = 'button';
    applyIcon(down, 'arrow-down');
    applyTooltip(down, t('settings.moveDown'));
    down.disabled = index === this.items.length - 1;
    down.addEventListener('click', () => this.move(index, 1));

    const visibility = el('button', 'crt-commands-icon-button', actions);
    visibility.type = 'button';
    applyIcon(visibility, item.hidden ? 'eye-off' : 'eye');
    applyTooltip(visibility, item.hidden ? t('settings.show') : t('settings.hide'));
    visibility.addEventListener('click', () => {
      if (item.hidden) delete item.hidden;
      else item.hidden = true;
      this.render();
    });

    if (item.kind === 'command') {
      const textOnly = el('button', 'crt-commands-icon-button', actions);
      textOnly.type = 'button';
      applyIcon(textOnly, 'type');
      applyTooltip(textOnly, t('settings.requiresText'));
      textOnly.classList.toggle('is-active', !!item.requiresText);
      textOnly.setAttribute('aria-pressed', String(!!item.requiresText));
      textOnly.addEventListener('click', () => {
        if (item.requiresText) delete item.requiresText;
        else item.requiresText = true;
        this.render();
      });
    }

    const remove = el('button', 'crt-commands-icon-button', actions);
    remove.type = 'button';
    applyIcon(remove, 'trash-2');
    applyTooltip(remove, t('settings.delete'));
    remove.addEventListener('click', () => {
      this.items.splice(index, 1);
      this.render();
    });
  }

  private move(index: number, direction: -1 | 1): void {
    const target = index + direction;
    if (target < 0 || target >= this.items.length) return;
    const [item] = this.items.splice(index, 1);
    this.items.splice(target, 0, item);
    this.render();
  }

  private addCommand(): void {
    new CommandPickerModal(this.plugin.app, {
      onSelect: command => {
        this.items.push({
          id: newId('menu-item'),
          kind: 'command',
          commandId: command.id,
          icon: command.icon ?? 'command',
        });
        this.render();
      },
    }).open();
  }

  private addBuiltin(): void {
    new BuiltinPickerModal(this.plugin.app, {
      onSelect: action => {
        this.items.push({
          id: newId('menu-item'),
          kind: 'builtin',
          builtinId: action.id,
          icon: action.icon,
        });
        this.render();
      },
    }).open();
  }

  private addFromToolbar(): void {
    new ToolbarButtonsModal(this.app, this.plugin, {
      onSelect: (buttons, mode) => {
        const used = new Set(this.items.map(item => item.id));
        for (const button of buttons) {
          const item = menuItemFromButton(button, used);
          if (!item) continue;
          this.items.push(item);
          if (mode === 'move') this.movedItems.set(button.id, item.id);
        }
        this.render();
      },
    }).open();
  }
}

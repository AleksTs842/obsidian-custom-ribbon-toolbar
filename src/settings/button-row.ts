import { Menu } from 'obsidian';
import type { ButtonConfig, PluginHost } from '../types';
import { t } from '../i18n';
import { IconPickerModal } from '../pickers/icon';
import { applyIcon, applyTooltip, clear, el } from '../utils/dom';
import { showMenuAt } from '../utils/menu';
import {
  resolveButtonIcon,
  resolveButtonLabel,
  resolveButtonTooltip,
} from '../bar/button';
import { defaultIconForButton } from './default-icon';

export interface ButtonRowOptions {
  canMoveUp: boolean;
  canMoveDown: boolean;
  /** Defaults to true. Set false for compact bars that always stay icon-only. */
  showSize?: boolean;
  onChange(rerender?: boolean): void;
  onChangeAction(): void;
  onEditMenu(): void;
  onEditHint(): void;
  onToggleBreak?(): void;
  onDelete(): void;
  onMove(direction: -1 | 1): void;
  onMoveTo?(anchor: HTMLElement): void;
  onCopyTo?(anchor: HTMLElement): void;
  attachDragHandle?(handle: HTMLElement): void;
  attachDropTarget?(row: HTMLElement): void;
}

export function renderButtonRow(
  parent: HTMLElement,
  plugin: PluginHost,
  config: ButtonConfig,
  options: ButtonRowOptions,
): HTMLElement {
  const row = el('div', 'crt-command-row', parent);
  row.dataset.buttonId = config.id;
  row.classList.toggle('is-hidden-item', config.hidden);
  row.classList.toggle('has-row-break', !!options.onToggleBreak && !!config.breakAfter);
  options.attachDropTarget?.(row);

  const drag = el('span', 'crt-drag-handle', row);
  drag.setAttribute('role', 'button');
  drag.tabIndex = 0;
  applyIcon(drag, 'grip-vertical');
  applyTooltip(drag, t('settings.drag'));
  options.attachDragHandle?.(drag);

  const icon = el('button', 'crt-command-icon', row);
  icon.type = 'button';
  applyIcon(icon, resolveButtonIcon(plugin, config));
  applyTooltip(icon, t('settings.icon'));
  icon.addEventListener('click', () => {
    const defaultIcon = defaultIconForButton(plugin, config);
    const applySelectedIcon = (selected: string): void => {
      config.icon = selected;
      clear(icon);
      applyIcon(icon, selected);
      options.onChange(false);
    };
    new IconPickerModal(plugin.app, {
      current: resolveButtonIcon(plugin, config),
      defaultIcon,
      onSelect: applySelectedIcon,
      onReset: () => applySelectedIcon(defaultIcon),
    }).open();
  });

  const kind = el('span', 'crt-command-kind', row);
  applyIcon(kind, config.kind === 'command' ? 'terminal' : config.kind === 'builtin' ? 'wrench' : 'menu');
  applyTooltip(
    kind,
    config.kind === 'command'
      ? t('settings.command')
      : config.kind === 'builtin'
        ? t('settings.builtin')
        : t('settings.menu'),
  );

  const label = el('input', 'crt-command-label', row);
  label.type = 'text';
  label.value = config.label ?? '';
  label.placeholder = resolveButtonLabel(plugin, config);
  applyTooltip(label, resolveButtonTooltip(plugin, config));
  label.addEventListener('change', () => {
    if (label.value.trim()) config.label = label.value.trim();
    else delete config.label;
    options.onChange(false);
  });

  const hintCell = el('span', 'crt-command-hint-mark', row);
  if (config.hint !== undefined) {
    const hintButton = el('button', 'crt-command-hint-mark-button', hintCell);
    hintButton.type = 'button';
    const hidden = config.hint === null;
    applyIcon(hintButton, hidden ? 'message-square-off' : 'message-square');
    applyTooltip(
      hintButton,
      hidden ? t('settings.hintModeHidden') : `${t('settings.hintModeCustom')}\n${config.hint}`,
    );
    hintButton.addEventListener('click', () => options.onEditHint());
  }

  if (options.showSize !== false) {
    const size = el('select', 'dropdown crt-command-size', row);
    applyTooltip(size, t('settings.size'));
    const small = el('option', '', size, t('settings.small'));
    small.value = 'small';
    const large = el('option', '', size, t('settings.large'));
    large.value = 'large';
    const largeLabel = el('option', '', size, t('settings.largeLabel'));
    largeLabel.value = 'largeLabel';
    size.value = config.size;
    size.addEventListener('change', () => {
      config.size = size.value === 'large' || size.value === 'largeLabel' ? size.value : 'small';
      options.onChange(false);
    });
  }

  const menuButton = el('button', 'crt-commands-icon-button', row);
  menuButton.type = 'button';
  applyIcon(menuButton, 'ellipsis');
  applyTooltip(menuButton, t('settings.manageButton'));
  menuButton.addEventListener('click', () => {
    const menu = new Menu();
    if (config.kind === 'menu') {
      menu.addItem(item => item
        .setTitle(t('settings.editMenu'))
        .setIcon('menu')
        .onClick(() => options.onEditMenu()));
    } else {
      menu.addItem(item => item
        .setTitle(config.kind === 'command' ? t('settings.changeCommand') : t('settings.changeBuiltin'))
        .setIcon('replace')
        .onClick(() => options.onChangeAction()));
    }
    menu.addItem(item => item
      .setTitle(t('settings.editHint'))
      .setIcon('message-square')
      .onClick(() => options.onEditHint()));
    if (config.kind === 'command') {
      menu.addItem(item => item
        .setTitle(t('settings.requiresText'))
        .setIcon('type')
        .setChecked(!!config.requiresText)
        .onClick(() => {
          if (config.requiresText) delete config.requiresText;
          else config.requiresText = true;
          options.onChange();
        }));
    }
    if (options.onToggleBreak) {
      menu.addItem(item => item
        .setTitle(config.breakAfter ? t('settings.removeRowBreak') : t('settings.rowBreakAfter'))
        .setIcon('corner-down-left')
        .onClick(() => options.onToggleBreak?.()));
    }
    if (options.onMoveTo) {
      menu.addItem(item => item
        .setTitle(t('settings.moveTo'))
        .setIcon('arrow-right-left')
        .onClick(() => options.onMoveTo?.(menuButton)));
    }
    if (options.onCopyTo) {
      menu.addItem(item => item
        .setTitle(t('settings.copyTo'))
        .setIcon('copy')
        .onClick(() => options.onCopyTo?.(menuButton)));
    }
    menu.addItem(item => item
      .setTitle(config.hidden ? t('settings.show') : t('settings.hide'))
      .setIcon(config.hidden ? 'eye' : 'eye-off')
      .onClick(() => {
        config.hidden = !config.hidden;
        options.onChange();
      }));
    menu.addItem(item => item
      .setTitle(t('settings.moveUp'))
      .setIcon('arrow-up')
      .setDisabled(!options.canMoveUp)
      .onClick(() => options.onMove(-1)));
    menu.addItem(item => item
      .setTitle(t('settings.moveDown'))
      .setIcon('arrow-down')
      .setDisabled(!options.canMoveDown)
      .onClick(() => options.onMove(1)));
    menu.addSeparator();
    menu.addItem(item => item
      .setTitle(t('settings.delete'))
      .setIcon('trash-2')
      .onClick(() => options.onDelete()));
    showMenuAt(menu, menuButton);
  });

  return row;
}

import { PluginModal } from './lifecycle';
import type { App } from 'obsidian';
import type { ButtonConfig, PluginHost } from '../types';
import { defaultGroupName, defaultTabName, t } from '../i18n';
import { findButton } from '../config/store';
import { resolveButtonLabel } from '../bar/button';
import { applyIcon, el } from '../utils/dom';

export type ButtonTarget =
  | { type: 'group'; groupId: string; label: string }
  | { type: 'menu'; menuButtonId: string; label: string };

export interface ButtonTargetModalOptions {
  mode: 'move' | 'copy';
  source: ButtonConfig;
  onSelect(target: ButtonTarget): void;
}

interface TargetRow {
  target: ButtonTarget;
  label: string;
  search: string;
  hidden: boolean;
  icon: string;
}

export class ButtonTargetModal extends PluginModal {
  private readonly plugin: PluginHost;
  private readonly options: ButtonTargetModalOptions;
  private query = '';
  private targets: TargetRow[] = [];
  private groupsEl: HTMLElement | null = null;
  private menusEl: HTMLElement | null = null;
  private emptyEl: HTMLElement | null = null;

  constructor(app: App, plugin: PluginHost, options: ButtonTargetModalOptions) {
    super(app);
    this.plugin = plugin;
    this.options = options;
    this.targets = this.collectTargets();
  }

  onOpen(): void {
    this.modalEl.addClass('crt-picker-modal');
    this.titleEl.setText(
      this.options.mode === 'move' ? t('target.moveTitle') : t('target.copyTitle'),
    );
    this.contentEl.replaceChildren();

    const search = el('input', 'crt-picker-search', this.contentEl);
    search.type = 'search';
    search.placeholder = t('target.search');
    search.setAttribute('aria-label', t('target.search'));
    search.addEventListener('input', () => {
      this.query = search.value.trim().toLowerCase();
      this.render();
    });
    search.addEventListener('keydown', event => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      const first = this.filtered()[0];
      if (first) this.choose(first);
    });

    const sections = el('div', 'crt-target-sections', this.contentEl);
    const groups = el('section', 'crt-target-section', sections);
    el('div', 'crt-target-heading', groups, t('target.groups'));
    this.groupsEl = el('div', 'crt-target-list', groups);
    const menus = el('section', 'crt-target-section', sections);
    el('div', 'crt-target-heading', menus, t('target.menus'));
    this.menusEl = el('div', 'crt-target-list', menus);
    if (this.options.source.kind === 'menu') {
      el('div', 'crt-target-note', menus, t('target.nestedMenusUnavailable'));
    }

    this.emptyEl = el('div', 'crt-picker-empty', this.contentEl, t('target.empty'));
    this.emptyEl.addClass('is-hidden');

    if (this.options.source.kind !== 'menu') {
      el('div', 'crt-target-note', this.contentEl, t('target.menuNote'));
    }

    const actions = el('div', 'crt-modal-actions', this.contentEl);
    const cancel = el('button', 'crt-modal-button', actions, t('common.cancel'));
    cancel.type = 'button';
    cancel.addEventListener('click', () => this.close());

    this.render();
    this.defer(() => search.focus());
  }

  onClose(): void {
    this.contentEl.replaceChildren();
    this.groupsEl = null;
    this.menusEl = null;
    this.emptyEl = null;
  }

  private collectTargets(): TargetRow[] {
    const result: TargetRow[] = [];
    const source = findButton(this.plugin.settings, this.options.source.id);
    const sourceGroupId = source?.group.id;

    for (const tab of this.plugin.settings.tabs) {
      const tabName = tab.name ?? defaultTabName(tab.id);
      for (const group of tab.groups) {
        if (group.id !== sourceGroupId) {
          const groupName = group.name ?? defaultGroupName(group.id);
          const label = `${tabName} / ${groupName}`;
          result.push({
            target: { type: 'group', groupId: group.id, label },
            label,
            search: label.toLowerCase(),
            hidden: tab.hidden || group.hidden,
            icon: 'folder',
          });
        }

        if (this.options.source.kind === 'menu') continue;
        for (const button of group.buttons) {
          if (button.kind !== 'menu') continue;
          const buttonName = resolveButtonLabel(this.plugin, button);
          const label = `${tabName} / ${group.name ?? defaultGroupName(group.id)} / ${buttonName}`;
          result.push({
            target: { type: 'menu', menuButtonId: button.id, label },
            label,
            search: label.toLowerCase(),
            hidden: tab.hidden || group.hidden || button.hidden,
            icon: 'menu',
          });
        }
      }
    }
    return result;
  }

  private filtered(): TargetRow[] {
    if (!this.query) return this.targets;
    return this.targets.filter(target => target.search.includes(this.query));
  }

  private render(): void {
    if (!this.groupsEl || !this.menusEl || !this.emptyEl) return;
    this.groupsEl.replaceChildren();
    this.menusEl.replaceChildren();
    const targets = this.filtered();
    let groupCount = 0;
    let menuCount = 0;

    for (const target of targets) {
      const list = target.target.type === 'group' ? this.groupsEl : this.menusEl;
      if (target.target.type === 'group') groupCount += 1;
      else menuCount += 1;
      const button = el('button', 'crt-target-item', list);
      button.type = 'button';
      const icon = el('span', 'crt-target-icon', button);
      applyIcon(icon, target.icon);
      el('span', 'crt-target-label', button, target.label);
      if (target.hidden) el('span', 'crt-target-badge', button, t('settings.hiddenBadge'));
      button.addEventListener('click', () => this.choose(target));
    }

    this.emptyEl.classList.toggle('is-hidden', targets.length > 0);
    if (this.groupsEl.parentElement) {
      this.groupsEl.parentElement.classList.toggle('is-hidden', groupCount === 0);
    }
    if (this.menusEl.parentElement) {
      this.menusEl.parentElement.classList.toggle(
        'is-hidden',
        menuCount === 0 && this.options.source.kind !== 'menu',
      );
    }
  }

  private choose(target: TargetRow): void {
    this.options.onSelect(target.target);
    this.close();
  }
}

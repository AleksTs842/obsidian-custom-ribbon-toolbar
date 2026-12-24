import type { ButtonConfig, PluginHost, TabConfig } from '../types';
import { defaultGroupName, defaultTabName, t } from '../i18n';
import { floatingButtons, readingButtons, visibleGroups, visibleTabs } from '../config/store';
import { applyIcon, applyTooltip, clear, el } from '../utils/dom';
import {
  addMenuArrow,
  buttonOpensMenu,
  buttonShowsLabel,
  buttonSizeClass,
  resolveButtonIcon,
  resolveButtonLabel,
  resolveButtonSize,
  resolveButtonTooltip,
} from '../bar/button';
import { groupButtonRows } from '../bar/group-rows';

function previewButton(
  parent: HTMLElement,
  plugin: PluginHost,
  config: ButtonConfig,
  compact = false,
): void {
  const size = resolveButtonSize(config, compact);
  const label = resolveButtonLabel(plugin, config);
  const icon = resolveButtonIcon(plugin, config);
  const button = el('button', `crt-btn ${buttonSizeClass(size)}`, parent);
  button.type = 'button';
  button.disabled = true;
  button.dataset.buttonId = config.id;
  if (buttonOpensMenu(config)) {
    button.classList.add('crt-btn-has-menu');
    addMenuArrow(button);
  }
  const iconEl = el('span', 'crt-btn-icon', button);
  applyIcon(iconEl, icon);
  if (buttonShowsLabel(size)) el('span', 'crt-btn-label', button, label);
  applyTooltip(button, resolveButtonTooltip(plugin, config));
}

/** Render just the compact reading-view toolbar, disabled for preview. */
export function renderReadingBarPreview(container: HTMLElement, plugin: PluginHost): void {
  clear(container);
  container.addClass('crt-preview');

  if (plugin.settings.reading.mode !== 'compact') {
    el('div', 'crt-preview-empty', container, t('settings.readingPreviewHidden'));
    return;
  }

  const reading = readingButtons(plugin.settings);
  if (!reading.length) {
    el('div', 'crt-preview-empty', container, t('settings.readingEmpty'));
    return;
  }

  const align = plugin.settings.reading.align;
  const compactClass = 'crt-compact crt-preview-compact'
    + (align === 'center' ? ' is-align-center' : align === 'right' ? ' is-align-right' : '');
  const compact = el('div', compactClass, container);
  compact.classList.toggle('is-wrap', plugin.settings.wrapToolbar);
  for (const config of reading) previewButton(compact, plugin, config);
}

/** Render the floating selection toolbar in its disabled preview state. */
export function renderFloatingBarPreview(container: HTMLElement, plugin: PluginHost): void {
  clear(container);
  container.addClass('crt-preview');

  if (!plugin.settings.floating.enabled) {
    el('div', 'crt-preview-empty', container, t('settings.floatingPreviewDisabled'));
    return;
  }

  const buttons = floatingButtons(plugin.settings);
  if (!buttons.length) {
    el('div', 'crt-preview-empty', container, t('settings.floatingEmpty'));
    return;
  }

  const bar = el('div', 'crt-floating crt-floating-preview', container);
  for (const rowButtons of groupButtonRows(buttons)) {
    const row = el('div', 'crt-floating-row', bar);
    for (const config of rowButtons) previewButton(row, plugin, config, true);
  }
}

export class LayoutPreview {
  private readonly container: HTMLElement;
  private readonly plugin: PluginHost;
  private activeTabId: string | null = null;

  constructor(container: HTMLElement, plugin: PluginHost) {
    this.container = container;
    this.plugin = plugin;
  }

  setTab(tabId: string | null): void {
    this.activeTabId = tabId;
  }

  render(): void {
    clear(this.container);
    this.container.addClass('crt-preview');
    const tabs = visibleTabs(this.plugin.settings);
    if (!tabs.length) {
      el('div', 'crt-preview-empty', this.container, t('settings.noTabs'));
      return;
    }

    let active = this.activeTabId ?? this.plugin.settings.lastTabId;
    if (!active || !tabs.some(tab => tab.id === active)) active = tabs[0].id;
    this.activeTabId = active;

    const ribbon = el('div', 'crt-ribbon crt-preview-ribbon', this.container);
    ribbon.classList.toggle('is-no-group-labels', !this.plugin.settings.showGroupLabels);
    ribbon.classList.toggle('is-wrap', this.plugin.settings.wrapToolbar);
    ribbon.classList.toggle('is-expand-group-labels', this.plugin.settings.expandGroupLabels);
    const tabsEl = el('div', 'crt-tabs', ribbon);
    tabsEl.setAttribute('role', 'tablist');
    for (const tab of tabs) {
      const button = el('button', 'crt-tab' + (tab.id === active ? ' is-active' : ''), tabsEl);
      button.type = 'button';
      button.dataset.tabId = tab.id;
      if (tab.context === 'table') button.classList.add('crt-tab-context');
      button.textContent = tab.name ?? defaultTabName(tab.id);
      button.setAttribute('aria-selected', String(tab.id === active));
      button.addEventListener('click', () => {
        this.activeTabId = tab.id;
        this.render();
      });
    }

    const panel = el('div', 'crt-panel', ribbon);
    const toolbar = el('div', 'crt-toolbar', panel);
    const tab = tabs.find(item => item.id === active) ?? tabs[0];
    this.renderPanel(toolbar, tab);
  }

  private renderPanel(parent: HTMLElement, tab: TabConfig): void {
    let count = 0;
    for (const group of visibleGroups(tab)) {
      const rows = groupButtonRows(group.buttons);
      if (!rows.length) continue;

      const groupEl = el('div', 'crt-group', parent);
      groupEl.dataset.groupId = group.id;
      groupEl.classList.toggle('is-pinned', !!group.pinned);
      const body = el('div', 'crt-group-body', groupEl);
      const multiRow = rows.length > 1;
      body.classList.toggle('is-multi-row', multiRow);
      for (const rowButtons of rows) {
        const row = multiRow ? el('div', 'crt-group-row', body) : body;
        for (const config of rowButtons) {
          previewButton(row, this.plugin, config);
          count += 1;
        }
      }
      if (this.plugin.settings.showGroupLabels) {
        el('div', 'crt-group-name', groupEl, group.name ?? defaultGroupName(group.id));
      }
    }
    if (!count) el('div', 'crt-empty', parent, t('settings.noButtons'));
  }
}

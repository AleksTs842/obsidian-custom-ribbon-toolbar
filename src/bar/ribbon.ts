import type { MarkdownView } from 'obsidian';
import type { PluginHost, TabConfig } from '../types';
import { defaultGroupName, defaultTabName } from '../i18n';
import { ribbonTabs, visibleGroups } from '../config/store';
import { clear, el, toggleClass } from '../utils/dom';
import { createButton, updateButtonStates } from './button';
import { groupButtonRows } from './group-rows';
import { closePopoverForElement } from '../utils/anchored-popover';
import { closeMenuForElement } from '../utils/menu';

export class RibbonView {
  readonly root: HTMLElement;
  private readonly plugin: PluginHost;
  private readonly view: MarkdownView;
  private tabsEl: HTMLElement | null = null;
  private panelEl: HTMLElement | null = null;
  private activeTabId: string | null = null;
  private visibleTabIds: string[] = [];
  private tableContext = false;
  private autoSwitched = false;
  private tabBeforeTable: string | null = null;

  constructor(plugin: PluginHost, view: MarkdownView) {
    this.plugin = plugin;
    this.view = view;
    this.root = view.containerEl.ownerDocument.createElement('div');
    this.root.className = 'crt-ribbon';
  }

  render(): void {
    closePopoverForElement(this.root);
    closeMenuForElement(this.root);
    clear(this.root);
    this.tabsEl = null;
    this.panelEl = null;
    this.visibleTabIds = [];
    this.root.classList.toggle('is-no-group-labels', !this.plugin.settings.showGroupLabels);
    this.root.classList.toggle('is-wrap', this.plugin.settings.wrapToolbar);
    this.root.classList.toggle('is-expand-group-labels', this.plugin.settings.expandGroupLabels);

    const tabs = ribbonTabs(this.plugin.settings, this.tableContext);
    if (!tabs.length) {
      this.root.classList.add('is-empty');
      return;
    }
    this.root.classList.remove('is-empty');
    this.visibleTabIds = tabs.map(tab => tab.id);

    const tableTab = tabs.find(tab => tab.context === 'table');
    if (this.tableContext && this.autoSwitched && !tableTab) {
      this.autoSwitched = false;
    }

    let active = this.activeTabId;
    if (!active || !tabs.some(tab => tab.id === active)) {
      active = this.plugin.settings.lastTabId;
    }
    if (!active || !tabs.some(tab => tab.id === active)) {
      active = tabs[0].id;
    }
    if (this.tableContext && this.autoSwitched && tableTab) {
      active = tableTab.id;
    }
    this.activeTabId = active;

    this.tabsEl = el('div', 'crt-tabs', this.root);
    this.tabsEl.setAttribute('role', 'tablist');

    for (const tab of tabs) {
      const tabButton = el('button', 'crt-tab', this.tabsEl);
      tabButton.type = 'button';
      tabButton.setAttribute('role', 'tab');
      tabButton.dataset.tabId = tab.id;
      tabButton.textContent = tab.name ?? defaultTabName(tab.id);
      if (tab.context === 'table') tabButton.classList.add('crt-tab-context');
      tabButton.addEventListener('mousedown', event => event.preventDefault());
      tabButton.addEventListener('click', event => {
        event.preventDefault();
        this.setActiveTab(tab.id);
      });
      toggleClass(tabButton, 'is-active', tab.id === active);
      tabButton.setAttribute('aria-selected', String(tab.id === active));
    }

    this.panelEl = el('div', 'crt-panel', this.root);
    this.renderPanel(tabs.find(tab => tab.id === active) ?? tabs[0]);
    updateButtonStates(this.root, this.view);
  }

  private renderPanel(tab: TabConfig): void {
    if (!this.panelEl) return;
    closePopoverForElement(this.panelEl);
    closeMenuForElement(this.panelEl);
    clear(this.panelEl);
    const toolbar = el('div', 'crt-toolbar', this.panelEl);
    toolbar.setAttribute('role', 'toolbar');
    toolbar.setAttribute('aria-label', tab.name ?? defaultTabName(tab.id));

    let rendered = 0;
    for (const group of visibleGroups(tab)) {
      const rows = groupButtonRows(group.buttons);
      if (!rows.length) continue;

      const groupEl = el('div', 'crt-group', toolbar);
      groupEl.dataset.groupId = group.id;
      groupEl.classList.toggle('is-pinned', !!group.pinned);
      const body = el('div', 'crt-group-body', groupEl);
      const multiRow = rows.length > 1;
      body.classList.toggle('is-multi-row', multiRow);
      for (const rowButtons of rows) {
        const row = multiRow ? el('div', 'crt-group-row', body) : body;
        for (const config of rowButtons) {
          createButton(row, { plugin: this.plugin, view: this.view, config });
          rendered += 1;
        }
      }
      if (this.plugin.settings.showGroupLabels) {
        el('div', 'crt-group-name', groupEl, group.name ?? defaultGroupName(group.id));
      }
    }

    if (!rendered) {
      el('div', 'crt-empty', toolbar, defaultTabName(tab.id));
    }
  }

  setActiveTab(tabId: string): void {
    if (tabId === this.activeTabId) return;
    const tabs = ribbonTabs(this.plugin.settings, this.tableContext);
    const tab = tabs.find(item => item.id === tabId);
    if (!tab) return;
    this.activeTabId = tabId;
    this.autoSwitched = false;
    if (tab.context !== 'table') {
      this.plugin.settings.lastTabId = tabId;
      void this.plugin.saveSettings();
    }

    this.updateTabButtons();
    this.renderPanel(tab);
    updateButtonStates(this.root, this.view);
  }

  /** Switch to/from the contextual Table tab without touching lastTabId. */
  setTableContext(inTable: boolean): void {
    if (this.tableContext === inTable) return;
    this.tableContext = inTable;
    const tabs = ribbonTabs(this.plugin.settings, this.tableContext);

    if (inTable) {
      const tableTab = tabs.find(tab => tab.context === 'table');
      if (tableTab && !this.autoSwitched) {
        if (this.activeTabId && this.activeTabId !== tableTab.id) {
          this.tabBeforeTable = this.activeTabId;
        }
        this.activeTabId = tableTab.id;
        this.autoSwitched = true;
      }
      this.render();
      return;
    }

    const persistent = tabs.filter(tab => tab.context !== 'table');
    if (!this.activeTabId || !persistent.some(tab => tab.id === this.activeTabId)) {
      const restore = this.tabBeforeTable ?? this.plugin.settings.lastTabId;
      this.activeTabId = restore && persistent.some(tab => tab.id === restore)
        ? restore
        : persistent[0]?.id ?? null;
    }
    this.autoSwitched = false;
    this.tabBeforeTable = null;
    this.render();
  }

  private updateTabButtons(): void {
    this.tabsEl?.querySelectorAll<HTMLElement>('.crt-tab').forEach(button => {
      const active = button.dataset.tabId === this.activeTabId;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
    });
  }

  refresh(): void {
    this.render();
  }

  /** IDs of the tabs rendered in the current ribbon snapshot, in display order. */
  getVisibleTabIds(): readonly string[] {
    return [...this.visibleTabIds];
  }

  destroy(): void {
    this.visibleTabIds = [];
    this.root.remove();
  }
}

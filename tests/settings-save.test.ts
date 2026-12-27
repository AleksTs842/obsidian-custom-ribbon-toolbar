import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { Notice } from 'obsidian';
import { installDomFactories } from './obsidian-dom';
import CustomRibbonToolbarPlugin from '../src/main';
import { createDefaultConfig } from '../src/config/defaults';
import { serializeSettings } from '../src/config/transfer';
import { serializeChains } from '../src/chains/transfer';
import type { ChainConfig } from '../src/chains/types';
import type { PluginData } from '../src/types';
import { ImportSettingsModal } from '../src/modals/import-settings';
import { ImportChainsModal } from '../src/modals/import-chains';
import { ChainsSettingsPage } from '../src/settings/chains-page';
import { CustomRibbonToolbarSettingTab } from '../src/settings/tab';
import { runWrap } from '../src/actions/wrap';
import { actionFixture } from './action-context';
import { MockEditor, select } from './editor-stub';
import { Setting } from 'obsidian';
import { activeLanguage, setLanguage, t } from '../src/i18n';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

function fixture() {
  const plugin = new CustomRibbonToolbarPlugin({} as never, { id: 'custom-ribbon-toolbar', name: 'Custom Ribbon Toolbar' } as never);
  plugin.settings = createDefaultConfig();
  let refreshes = 0;
  plugin.refreshBars = () => { refreshes += 1; };
  return { plugin, refreshes: () => refreshes };
}

function loadSettings(plugin: CustomRibbonToolbarPlugin): Promise<void> {
  return (plugin as unknown as { loadSettings(): Promise<void> }).loadSettings();
}

const chain = (name: string): ChainConfig => ({
  id: name, name, scope: 'selection-or-block',
  steps: [{ id: 'step', builtinId: 'transliterate', params: {} }],
});

const tick = () => new Promise(resolve => setTimeout(resolve, 0));

async function loadJson(modal: ImportSettingsModal | ImportChainsModal, json: string): Promise<void> {
  const textarea = modal.contentEl.querySelector<HTMLTextAreaElement>('textarea')!;
  textarea.value = json;
  textarea.dispatchEvent(new window.Event('input'));
  for (const input of modal.contentEl.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) input.checked = false;
  await new Promise(resolve => setTimeout(resolve, 220));
}

function chooseFile(
  modal: ImportSettingsModal | ImportChainsModal,
  file: { name: string; size: number; text(): Promise<string> },
): void {
  const input = modal.contentEl.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, 'files', { configurable: true, value: [file] });
  input.dispatchEvent(new window.Event('change'));
}

function confirmImport(modal: ImportSettingsModal | ImportChainsModal): void {
  modal.contentEl.querySelector<HTMLButtonElement>('.mod-cta')!.click();
  document.querySelector<HTMLButtonElement>('.crt-confirm-modal .mod-cta')?.click();
}

async function main(): Promise<void> {
  const dom = new JSDOM('<!doctype html><html><body></body></html>');
  const win = dom.window as unknown as Window & typeof globalThis;
  installDomFactories(win);
  Object.assign(globalThis, { window: win, document: win.document });
  win.HTMLElement.prototype.addClass = function (...classes: string[]): void { this.classList.add(...classes); };
  win.HTMLElement.prototype.removeClass = function (...classes: string[]): void { this.classList.remove(...classes); };
  win.HTMLElement.prototype.setText = function (text: string): void { this.textContent = text; };
  win.HTMLElement.prototype.empty = function (): void { this.replaceChildren(); };
  const originalError = console.error;
  console.error = () => {};
  try {
    // A failed read keeps defaults in memory and blocks every write for this plugin instance.
    {
      const { plugin } = fixture();
      let writes = 0;
      plugin.settings.lastTabId = 'stale';
      plugin.settings.language = 'ru';
      plugin.loadData = async () => { throw new Error('Cannot read data.json'); };
      plugin.saveData = async () => { writes += 1; };
      Notice.messages.length = 0;
      await loadSettings(plugin);
      assert.deepEqual(plugin.settings, createDefaultConfig());
      assert.equal(plugin.settings.lastTabId, createDefaultConfig().lastTabId);
      assert.equal(writes, 0);
      assert.deepEqual(Notice.messages, [t('notice.settingsWriteBlocked')]);
      plugin.settings.lastTabId = 'changed';
      assert.equal(await plugin.saveSettings(), false);
      assert.equal(await plugin.saveSettings(), false);
      assert.equal(writes, 0);
      assert.deepEqual(Notice.messages, [t('notice.settingsWriteBlocked')]);
    }

    // External settings changes pause future saves until the plugin is reloaded.
    {
      const { plugin } = fixture();
      const local = createDefaultConfig();
      local.tabs[0].name = 'Local layout';
      const external = createDefaultConfig();
      external.tabs[0].name = 'External layout';
      let stored: unknown = local;
      let writes = 0;
      plugin.loadData = async () => stored;
      plugin.saveData = async data => {
        writes += 1;
        stored = data;
      };
      Notice.messages.length = 0;
      await loadSettings(plugin);
      assert.equal(plugin.settings.tabs[0].name, 'Local layout');
      stored = external;
      plugin.onExternalSettingsChange();
      assert.deepEqual(Notice.messages, [t('notice.externalSettingsChanged')]);
      plugin.onExternalSettingsChange();
      assert.deepEqual(Notice.messages, [t('notice.externalSettingsChanged')], 'notice is shown once');
      plugin.settings.tabs[0].name = 'Local changed';
      assert.equal(await plugin.saveSettings(), false);
      assert.equal(writes, 0);
      assert.deepEqual(stored, external);
      assert.equal(plugin.settings.tabs[0].name, 'Local changed', 'in-memory settings are not replaced');

      const { plugin: reloaded } = fixture();
      let reloadedWrites = 0;
      reloaded.loadData = async () => stored;
      reloaded.saveData = async () => { reloadedWrites += 1; };
      await loadSettings(reloaded);
      assert.equal(reloaded.settings.tabs[0].name, 'External layout');
      assert.equal(reloadedWrites, 0);

      plugin.onunload();
      Notice.messages.length = 0;
      plugin.onExternalSettingsChange();
      assert.deepEqual(Notice.messages, []);
    }

    // A first run without stored data still saves normally.
    {
      const { plugin } = fixture();
      let writes = 0;
      let persisted: PluginData | null = null;
      plugin.loadData = async () => null;
      plugin.saveData = async data => {
        writes += 1;
        persisted = data;
      };
      Notice.messages.length = 0;
      await loadSettings(plugin);
      assert.deepEqual(plugin.settings, createDefaultConfig());
      assert.equal(writes, 0);
      assert.deepEqual(Notice.messages, []);
      plugin.settings.lastTabId = 'saved';
      assert.equal(await plugin.saveSettings(), true);
      assert.equal(writes, 1);
      assert.equal(persisted?.lastTabId, 'saved');
      assert.equal('settingsWriteBlock' in (persisted as object), false);
      assert.deepEqual(Notice.messages, []);
    }

    // Repaired tabs with a surviving chain stay read-only instead of auto-saving defaults.
    {
      const { plugin } = fixture();
      const raw = { ...createDefaultConfig(), tabs: null, chains: [chain('Keep')], language: 'ru' as const };
      let writes = 0;
      plugin.loadData = async () => raw;
      plugin.saveData = async () => { writes += 1; };
      Notice.messages.length = 0;
      await loadSettings(plugin);
      assert.equal(writes, 0);
      assert.deepEqual(plugin.settings.chains.map(item => item.name), ['Keep']);
      assert.equal(plugin.settings.language, 'ru');
      assert.deepEqual(Notice.messages, [t('notice.invalidConfig'), t('notice.settingsWriteBlocked')]);
      assert.equal(await plugin.saveSettings(), false);
      assert.equal(writes, 0);
      assert.deepEqual(Notice.messages, [t('notice.invalidConfig'), t('notice.settingsWriteBlocked')]);
      setLanguage('auto');
    }

    // Reset cannot bypass the repair write block.
    {
      const { plugin } = fixture();
      const raw = { ...createDefaultConfig(), tabs: null, chains: [chain('Keep')], language: 'ru' as const };
      let writes = 0;
      plugin.loadData = async () => raw;
      plugin.saveData = async () => { writes += 1; };
      Notice.messages.length = 0;
      await loadSettings(plugin);
      const before = structuredClone(plugin.settings);
      const tab = new CustomRibbonToolbarSettingTab(plugin.app, plugin);
      const group = tab.getSettingDefinitions().find(item => 'type' in item && item.type === 'group');
      assert.ok(group && 'items' in group);
      const general = group.items.find(item => 'name' in item && item.name === t('settings.general'));
      assert.ok(general && 'page' in general && general.page);
      const resetPage = general.page();
      resetPage.display();
      const resetButton = Array.from(resetPage.containerEl.querySelectorAll('button'))
        .find(button => button.textContent === t('settings.reset'));
      assert.ok(resetButton);
      resetButton.click();
      document.querySelector<HTMLButtonElement>('.crt-confirm-modal .mod-cta')!.click();
      await tick();
      assert.equal(writes, 0);
      assert.deepEqual(plugin.settings, before);
      setLanguage('auto');
    }

    // A valid old configuration that only needs a migration is saved automatically.
    {
      const { plugin } = fixture();
      const legacy = createDefaultConfig();
      delete (legacy as { typographyQuotesButtonAdded?: boolean }).typographyQuotesButtonAdded;
      let writes = 0;
      let persisted: PluginData | null = null;
      plugin.loadData = async () => legacy;
      plugin.saveData = async data => {
        writes += 1;
        persisted = data;
      };
      Notice.messages.length = 0;
      await loadSettings(plugin);
      assert.equal(writes, 1);
      assert.equal(persisted?.typographyQuotesButtonAdded, true);
      assert.equal(plugin.settings.typographyQuotesButtonAdded, true);
      assert.deepEqual(Notice.messages, []);
      assert.equal(await plugin.saveSettings(), true);
    }

    // A newer schema is never normalized, written, or downgraded in memory.
    {
      const { plugin } = fixture();
      const raw = { ...createDefaultConfig(), version: 3, futureField: { nested: true } };
      let writes = 0;
      plugin.loadData = async () => raw;
      plugin.saveData = async () => { writes += 1; };
      Notice.messages.length = 0;
      await loadSettings(plugin);
      assert.deepEqual(plugin.settings, createDefaultConfig());
      assert.equal(plugin.settings.version, 2);
      assert.equal('futureField' in plugin.settings, false);
      assert.equal(writes, 0);
      assert.deepEqual(Notice.messages, [t('notice.newerSettings')]);
      plugin.settings.lastTabId = 'changed';
      assert.equal(await plugin.saveSettings(), false);
      assert.equal(writes, 0);
      assert.deepEqual(Notice.messages, [t('notice.newerSettings')]);
    }

    // Existing schema versions 1, 2, and settings without a version keep the old loading path.
    for (const version of [undefined, 1, 2] as const) {
      const { plugin } = fixture();
      const raw: Record<string, unknown> = { ...createDefaultConfig() };
      if (version === undefined) delete raw.version;
      else raw.version = version;
      let writes = 0;
      plugin.loadData = async () => raw;
      plugin.saveData = async () => { writes += 1; };
      Notice.messages.length = 0;
      await loadSettings(plugin);
      assert.equal(plugin.settings.version, 2);
      assert.equal(writes, 0);
      assert.deepEqual(Notice.messages, []);
      plugin.settings.lastTabId = 'saved';
      assert.equal(await plugin.saveSettings(), true);
      assert.equal(writes, 1);
    }

    // Snapshots are serialized; a failure drops already queued snapshots, and a new retry saves current state.
    {
      const { plugin } = fixture();
      const writes: Array<{ data: PluginData; done: ReturnType<typeof deferred<void>> }> = [];
      plugin.saveData = data => {
        const done = deferred<void>();
        writes.push({ data, done });
        return done.promise;
      };
      Notice.messages.length = 0;
      plugin.settings.language = 'en';
      const first = plugin.saveSettings();
      plugin.settings.language = 'ru';
      const second = plugin.saveSettings();
      plugin.settings.language = 'auto';
      await tick();
      assert.equal(writes.length, 1);
      assert.equal(writes[0].data.language, 'en');
      writes[0].done.reject(new Error('Disk full'));
      assert.equal(await first, false);
      assert.equal(await second, false);
      await tick();
      assert.equal(writes.length, 1, 'the queued snapshot is cancelled after a write failure');
      const third = plugin.saveSettings();
      await tick();
      assert.equal(writes.length, 2);
      assert.equal(writes[1].data.language, 'auto');
      writes[1].done.resolve();
      assert.equal(await third, true);
      assert.deepEqual(Notice.messages, [t('notice.saveFailed')]);
    }

    for (const kind of ['panels', 'merge', 'replace']) {
      const { plugin, refreshes } = fixture();
      plugin.settings.chains = [chain('Existing')];
      const before = structuredClone(plugin.settings);
      const importedData = createDefaultConfig();
      importedData.tabs[0].name = 'Imported tab';
      importedData.language = 'ru';
      let imported = 0;
      const modal = kind === 'panels'
        ? new ImportSettingsModal(plugin.app, plugin, () => { imported += 1; })
        : new ImportChainsModal(plugin.app, plugin, () => { imported += 1; });
      modal.open();
      await loadJson(modal, kind === 'panels' ? serializeSettings(importedData, '0.9.0') : serializeChains([chain('Imported')], '0.9.0'));
      if (kind === 'panels') modal.contentEl.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked = true;
      if (kind === 'replace') {
        const radio = modal.contentEl.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1];
        radio.checked = true;
        radio.dispatchEvent(new win.Event('change'));
      }
      const firstWrite = deferred<void>();
      let writes = 0;
      let persisted: PluginData | null = null;
      plugin.saveData = data => { writes += 1; if (writes === 1) return firstWrite.promise; persisted = data; return Promise.resolve(); };
      Notice.messages.length = 0;
      const language = activeLanguage();
      confirmImport(modal);
      await tick();
      assert.equal(writes, 1);
      assert.ok(modal.contentEl.querySelector<HTMLButtonElement>('.mod-cta')!.disabled);
      confirmImport(modal);
      assert.equal(writes, 1, 'double click does not enqueue another import');
      firstWrite.reject(new Error('Permission denied'));
      await tick();
      assert.deepEqual(plugin.settings, before, `${kind}: restore previous settings`);
      assert.equal(activeLanguage(), language);
      assert.equal(imported, 0);
      assert.equal(refreshes(), 0);
      assert.equal(modal.modalEl.isConnected, true);
      assert.equal(modal.contentEl.querySelector<HTMLButtonElement>('.mod-cta')!.disabled, false);
      assert.equal(modal.contentEl.querySelector('.crt-transfer-status')!.textContent, t('notice.saveFailed'));
      assert.deepEqual(Notice.messages, [t('notice.saveFailed')]);
      confirmImport(modal);
      await tick();
      assert.equal(writes, 2);
      assert.equal(imported, 1);
      assert.equal(refreshes(), 1);
      assert.equal(modal.modalEl.isConnected, false);
      assert.deepEqual(persisted, plugin.settings);
      if (kind === 'panels') {
        assert.equal(plugin.settings.tabs[0].name, 'Imported tab');
        assert.deepEqual(plugin.settings.chains, before.chains);
        assert.equal(activeLanguage(), 'ru');
        setLanguage('auto');
      } else {
        assert.deepEqual(plugin.settings.chains.map(item => item.name), kind === 'merge' ? ['Existing', 'Imported'] : ['Imported']);
      }
    }

    // The last selected settings file wins even when an earlier read finishes later.
    {
      const { plugin, refreshes } = fixture();
      const modal = new ImportSettingsModal(plugin.app, plugin);
      modal.open();
      const readA = deferred<string>();
      const readB = deferred<string>();
      const dataA = createDefaultConfig();
      dataA.tabs[0].name = 'Imported A';
      const dataB = createDefaultConfig();
      dataB.tabs[0].name = 'Imported B';
      const jsonA = serializeSettings(dataA, '0.9.2');
      const jsonB = serializeSettings(dataB, '0.9.2');
      chooseFile(modal, { name: 'a.json', size: jsonA.length, text: () => readA.promise });
      chooseFile(modal, { name: 'b.json', size: jsonB.length, text: () => readB.promise });
      readB.resolve(jsonB);
      await tick();
      const textarea = modal.contentEl.querySelector<HTMLTextAreaElement>('textarea')!;
      const status = modal.contentEl.querySelector<HTMLElement>('.crt-transfer-status')!;
      const action = modal.contentEl.querySelector<HTMLButtonElement>('.mod-cta')!;
      assert.equal(textarea.value, jsonB);
      assert.equal(status.textContent, t('import.valid'));
      assert.equal(action.disabled, false);
      readA.resolve(jsonA);
      await tick();
      assert.equal(textarea.value, jsonB);
      assert.equal(status.textContent, t('import.valid'));
      assert.equal(action.disabled, false);
      for (const input of modal.contentEl.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) input.checked = false;
      confirmImport(modal);
      await tick();
      assert.equal(plugin.settings.tabs[0].name, 'Imported B');
      assert.equal(refreshes(), 1);
      assert.equal(modal.modalEl.isConnected, false);
      setLanguage('auto');
    }

    // A late failed read from an older file choice does not replace the valid newer preview.
    {
      const { plugin } = fixture();
      const modal = new ImportSettingsModal(plugin.app, plugin);
      modal.open();
      const readA = deferred<string>();
      const readB = deferred<string>();
      const dataB = createDefaultConfig();
      dataB.tabs[0].name = 'Imported B';
      const jsonB = serializeSettings(dataB, '0.9.2');
      chooseFile(modal, { name: 'a.json', size: 10, text: () => readA.promise });
      chooseFile(modal, { name: 'b.json', size: jsonB.length, text: () => readB.promise });
      readB.resolve(jsonB);
      await tick();
      const status = modal.contentEl.querySelector<HTMLElement>('.crt-transfer-status')!;
      const action = modal.contentEl.querySelector<HTMLButtonElement>('.mod-cta')!;
      const textarea = modal.contentEl.querySelector<HTMLTextAreaElement>('textarea')!;
      assert.equal(status.textContent, t('import.valid'));
      assert.equal(action.disabled, false);
      readA.reject(new Error('Cannot read A'));
      await tick();
      assert.equal(textarea.value, jsonB);
      assert.equal(status.textContent, t('import.valid'));
      assert.equal(status.classList.contains('is-error'), false);
      assert.equal(action.disabled, false);
      assert.equal(modal.modalEl.isConnected, true);
      modal.close();
    }

    // Manual JSON input invalidates an in-flight file read.
    {
      const { plugin } = fixture();
      const modal = new ImportSettingsModal(plugin.app, plugin);
      modal.open();
      const readA = deferred<string>();
      chooseFile(modal, { name: 'a.json', size: 10, text: () => readA.promise });
      const manualData = createDefaultConfig();
      manualData.tabs[0].name = 'Manual paste';
      const manualJson = serializeSettings(manualData, '0.9.2');
      const textarea = modal.contentEl.querySelector<HTMLTextAreaElement>('textarea')!;
      textarea.value = manualJson;
      textarea.dispatchEvent(new window.Event('input'));
      await new Promise(resolve => setTimeout(resolve, 220));
      assert.equal(modal.contentEl.querySelector('.crt-transfer-status')?.textContent, t('import.valid'));
      readA.resolve(serializeSettings(createDefaultConfig(), '0.9.2'));
      await tick();
      assert.equal(textarea.value, manualJson);
      assert.equal(modal.contentEl.querySelector('.crt-transfer-status')?.textContent, t('import.valid'));
      assert.equal(modal.contentEl.querySelector<HTMLButtonElement>('.mod-cta')!.disabled, false);
      for (const input of modal.contentEl.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) input.checked = false;
      confirmImport(modal);
      await tick();
      assert.equal(plugin.settings.tabs[0].name, 'Manual paste');
      assert.equal(modal.modalEl.isConnected, false);
    }

    // Selecting an oversized file invalidates an earlier pending read.
    {
      const { plugin } = fixture();
      const modal = new ImportSettingsModal(plugin.app, plugin);
      modal.open();
      const readA = deferred<string>();
      chooseFile(modal, { name: 'a.json', size: 10, text: () => readA.promise });
      const json = serializeSettings(createDefaultConfig(), '0.9.2');
      chooseFile(modal, { name: 'huge.json', size: 2_000_001, text: () => Promise.resolve(json) });
      readA.resolve(json);
      await tick();
      assert.equal(modal.contentEl.querySelector('.crt-transfer-status')?.textContent, t('import.errorTooLarge'));
      assert.equal(modal.contentEl.querySelector<HTMLTextAreaElement>('textarea')!.value, '');
      assert.equal(modal.contentEl.querySelector<HTMLButtonElement>('.mod-cta')!.disabled, true);
      modal.close();
    }

    // Closing cancels an in-flight file read.
    {
      const { plugin } = fixture();
      const modal = new ImportSettingsModal(plugin.app, plugin);
      modal.open();
      const readA = deferred<string>();
      chooseFile(modal, { name: 'a.json', size: 10, text: () => readA.promise });
      modal.close();
      readA.reject(new Error('Late read failure'));
      await tick();
      assert.equal(modal.modalEl.isConnected, false);
      assert.equal(modal.contentEl.querySelector('textarea'), null);
    }

    // Confirmation applies only the exact settings file preview the user confirmed.
    {
      const { plugin } = fixture();
      const modal = new ImportSettingsModal(plugin.app, plugin);
      modal.open();
      const dataA = createDefaultConfig();
      dataA.tabs[0].name = 'Confirmed A';
      const dataB = createDefaultConfig();
      dataB.tabs[0].name = 'Confirmed B';
      const jsonA = serializeSettings(dataA, '0.9.2');
      const jsonB = serializeSettings(dataB, '0.9.2');
      const before = structuredClone(plugin.settings);
      let writes = 0;
      let persisted: PluginData | null = null;
      plugin.saveData = async data => {
        writes += 1;
        persisted = data;
      };
      await loadJson(modal, jsonA);
      modal.contentEl.querySelector<HTMLButtonElement>('.mod-cta')!.click();
      const confirmA = document.querySelector<HTMLButtonElement>('.crt-confirm-modal .mod-cta');
      assert.ok(confirmA);
      await loadJson(modal, jsonB);
      confirmA.click();
      await tick();
      assert.equal(writes, 0);
      assert.equal(persisted, null);
      assert.deepEqual(plugin.settings, before);
      assert.equal(modal.modalEl.isConnected, true);
      assert.equal(document.querySelector('.crt-confirm-modal'), null);
      modal.contentEl.querySelector<HTMLButtonElement>('.mod-cta')!.click();
      const confirmB = document.querySelector<HTMLButtonElement>('.crt-confirm-modal .mod-cta');
      assert.ok(confirmB);
      confirmB.click();
      await tick();
      assert.equal(writes, 1);
      assert.equal(persisted?.tabs[0].name, 'Confirmed B');
      assert.equal(plugin.settings.tabs[0].name, 'Confirmed B');
      assert.equal(modal.modalEl.isConnected, false);
    }

    // Replace confirmation applies only the displayed replacement; stale confirmations do nothing.
    {
      const { plugin, refreshes } = fixture();
      plugin.settings.chains = [chain('Existing')];
      let imported = 0;
      const modal = new ImportChainsModal(plugin.app, plugin, () => { imported += 1; });
      modal.open();
      const replaceRadio = modal.contentEl.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1];
      replaceRadio.checked = true;
      replaceRadio.dispatchEvent(new window.Event('change'));
      const jsonA = serializeChains([chain('Replace A')], '0.9.2');
      const jsonB = serializeChains([chain('Replace B')], '0.9.2');
      let writes = 0;
      let persisted: PluginData | null = null;
      plugin.saveData = async data => {
        writes += 1;
        persisted = data;
      };
      const before = structuredClone(plugin.settings);
      await loadJson(modal, jsonA);
      modal.contentEl.querySelector<HTMLButtonElement>('.mod-cta')!.click();
      const confirmA = document.querySelector<HTMLButtonElement>('.crt-confirm-modal .mod-cta');
      assert.ok(confirmA);
      await loadJson(modal, jsonB);
      confirmA.click();
      await tick();
      assert.equal(writes, 0);
      assert.equal(persisted, null);
      assert.deepEqual(plugin.settings, before);
      assert.equal(imported, 0);
      assert.equal(modal.modalEl.isConnected, true);
      assert.equal(document.querySelector('.crt-confirm-modal'), null);
      modal.contentEl.querySelector<HTMLButtonElement>('.mod-cta')!.click();
      const confirmB = document.querySelector<HTMLButtonElement>('.crt-confirm-modal .mod-cta');
      assert.ok(confirmB);
      confirmB.click();
      await tick();
      assert.equal(writes, 1);
      assert.deepEqual(persisted?.chains.map(item => item.name), ['Replace B']);
      assert.deepEqual(plugin.settings.chains.map(item => item.name), ['Replace B']);
      assert.equal(imported, 1);
      assert.equal(refreshes(), 1);
      assert.equal(modal.modalEl.isConnected, false);
    }

    // The latest selected chains file wins; deferred reads settle in the opposite order.
    {
      const { plugin, refreshes } = fixture();
      plugin.settings.chains = [chain('Existing')];
      let imported = 0;
      const modal = new ImportChainsModal(plugin.app, plugin, () => { imported += 1; });
      modal.open();
      const readA = deferred<string>();
      const readB = deferred<string>();
      const jsonA = serializeChains([chain('Chain A')], '0.9.2');
      const jsonB = serializeChains([chain('Chain B')], '0.9.2');
      chooseFile(modal, { name: 'chains-a.json', size: jsonA.length, text: () => readA.promise });
      chooseFile(modal, { name: 'chains-b.json', size: jsonB.length, text: () => readB.promise });
      readB.resolve(jsonB);
      await tick();
      const textarea = modal.contentEl.querySelector<HTMLTextAreaElement>('textarea')!;
      const status = modal.contentEl.querySelector<HTMLElement>('.crt-transfer-status')!;
      const preview = modal.contentEl.querySelector<HTMLElement>('.crt-transfer-preview')!;
      const action = modal.contentEl.querySelector<HTMLButtonElement>('.mod-cta')!;
      assert.equal(textarea.value, jsonB);
      assert.equal(status.textContent, t('chainsImport.valid'));
      assert.ok(preview.textContent?.includes('Chain B'));
      assert.ok(!preview.textContent?.includes('Chain A'));
      assert.equal(action.disabled, false);
      readA.resolve(jsonA);
      await tick();
      assert.equal(textarea.value, jsonB);
      assert.equal(status.textContent, t('chainsImport.valid'));
      assert.ok(preview.textContent?.includes('Chain B'));
      assert.ok(!preview.textContent?.includes('Chain A'));
      assert.equal(action.disabled, false);
      for (const input of modal.contentEl.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) input.checked = false;
      confirmImport(modal);
      await tick();
      assert.deepEqual(plugin.settings.chains.map(item => item.name), ['Existing', 'Chain B']);
      assert.equal(imported, 1);
      assert.equal(refreshes(), 1);
      assert.equal(modal.modalEl.isConnected, false);
    }

    // A late failed chains read from an older file choice leaves the newer preview intact.
    {
      const { plugin } = fixture();
      const modal = new ImportChainsModal(plugin.app, plugin);
      modal.open();
      const readA = deferred<string>();
      const readB = deferred<string>();
      const jsonB = serializeChains([chain('Chain B')], '0.9.2');
      chooseFile(modal, { name: 'chains-a.json', size: 10, text: () => readA.promise });
      chooseFile(modal, { name: 'chains-b.json', size: jsonB.length, text: () => readB.promise });
      readB.resolve(jsonB);
      await tick();
      const textarea = modal.contentEl.querySelector<HTMLTextAreaElement>('textarea')!;
      const status = modal.contentEl.querySelector<HTMLElement>('.crt-transfer-status')!;
      const preview = modal.contentEl.querySelector<HTMLElement>('.crt-transfer-preview')!;
      const action = modal.contentEl.querySelector<HTMLButtonElement>('.mod-cta')!;
      readA.reject(new Error('Cannot read chains A'));
      await tick();
      assert.equal(textarea.value, jsonB);
      assert.equal(status.textContent, t('chainsImport.valid'));
      assert.equal(status.classList.contains('is-error'), false);
      assert.ok(preview.textContent?.includes('Chain B'));
      assert.ok(!preview.textContent?.includes('Chain A'));
      assert.equal(action.disabled, false);
      modal.close();
    }

    // Manual chain JSON input invalidates an in-flight file read.
    {
      const { plugin } = fixture();
      const modal = new ImportChainsModal(plugin.app, plugin);
      modal.open();
      const readA = deferred<string>();
      chooseFile(modal, { name: 'chains-a.json', size: 10, text: () => readA.promise });
      const manualJson = serializeChains([chain('Manual Chain')], '0.9.2');
      const textarea = modal.contentEl.querySelector<HTMLTextAreaElement>('textarea')!;
      textarea.value = manualJson;
      textarea.dispatchEvent(new window.Event('input'));
      await new Promise(resolve => setTimeout(resolve, 220));
      assert.equal(modal.contentEl.querySelector('.crt-transfer-status')?.textContent, t('chainsImport.valid'));
      assert.ok(modal.contentEl.querySelector('.crt-transfer-preview')?.textContent?.includes('Manual Chain'));
      readA.resolve(serializeChains([chain('Chain A')], '0.9.2'));
      await tick();
      assert.equal(textarea.value, manualJson);
      assert.equal(modal.contentEl.querySelector('.crt-transfer-status')?.textContent, t('chainsImport.valid'));
      assert.ok(modal.contentEl.querySelector('.crt-transfer-preview')?.textContent?.includes('Manual Chain'));
      assert.ok(!modal.contentEl.querySelector('.crt-transfer-preview')?.textContent?.includes('Chain A'));
      assert.equal(modal.contentEl.querySelector<HTMLButtonElement>('.mod-cta')!.disabled, false);
      for (const input of modal.contentEl.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) input.checked = false;
      confirmImport(modal);
      await tick();
      assert.deepEqual(plugin.settings.chains.map(item => item.name), ['Manual Chain']);
      assert.equal(modal.modalEl.isConnected, false);
    }

    // Closing cancels an in-flight chains file read.
    {
      const { plugin } = fixture();
      const modal = new ImportChainsModal(plugin.app, plugin);
      modal.open();
      const readA = deferred<string>();
      chooseFile(modal, { name: 'chains-a.json', size: 10, text: () => readA.promise });
      modal.close();
      readA.reject(new Error('Late chains read failure'));
      await tick();
      assert.equal(modal.modalEl.isConnected, false);
      assert.equal(modal.contentEl.querySelector('textarea'), null);
    }

    // The chain editor stays open with the draft intact until persistence succeeds.
    {
      const { plugin } = fixture();
      plugin.settings.chains = [chain('Original')];
      let writes = 0;
      plugin.saveData = async () => { if (++writes === 1) throw new Error('Read-only'); };
      const page = new ChainsSettingsPage(plugin);
      page.display();
      Array.from(page.containerEl.querySelectorAll('button')).find(button => button.textContent === 'Edit…')!.click();
      const modal = document.querySelector<HTMLElement>('.crt-chain-editor-modal')!;
      assert.ok(modal);
      const input = modal.querySelector<HTMLInputElement>('input[type="text"]')!;
      input.value = 'Edited';
      input.dispatchEvent(new win.Event('input'));
      modal.querySelector<HTMLButtonElement>('.mod-cta')!.click();
      await tick();
      assert.equal(plugin.settings.chains[0].name, 'Original');
      assert.equal(modal.isConnected, true);
      assert.equal(input.value, 'Edited');
      modal.querySelector<HTMLButtonElement>('.mod-cta')!.click();
      await tick();
      assert.equal(plugin.settings.chains[0].name, 'Edited');
      assert.equal(modal.isConnected, false);
      plugin.saveData = async () => { throw new Error('Read-only'); };
      Array.from(page.containerEl.querySelectorAll('button')).find(button => button.textContent === 'Delete')!.click();
      document.querySelector<HTMLButtonElement>('.crt-confirm-modal .mod-cta')!.click();
      await tick();
      assert.equal(plugin.settings.chains.length, 1);
      assert.equal(plugin.settings.chains[0].name, 'Edited');
    }

    // Failed reset and history cleanup leave the user's existing configuration available.
    {
      const { plugin, refreshes } = fixture();
      plugin.settings.tabs[0].name = 'My layout';
      const before = structuredClone(plugin.settings);
      plugin.saveData = async () => { throw new Error('Read-only'); };
      const tab = new CustomRibbonToolbarSettingTab(plugin.app, plugin);
      const group = tab.getSettingDefinitions().find(item => 'type' in item && item.type === 'group');
      assert.ok(group && 'items' in group);
      const general = group.items.find(item => 'name' in item && item.name === t('settings.general'));
      assert.ok(general && 'page' in general && general.page);
      const resetPage = general.page();
      resetPage.display();
      const resetButton = Array.from(resetPage.containerEl.querySelectorAll('button'))
        .find(button => button.textContent === t('settings.reset'));
      assert.ok(resetButton);
      resetButton.click();
      document.querySelector<HTMLButtonElement>('.crt-confirm-modal .mod-cta')!.click();
      await tick();
      assert.deepEqual(plugin.settings, before);
      assert.equal(refreshes(), 0);
    }
    {
      const editor = new MockEditor('alpha');
      select(editor, 0, 5);
      const { ctx, plugin } = actionFixture(editor);
      const recent = [{ prefix: '[', suffix: ']' }];
      plugin.settings.wrap.recent = recent;
      plugin.saveData = async () => { throw new Error('Read-only'); };
      const pending = runWrap(ctx);
      const modal = document.querySelector<HTMLElement>('.crt-wrap-modal')!;
      const clear = Array.from(modal.querySelectorAll('button')).find(button => button.textContent === t('settings.clearRecent'))!;
      clear.click();
      await tick();
      assert.deepEqual(plugin.settings.wrap.recent, recent);
      assert.equal(clear.isConnected, true);
      assert.equal(clear.disabled, false);
      modal.querySelector<HTMLButtonElement>('.crt-modal-button:not(.mod-cta)')!.click();
      await pending;
    }

    // Reset rollback cancels a dependent snapshot and a later save persists the restored layout.
    {
      const { plugin, refreshes } = fixture();
      plugin.settings.tabs[0].name = 'My layout';
      const before = structuredClone(plugin.settings);
      const writes: Array<{ data: PluginData; done: ReturnType<typeof deferred<void>> }> = [];
      plugin.saveData = data => {
        const done = deferred<void>();
        writes.push({ data, done });
        return done.promise;
      };
      const tab = new CustomRibbonToolbarSettingTab(plugin.app, plugin);
      const group = tab.getSettingDefinitions().find(item => 'type' in item && item.type === 'group');
      assert.ok(group && 'items' in group);
      const general = group.items.find(item => 'name' in item && item.name === t('settings.general'));
      assert.ok(general && 'page' in general && general.page);
      const resetPage = general.page();
      resetPage.display();
      const resetButton = Array.from(resetPage.containerEl.querySelectorAll('button'))
        .find(button => button.textContent === t('settings.reset'));
      assert.ok(resetButton);
      resetButton.click();
      document.querySelector<HTMLButtonElement>('.crt-confirm-modal .mod-cta')!.click();
      await tick();
      assert.equal(writes.length, 1);
      plugin.settings.lastTabId = 'insert';
      const queued = plugin.saveSettings();
      writes[0].done.reject(new Error('Disk full'));
      assert.equal(await queued, false);
      await tick();
      assert.equal(writes.length, 1, 'the dependent reset snapshot is not written');
      assert.deepEqual(plugin.settings, before);
      assert.equal(plugin.settings.tabs[0].name, 'My layout');
      assert.equal(refreshes(), 0);
      const retry = plugin.saveSettings();
      await tick();
      assert.equal(writes.length, 2);
      assert.deepEqual(writes[1].data, before);
      writes[1].done.resolve();
      assert.equal(await retry, true);
    }

    // A failed panels import write cancels a dependent snapshot and restores the previous panels.
    {
      const { plugin, refreshes } = fixture();
      plugin.settings.tabs[0].name = 'Original layout';
      const before = structuredClone(plugin.settings);
      const modal = new ImportSettingsModal(plugin.app, plugin);
      modal.open();
      const importedData = createDefaultConfig();
      importedData.tabs[0].name = 'Imported layout';
      await loadJson(modal, serializeSettings(importedData, '0.9.2'));
      const writes: Array<{ data: PluginData; done: ReturnType<typeof deferred<void>> }> = [];
      plugin.saveData = data => {
        const done = deferred<void>();
        writes.push({ data, done });
        return done.promise;
      };
      confirmImport(modal);
      await tick();
      assert.equal(writes.length, 1);
      assert.equal(plugin.settings.tabs[0].name, 'Imported layout');
      plugin.settings.lastTabId = 'changed-tab';
      const queued = plugin.saveSettings();
      writes[0].done.reject(new Error('Permission denied'));
      assert.equal(await queued, false);
      await tick();
      assert.equal(writes.length, 1, 'the dependent panel snapshot is not written');
      assert.deepEqual(plugin.settings, before);
      assert.equal(modal.modalEl.isConnected, true);
      assert.equal(refreshes(), 0);
      const retry = plugin.saveSettings();
      await tick();
      assert.equal(writes.length, 2);
      assert.deepEqual(writes[1].data, before);
      writes[1].done.resolve();
      assert.equal(await retry, true);
      modal.close();
    }

    // A failed chains import write cancels a dependent snapshot and restores the previous chains.
    {
      const { plugin, refreshes } = fixture();
      plugin.settings.chains = [chain('Existing')];
      plugin.settings.lastTabId = 'home';
      const beforeChains = structuredClone(plugin.settings.chains);
      const modal = new ImportChainsModal(plugin.app, plugin);
      modal.open();
      await loadJson(modal, serializeChains([chain('Imported')], '0.9.2'));
      const writes: Array<{ data: PluginData; done: ReturnType<typeof deferred<void>> }> = [];
      plugin.saveData = data => {
        const done = deferred<void>();
        writes.push({ data, done });
        return done.promise;
      };
      confirmImport(modal);
      await tick();
      assert.equal(writes.length, 1);
      assert.deepEqual(plugin.settings.chains.map(item => item.name), ['Existing', 'Imported']);
      plugin.settings.lastTabId = 'insert';
      const queued = plugin.saveSettings();
      writes[0].done.reject(new Error('Permission denied'));
      assert.equal(await queued, false);
      await tick();
      assert.equal(writes.length, 1, 'the dependent chains snapshot is not written');
      assert.deepEqual(plugin.settings.chains, beforeChains);
      assert.equal(modal.modalEl.isConnected, true);
      assert.equal(refreshes(), 0);
      const retry = plugin.saveSettings();
      await tick();
      assert.equal(writes.length, 2);
      assert.deepEqual(writes[1].data.chains, beforeChains);
      writes[1].done.resolve();
      assert.equal(await retry, true);
      modal.close();
    }

    // Completing a queued write after unload must not reopen dialogs or show success.
    {
      const { plugin, refreshes } = fixture();
      const modal = new ImportChainsModal(plugin.app, plugin);
      modal.open();
      await loadJson(modal, serializeChains([chain('Imported')], '0.9.0'));
      const done = deferred<void>();
      plugin.saveData = () => done.promise;
      Notice.messages.length = 0;
      confirmImport(modal);
      await tick();
      plugin.onunload();
      done.resolve();
      await tick();
      assert.equal(modal.modalEl.isConnected, false);
      assert.equal(refreshes(), 0);
      assert.deepEqual(Notice.messages, []);
      assert.equal(await plugin.saveSettings(), false, 'new saves are rejected after unload');
    }
  } finally {
    console.error = originalError;
    dom.window.close();
  }
  console.log('ALL SETTINGS SAVE TESTS PASS');
}

void main().catch(error => { console.error(error); process.exitCode = 1; });

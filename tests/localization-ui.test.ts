import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { Notice } from 'obsidian';
import { activeLanguage, localizedDateTime, onLanguageChange, setLanguage, t } from '../src/i18n';
import { showPreview } from '../src/modals/preview';
import { ImportSettingsModal } from '../src/modals/import-settings';
import { ImportChainsModal } from '../src/modals/import-chains';
import { ChainEditorModal } from '../src/modals/chain-editor';
import { BuiltinPickerModal } from '../src/pickers/builtin';
import { createButton, updateButtonAvailability } from '../src/bar/button';
import { openTableGridPicker } from '../src/actions/table-grid';
import { runBuiltin } from '../src/actions/execute';
import { runTransform, type TransformActionDefinition } from '../src/actions/run-transform';
import { getBuiltin } from '../src/actions/builtin';
import { MAX_INPUT_LENGTH } from '../src/actions/transform';
import { formatHotkey } from '../src/utils/hotkeys';
import { serializeSettings } from '../src/config/transfer';
import { actionFixture } from './action-context';
import { MockEditor } from './editor-stub';
import { installDomFactories } from './obsidian-dom';

const tick = () => new Promise(resolve => setTimeout(resolve, 0));

async function main(): Promise<void> {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true });
  const win = dom.window;
  installDomFactories(win);
  Object.assign(globalThis, { window: win, document: win.document, Node: win.Node, Element: win.Element, HTMLElement: win.HTMLElement });
  win.HTMLElement.prototype.addClass = function (...classes: string[]): void { this.classList.add(...classes); };
  win.HTMLElement.prototype.removeClass = function (...classes: string[]): void { this.classList.remove(...classes); };
  win.HTMLElement.prototype.setText = function (value: string): void { this.textContent = value; };
  win.HTMLElement.prototype.empty = function (): void { this.replaceChildren(); };

  for (const language of ['ru', 'en'] as const) {
    setLanguage(language);
    const { ctx, plugin, view } = actionFixture(new MockEditor('text'));
    plugin.settings.language = language;
    plugin.refreshBars = () => {};
    plugin.refreshActiveStates = () => {};

    // Setting pages use localized names rather than page ids or unsupported aliases.
    {
      const { CustomRibbonToolbarSettingTab } = await import('../src/settings/tab');
      const { ChainsSettingsPage } = await import('../src/settings/chains-page');
      const tab = new CustomRibbonToolbarSettingTab(ctx.app, plugin);
      let updateCalls = 0;
      tab.update = () => { updateCalls += 1; };
      const group = tab.getSettingDefinitions().find(item => 'type' in item && item.type === 'group');
      assert.ok(group && 'items' in group);
      const pages = group.items.filter(item => 'type' in item && item.type === 'page');
      assert.deepEqual(
        pages.map(page => page.name),
        [
          t('settings.general'),
          t('settings.advanced'),
          t('settings.commandsPage'),
          t('settings.readingPage'),
          t('settings.floatingPage'),
          t('settings.searchPage'),
          t('settings.chainsPage'),
        ],
      );
      for (const page of pages) {
        assert.equal('id' in page, false);
        assert.equal('aliases' in page, false);
        assert.ok(
          ('items' in page && Array.isArray(page.items))
          || ('page' in page && typeof page.page === 'function'),
        );
      }

      const general = pages[0];
      assert.ok('page' in general && typeof general.page === 'function');
      const generalPage = general.page();
      const backButton = document.createElement('button');
      const heading = document.createElement('div');
      heading.className = 'setting-page-title';
      generalPage.titlebarEl.appendChild(backButton);
      generalPage.titlebarEl.appendChild(heading);
      let displayCalls = 0;
      const renderPage = generalPage.display.bind(generalPage);
      generalPage.display = () => { displayCalls += 1; renderPage(); };
      generalPage.display();
      const chainsPage = new ChainsSettingsPage(plugin);
      let chainsDisplayCalls = 0;
      const renderChains = chainsPage.display.bind(chainsPage);
      chainsPage.display = () => { chainsDisplayCalls += 1; renderChains(); };
      chainsPage.display();
      const container = generalPage.containerEl;
      const changeLanguage = (generalPage as typeof generalPage & {
        changeLanguage(value: string): Promise<void>;
      }).changeLanguage;
      await changeLanguage.call(generalPage, 'en');
      await tick();
      assert.equal(updateCalls, 1, 'changing language refreshes the cached navigation definitions');
      assert.equal(displayCalls, 2, `changing language rerenders the active page in place (${displayCalls})`);
      assert.equal(chainsDisplayCalls, 2, 'other open settings pages follow the selected language');
      assert.ok(chainsPage.containerEl.textContent?.includes(t('settings.chainsEmpty')));
      assert.equal(plugin.settings.language, 'en');
      assert.equal(generalPage.containerEl, container, 'language changes rerender the active page in place');
      assert.equal(generalPage.title, t('settings.general'));
      assert.equal(generalPage.titlebarEl.contains(backButton), true, 'page rerender keeps the host title bar');
      assert.equal(heading.textContent, t('settings.general'), 'page title follows the selected language');
      generalPage.hide();
      chainsPage.hide();
      await changeLanguage.call(generalPage, 'ru');
      assert.equal(displayCalls, 3, 'cached settings pages stay localized while hidden');
      assert.equal(chainsDisplayCalls, 3, 'cached sub-pages stay localized while hidden');
      assert.ok(chainsPage.containerEl.textContent?.includes(t('settings.chainsEmpty')));
      assert.equal(heading.textContent, t('settings.general'));
    }

    // Read failures and invalid JSON must have distinct user-facing messages.
    for (const kind of ['settings', 'chains'] as const) {
      const modal = kind === 'settings' ? new ImportSettingsModal(ctx.app, plugin) : new ImportChainsModal(ctx.app, plugin);
      modal.open();
      const input = modal.contentEl.querySelector<HTMLInputElement>('input[type="file"]')!;
      for (const failedRead of [true, false]) {
        Object.defineProperty(input, 'files', { configurable: true, value: [{
          name: 'example.json', size: 10,
          text: () => failedRead ? Promise.reject(new Error('Cannot read')) : Promise.resolve('{bad json'),
        }] });
        input.dispatchEvent(new win.Event('change'));
        await tick();
        const expected = kind === 'settings'
          ? t(failedRead ? 'import.errorReadFailed' : 'import.errorInvalidJson')
          : t(failedRead ? 'chainsImport.errorReadFailed' : 'chainsImport.errorInvalidJson');
        assert.equal(modal.contentEl.querySelector('.crt-transfer-status')!.textContent, expected);
        assert.equal(modal.contentEl.querySelector<HTMLButtonElement>('.mod-cta')!.disabled, true);
      }
      modal.close();
    }

    // Imported language reaches listeners only after a successful settings save.
    {
      const modal = new ImportSettingsModal(ctx.app, plugin);
      modal.open();
      const data = structuredClone(plugin.settings);
      data.language = language === 'en' ? 'ru' : 'en';
      const exported = JSON.parse(serializeSettings(data, '0.9.1'));
      exported.exportedAt = '2026-12-17T10:30:00.000Z';
      const textarea = modal.contentEl.querySelector('textarea')!;
      textarea.value = JSON.stringify(exported);
      textarea.dispatchEvent(new win.Event('input'));
      await new Promise(resolve => setTimeout(resolve, 230));
      assert.ok(modal.contentEl.textContent?.includes(localizedDateTime(exported.exportedAt)));
      const checks = modal.contentEl.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
      checks[0].checked = true;
      checks[1].checked = false;
      const seen: string[] = [];
      const unsubscribe = onLanguageChange(() => seen.push(activeLanguage()));
      modal.contentEl.querySelector<HTMLButtonElement>('.mod-cta')!.click();
      document.querySelector<HTMLButtonElement>('.crt-confirm-modal .mod-cta')!.click();
      await tick();
      assert.deepEqual(seen, [data.language]);
      unsubscribe();
      setLanguage(language);
    }

    const before = Array.from({ length: 201 }, (_, index) => String(index)).join('\n');
    for (const readOnly of [false, true]) {
      const pending = showPreview({ app: ctx.app, titleKey: 'preview.title', before, after: 'after', stats: { count: 1 }, readOnly });
      const modal = document.querySelector('.crt-preview-modal')!;
      assert.ok(modal.textContent?.includes(t('preview.truncated', { count: 200 })));
      if (readOnly) {
        assert.equal(modal.querySelector('.mod-cta'), null);
        const close = modal.querySelector<HTMLButtonElement>('button')!;
        assert.equal(close.textContent, t('common.close'));
        close.click();
        assert.equal(await pending, false);
      } else {
        const apply = modal.querySelector<HTMLButtonElement>('.mod-cta')!;
        assert.equal(apply.textContent, t('preview.apply'));
        apply.click();
        assert.equal(await pending, true);
      }
    }

    const picker = new BuiltinPickerModal(ctx.app, { onSelect: () => {} });
    picker.open();
    const search = picker.contentEl.querySelector('input')!;
    assert.equal(search.placeholder, t('picker.builtinSearch'));
    search.value = 'no-action-with-this-name';
    search.dispatchEvent(new win.Event('input'));
    assert.equal(picker.contentEl.querySelector('.crt-picker-empty')!.textContent, t('picker.builtinEmpty'));
    picker.close();

    for (const [builtinId, key] of [
      ['clipboard-cut', 'notice.selectionRequired'],
      ['table-sort-asc', 'notice.tableRequired'],
    ] as const) {
      assert.ok(getBuiltin(builtinId));
      const button = createButton(view.containerEl, {
        plugin, view: ctx.view,
        config: { id: builtinId, kind: 'builtin', builtinId, icon: 'command', size: 'small', hidden: false },
      });
      updateButtonAvailability(view.containerEl, ctx.view);
      button.dispatchEvent(new win.Event('mouseenter'));
      assert.ok(button.getAttribute('aria-label')?.includes(t(key)), builtinId);
      button.remove();
    }

    let chosen: number[] = [];
    const anchor = document.createElement('button');
    document.body.appendChild(anchor);
    openTableGridPicker(anchor, (columns, rows) => { chosen = [columns, rows]; });
    const cells = document.querySelectorAll<HTMLButtonElement>('.crt-table-grid-cell');
    assert.equal(cells[3].getAttribute('aria-label'), t('tableGrid.size', { columns: 4, rows: 2 }));
    // A direct click (without hover/pointerdown) must insert the announced size.
    cells[3].click();
    assert.deepEqual(chosen, [4, 2]);
    anchor.remove();
    assert.equal(formatHotkey({ modifiers: ['Ctrl'], key: ' ' }, false), `Ctrl+${t('hotkey.space')}`);
    assert.equal(localizedDateTime('invalid-date'), 'invalid-date');

    const originalError = console.error;
    console.error = () => {};
    try {
      for (const asyncFailure of [false, true]) {
        Notice.messages.length = 0;
        runBuiltin(plugin, ctx.view, {
          ...getBuiltin('undo')!,
          run: () => { if (asyncFailure) return Promise.reject(new Error('Failure')); throw new Error('Failure'); },
        }, view.containerEl);
        await tick();
        assert.deepEqual(Notice.messages, [t('notice.operationFailed')]);
      }
      const action: TransformActionDefinition = {
        builtinId: 'test-failure', commandId: 'test-failure', labelKey: 'button.replaceText',
        descriptionKey: 'desc.replaceText', icon: 'command', params: [], defaults: {},
        scope: 'selection-or-document-body', protection: {},
        transform: () => { throw new Error('Failure'); },
      };
      Notice.messages.length = 0;
      await runTransform(ctx, action);
      assert.deepEqual(Notice.messages, [t('notice.operationFailed')]);
      action.transform = scope => ({ok: true, changed: true, text: scope.text + '!', stats: {count: 1}});
      action.apply = () => { throw new Error('Failure'); };
      Notice.messages.length = 0;
      await runTransform(ctx, action);
      assert.deepEqual(Notice.messages, [t('notice.operationFailed')]);
    } finally {
      console.error = originalError;
    }

    // Failure before the first step should not render a fake step '?'.
    const mock = new MockEditor('x'.repeat(MAX_INPUT_LENGTH + 1));
    const app = { workspace: { getActiveViewOfType: () => ({ editor: mock }) } };
    const editor = new ChainEditorModal({
      app: app as never,
      chain: {id:'test', name:'Test', scope:'selection-or-document-body', steps: [{id:'one', builtinId:'transliterate', params:{}}]},
      onSave: () => {},
    });
    editor.open();
    Notice.messages.length = 0;
    Array.from(editor.contentEl.querySelectorAll('button')).find(button => button.textContent === t('settings.chainPreviewButton'))!.click();
    await tick();
    assert.ok(Notice.messages[0].startsWith(t('notice.chainPreviewFailedGeneral')));
    assert.ok(!Notice.messages[0].includes('?'));
    editor.close();
    view.containerEl.remove();
  }
  setLanguage('auto');
  dom.window.close();
  console.log('ALL LOCALIZATION UI TESTS PASS');
}

void main().catch(error => { console.error(error); process.exitCode = 1; });

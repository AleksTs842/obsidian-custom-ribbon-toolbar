import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { Notice } from 'obsidian';
import type { App } from 'obsidian';
import type { ChainConfig } from '../src/chains/types';
import '../src/actions/builtin';
import { ChainsSettingsPage } from '../src/settings/chains-page';
import { ChainEditorModal } from '../src/modals/chain-editor';
import { ExportChainsModal } from '../src/modals/export-chains';
import { ImportChainsModal } from '../src/modals/import-chains';
import { serializeChains } from '../src/chains/transfer';
import { openParamModal } from '../src/modals/params';
import { replaceTextAction } from '../src/actions/replace';
import { extractMatchesAction } from '../src/actions/extract';
import { runTransform } from '../src/actions/run-transform';
import { asEditor, MockEditor, select } from './editor-stub';
import { actionFixture } from './action-context';
import { installDomFactories } from './obsidian-dom';

function buttonByText(root: ParentNode, text: string): HTMLButtonElement {
  const found = Array.from(root.querySelectorAll('button'))
    .find(button => button.textContent?.trim() === text);
  assert.ok(found, `button "${text}"`);
  return found;
}

function byTitle(root: ParentNode, title: string): HTMLButtonElement {
  const found = root.querySelector<HTMLButtonElement>(`button[title="${title}"]`);
  assert.ok(found, `button titled "${title}"`);
  return found;
}

function makeChain(overrides: Partial<ChainConfig> = {}): ChainConfig {
  return {
    id: 'chain-1',
    name: '',
    scope: 'selection-or-block',
    preview: false,
    steps: [],
    ...overrides,
  };
}

async function main(): Promise<void> {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    pretendToBeVisual: true,
    url: 'http://localhost/',
  });
  const win = dom.window as unknown as Window & typeof globalThis;
  installDomFactories(win);
  Object.assign(globalThis, {
    window: win,
    document: win.document,
    Node: win.Node,
    Element: win.Element,
    HTMLElement: win.HTMLElement,
    Event: win.Event,
    MouseEvent: win.MouseEvent,
  });
  const proto = win.HTMLElement.prototype as unknown as Record<string, unknown>;
  proto.addClass = function (this: HTMLElement, cls: string): void { this.classList.add(cls); };
  proto.removeClass = function (this: HTMLElement, cls: string): void { this.classList.remove(cls); };
  proto.toggleClass = function (this: HTMLElement, cls: string, value?: boolean): void { this.classList.toggle(cls, value); };
  proto.empty = function (this: HTMLElement): void { this.replaceChildren(); };
  proto.setText = function (this: HTMLElement, text: string): void { this.textContent = text; };
  proto.appendText = function (this: HTMLElement, text: string): void { this.appendChild(this.ownerDocument.createTextNode(text)); };

  const mock = new MockEditor('12.01.2026');
  const app = {
    workspace: {
      getActiveViewOfType: () => ({ editor: asEditor(mock) }),
    },
  } as unknown as App;

  {
    const host = {
      app,
      settings: { chains: [] },
      saveSettings: async () => true,
      refreshBars: () => {},
    };
    const page = new ChainsSettingsPage(host as never);
    page.display();
    assert.equal(page.title, 'Chains');
    assert.ok(page.containerEl.querySelector('.crt-commands-empty'));
    assert.equal(buttonByText(page.containerEl, 'Add chain…').disabled, false);
    assert.equal(buttonByText(page.containerEl, 'Add example…').disabled, false);
    assert.equal(buttonByText(page.containerEl, 'Import chains…').disabled, false);
    assert.equal(buttonByText(page.containerEl, 'Export chains…').disabled, true);

    host.settings.chains = Array.from({ length: 20 }, (_, index) => makeChain({
      id: `chain-${index}`,
      name: `Chain ${index}`,
    })) as never;
    page.display();
    assert.equal(buttonByText(page.containerEl, 'Add chain…').disabled, true);
    assert.equal(buttonByText(page.containerEl, 'Add example…').disabled, true);
    assert.equal(buttonByText(page.containerEl, 'Export chains…').disabled, false);
  }

  {
    const host = {
      app,
      manifest: { version: '0.9.0' },
      settings: { chains: [] as ChainConfig[] },
      saves: 0,
      refreshes: 0,
      saveSettings: async function (this: { saves: number }): Promise<boolean> { this.saves += 1; return true; },
      refreshBars: function (this: { refreshes: number }): void { this.refreshes += 1; },
    };
    const page = new ChainsSettingsPage(host as never);
    page.display();
    buttonByText(page.containerEl, 'Add example…').click();

    assert.ok(document.querySelector('.crt-picker-modal'));
    assert.ok(document.body.textContent?.includes('Choose a chain example'));
    const exampleNames = Array.from(document.querySelectorAll('.crt-picker-item-name'))
      .map(element => element.textContent);
    assert.deepEqual(exampleNames, [
      'Russian typography (example)',
      'English typography (example)',
    ]);

    const english = Array.from(document.querySelectorAll<HTMLButtonElement>('.crt-picker-item'))
      .find(row => row.textContent?.includes('English typography (example)'));
    assert.ok(english);
    english.click();

    const modal = document.querySelector('.crt-chain-editor-modal');
    assert.ok(modal, 'chain editor opens for example');
    const name = modal.querySelector<HTMLInputElement>('input[type="text"]');
    assert.ok(name);
    assert.equal(name.value, 'English typography (example)');
    const stepNames = Array.from(modal.querySelectorAll('.crt-chain-step-name'))
      .map(element => element.textContent);
    assert.deepEqual(stepNames, [
      'Replace tabs with spaces',
      'Convert quotes and apostrophes',
      'Add spaces after punctuation',
      'Remove spaces before punctuation',
      'Replace hyphens with em dashes',
      'Adjust em dash spacing',
      'Collapse multiple spaces',
      'Remove trailing spaces',
    ]);
    const summaries = Array.from(modal.querySelectorAll('.crt-chain-step-summary'))
      .map(element => element.textContent);
    assert.ok(summaries[1]?.includes('Straight quotes'));
    assert.ok(summaries[1]?.includes('English (US)'));
    assert.ok(summaries[2]?.includes('Add spaces after punctuation') === false);
    assert.ok(summaries[2]?.includes('Period') === false, 'period flag off is hidden');
    assert.ok(
      summaries[5]?.includes('Spaces around em dash: No spaces (English style)'),
      'English dash style',
    );

    buttonByText(modal, 'Save').click();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(host.settings.chains.length, 1);
    assert.equal(host.settings.chains[0].name, 'English typography (example)');
    assert.equal(host.settings.chains[0].preview, true);
    assert.equal(host.settings.chains[0].scope, 'selection-or-block');
    assert.equal(host.settings.chains[0].steps.length, 8);
    assert.equal(host.saves, 1);
    assert.equal(host.refreshes, 1);
  }

  {
    const modal = new ExportChainsModal(app as never, {
      manifest: { version: '0.9.0' },
    } as never, [makeChain({
      name: 'Cleanup',
      steps: [{ id: 'step-1', builtinId: 'transliterate', params: {} }],
    })], true);
    modal.open();
    assert.equal(modal.titleEl.textContent, 'Export chain');
    assert.ok(modal.contentEl.querySelector('.crt-transfer-summary')?.textContent?.includes('Cleanup'));
    assert.ok(
      [...modal.contentEl.querySelectorAll<HTMLButtonElement>('button')]
        .some(button => button.textContent === 'Download JSON'),
    );
    modal.close();
  }

  {
    const host = {
      app,
      manifest: { version: '0.9.0' },
      settings: { chains: [] as ChainConfig[] },
      saves: 0,
      refreshes: 0,
      saveSettings: async function (this: { saves: number }): Promise<boolean> { this.saves += 1; return true; },
      refreshBars: function (this: { refreshes: number }): void { this.refreshes += 1; },
    };
    let imported = 0;
    const modal = new ImportChainsModal(app as never, host as never, () => { imported += 1; });
    modal.open();
    const textarea = modal.contentEl.querySelector<HTMLTextAreaElement>('.crt-transfer-textarea');
    assert.ok(textarea);
    if (textarea) {
      textarea.value = serializeChains([makeChain({
        id: 'source-chain',
        name: 'Imported chain',
        steps: [{ id: 'source-step', builtinId: 'transliterate', params: {} }],
      })], '0.9.0');
      textarea.dispatchEvent(new Event('input'));
    }
    await new Promise(resolve => setTimeout(resolve, 250));
    assert.equal(
      modal.contentEl.querySelector('.crt-transfer-status')?.textContent,
      'Chain file format recognized.',
    );
    const importAction = [...modal.contentEl.querySelectorAll<HTMLButtonElement>('button')]
      .find(button => button.textContent === 'Import');
    assert.ok(importAction);
    assert.equal(importAction?.disabled, false);
    importAction?.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(host.settings.chains.length, 1);
    assert.notEqual(host.settings.chains[0].id, 'source-chain');
    assert.equal(host.saves, 1);
    assert.equal(host.refreshes, 1);
    assert.equal(imported, 1);
    assert.ok(Notice.messages.includes('Chains imported: 1.'));
  }

  {
    const host = {
      app,
      manifest: { version: '0.9.0' },
      settings: {
        chains: Array.from({ length: 20 }, (_, index) => makeChain({
          id: `chain-${index}`,
          name: `Chain ${index}`,
        })),
      },
      saveSettings: async () => true,
      refreshBars: () => {},
    };
    const modal = new ImportChainsModal(app as never, host as never);
    modal.open();
    const textarea = modal.contentEl.querySelector<HTMLTextAreaElement>('.crt-transfer-textarea');
    assert.ok(textarea);
    if (textarea) {
      textarea.value = serializeChains([makeChain({ name: 'Extra' })], '0.9.0');
      textarea.dispatchEvent(new Event('input'));
    }
    await new Promise(resolve => setTimeout(resolve, 250));
    const importAction = [...modal.contentEl.querySelectorAll<HTMLButtonElement>('button')]
      .find(button => button.textContent === 'Import');
    assert.ok(importAction);
    assert.equal(importAction?.disabled, true);
    assert.ok(
      modal.contentEl.querySelector('.crt-transfer-status')?.textContent
        ?.includes('exceed the limit'),
    );

    const replace = [...modal.contentEl.querySelectorAll<HTMLInputElement>('input[type="radio"]')][1];
    assert.ok(replace);
    replace.checked = true;
    replace.dispatchEvent(new Event('change'));
    assert.equal(importAction?.disabled, false);
    modal.close();
  }

  {
    let saved: ChainConfig | null = null;
    const modal = new ChainEditorModal({
      app,
      chain: makeChain(),
      isNew: true,
      onSave: chain => { saved = chain; },
    });
    modal.open();

    const name = document.querySelector<HTMLInputElement>('.crt-chain-editor input[type="text"]');
    assert.ok(name);
    name.value = 'Cleanup';
    name.dispatchEvent(new Event('input'));

    Notice.messages.length = 0;
    buttonByText(document, 'Save').click();
    assert.equal(saved, null);
    assert.ok(Notice.messages.includes('Add at least one step.'));

    buttonByText(document, 'Add step…').click();
    const stepNames = Array.from(document.querySelectorAll('.crt-picker-item-name'))
      .map(element => element.textContent ?? '');
    const sortedStepNames = stepNames.slice().sort((left, right) =>
      left.localeCompare(right, undefined, { sensitivity: 'base', numeric: true }));
    assert.deepEqual(stepNames, sortedStepNames);

    const normalize = Array.from(document.querySelectorAll<HTMLButtonElement>('.crt-picker-item'))
      .find(row => row.textContent?.includes('Normalize dates'));
    assert.ok(normalize, 'step picker shows normalize dates');
    normalize.click();

    assert.equal(document.querySelectorAll('.crt-chain-step').length, 1);
    assert.ok(document.querySelector('.crt-chain-step-name')?.textContent?.includes('Normalize dates'));

    buttonByText(document, 'Add step…').click();
    const trailing = Array.from(document.querySelectorAll<HTMLButtonElement>('.crt-picker-item'))
      .find(row => row.textContent?.includes('Remove trailing spaces'));
    assert.ok(trailing, 'step picker shows cleanup');
    trailing.click();
    assert.equal(document.querySelectorAll('.crt-chain-step').length, 2);

    byTitle(document, 'Move down').click();
    const firstAfterMove = document.querySelector('.crt-chain-step .crt-chain-step-name');
    assert.ok(firstAfterMove?.textContent?.includes('Remove trailing spaces'));

    byTitle(document, 'Delete step').click();
    assert.equal(document.querySelectorAll('.crt-chain-step').length, 1);

    buttonByText(document, 'Save').click();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.ok(saved);
    assert.equal(saved.name, 'Cleanup');
    assert.equal(saved.preview, false);
    assert.equal(saved.steps.length, 1);
    assert.equal(saved.steps[0].builtinId, 'normalize-dates');
    assert.equal(saved.steps[0].params.format, 'yyyy-MM-dd');
  }

  {
    mock.text = '12.01.2026';
    mock.replaceCalls = 0;
    const modal = new ChainEditorModal({
      app,
      chain: makeChain({
        steps: [{
          id: 'step-1',
          builtinId: 'normalize-dates',
          params: { format: 'yyyy-MM-dd' },
        }],
      }),
      onSave: () => {},
    });
    modal.open();

    buttonByText(document, 'Preview').click();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.ok(document.querySelector('.crt-preview-text'), 'preview modal opens');
    assert.equal(document.querySelector('.crt-preview-modal .mod-cta'), null, 'draft preview cannot apply changes');
    const cancel = document.querySelector<HTMLButtonElement>('.crt-preview-modal .crt-modal-button:not(.mod-cta)');
    assert.ok(cancel);
    assert.equal(cancel.textContent, 'Close');
    cancel.click();
    await new Promise(resolve => setTimeout(resolve, 0));

    assert.equal(mock.text, '12.01.2026');
    assert.equal(mock.replaceCalls, 0);
    modal.close();
  }

  {
    const pending = openParamModal({
      app,
      titleKey: 'button.replaceText',
      specs: replaceTextAction.params,
      values: replaceTextAction.defaults,
    });

    const findTargetRow = (): HTMLElement | undefined =>
      Array.from(document.querySelectorAll<HTMLElement>('.crt-param-row'))
        .find(row => row.querySelector('.crt-param-label')?.textContent === 'Search in');

    const initialRow = findTargetRow();
    assert.ok(initialRow, 'target row');
    assert.ok(
      initialRow.querySelector('.crt-param-hint')?.textContent
        ?.includes('Text inside Markdown structures'),
      'markdown hint',
    );

    const select = initialRow.querySelector<HTMLSelectElement>('select');
    assert.ok(select, 'target select');
    select.value = 'code';
    select.dispatchEvent(new Event('change'));

    const codeRow = findTargetRow();
    assert.ok(codeRow, 'updated target row');
    assert.ok(
      codeRow.querySelector('.crt-param-hint')?.textContent
        ?.includes('Only fenced and inline code contents'),
      'code hint',
    );

    const findRow = (label: string): HTMLElement | undefined =>
      Array.from(document.querySelectorAll<HTMLElement>('.crt-param-row'))
        .find(row => row.querySelector('.crt-param-label')?.textContent === label);

    assert.equal(findRow('Preserve case'), undefined, 'preserve case hidden initially');
    const ignoreRow = findRow('Ignore case');
    assert.ok(ignoreRow, 'ignore case row');
    const ignoreCheckbox = ignoreRow.querySelector<HTMLInputElement>('input[type="checkbox"]');
    assert.ok(ignoreCheckbox, 'ignore case checkbox');
    ignoreCheckbox.checked = true;
    ignoreCheckbox.dispatchEvent(new Event('change'));
    assert.ok(findRow('Preserve case'), 'preserve case visible after ignore case');

    buttonByText(document, 'Cancel').click();
    await pending;
  }

  {
    const mock = new MockEditor('alpha beta');
    select(mock, 0, 5);
    const pending = runTransform(actionFixture(mock).ctx, replaceTextAction);

    const findRow = Array.from(document.querySelectorAll<HTMLElement>('.crt-param-row'))
      .find(row => row.querySelector('.crt-param-label')?.textContent === 'Find');
    assert.ok(findRow, 'find row');
    const input = findRow.querySelector<HTMLInputElement>('input');
    assert.ok(input, 'find input');
    assert.equal(input.value, 'alpha');

    buttonByText(document, 'Cancel').click();
    await pending;
  }

  {
    const pending = openParamModal({
      app,
      titleKey: 'dialog.extractMatchesTitle',
      specs: extractMatchesAction.params,
      values: { ...extractMatchesAction.defaults, preset: 'custom', wholeWord: true },
    });
    const field = (label: string): HTMLElement | undefined =>
      Array.from(document.querySelectorAll<HTMLElement>('.crt-param-row'))
        .find(row => row.querySelector('.crt-param-label')?.textContent === label);
    assert.ok(field('Whole words only'));
    let checkbox = field('Regular expression')!.querySelector<HTMLInputElement>('input')!;
    checkbox.checked = true;
    checkbox.dispatchEvent(new Event('change'));
    assert.equal(field('Whole words only'), undefined);
    checkbox = field('Regular expression')!.querySelector<HTMLInputElement>('input')!;
    checkbox.checked = false;
    checkbox.dispatchEvent(new Event('change'));
    assert.equal(field('Whole words only')!.querySelector<HTMLInputElement>('input')!.checked, true);
    buttonByText(document, 'Cancel').click();
    await pending;
  }

  console.log('ALL CHAINS UI TESTS PASS');
}

void main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

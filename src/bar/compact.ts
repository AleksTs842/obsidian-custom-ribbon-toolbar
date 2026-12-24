import type { MarkdownView } from 'obsidian';
import type { PluginHost } from '../types';
import { t } from '../i18n';
import { readingButtons } from '../config/store';
import { clear } from '../utils/dom';
import { createButton, updateButtonStates } from './button';

export class CompactBar {
  readonly root: HTMLElement;
  private readonly plugin: PluginHost;
  private readonly view: MarkdownView;

  constructor(plugin: PluginHost, view: MarkdownView) {
    this.plugin = plugin;
    this.view = view;
    this.root = view.containerEl.ownerDocument.createElement('div');
    this.root.className = 'crt-compact';
    this.root.setAttribute('role', 'toolbar');
  }

  render(): void {
    clear(this.root);
    this.root.setAttribute('aria-label', t('settings.readingBar'));
    const align = this.plugin.settings.reading.align;
    this.root.classList.toggle('is-align-center', align === 'center');
    this.root.classList.toggle('is-align-right', align === 'right');
    this.root.classList.toggle('is-wrap', this.plugin.settings.wrapToolbar);
    const buttons = readingButtons(this.plugin.settings);

    for (const config of buttons) {
      createButton(this.root, {
        plugin: this.plugin,
        view: this.view,
        config,
      });
    }

    this.root.classList.toggle('is-empty', buttons.length === 0);
    updateButtonStates(this.root, this.view);
  }

  refresh(): void {
    this.render();
  }

  destroy(): void {
    this.root.remove();
  }
}

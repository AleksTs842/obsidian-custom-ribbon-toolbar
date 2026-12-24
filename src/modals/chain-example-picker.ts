import { PluginModal } from './lifecycle';
import type { App } from 'obsidian';
import { t } from '../i18n';
import { getChainExamples, type ChainExample } from '../chains/examples';
import { applyIcon, applyTooltip, el } from '../utils/dom';

export interface ChainExamplePickerOptions {
  onSelect(example: ChainExample): void;
}

export class ChainExamplePickerModal extends PluginModal {
  private readonly options: ChainExamplePickerOptions;

  constructor(app: App, options: ChainExamplePickerOptions) {
    super(app);
    this.options = options;
  }

  onOpen(): void {
    this.modalEl.addClass('crt-picker-modal');
    this.titleEl.setText(t('picker.chainExampleTitle'));
    this.contentEl.replaceChildren();

    const list = el('div', 'crt-picker-list', this.contentEl);
    for (const example of getChainExamples()) {
      const name = t(example.nameKey);
      const description = t(example.descKey);
      const row = el('button', 'crt-picker-item', list);
      row.type = 'button';

      const icon = el('span', 'crt-picker-item-icon', row);
      applyIcon(icon, example.icon);

      const text = el('span', 'crt-picker-item-text', row);
      el('span', 'crt-picker-item-name', text, name);
      el('span', 'crt-picker-item-id', text, description);
      applyTooltip(row, `${name}\n${description}`);

      row.addEventListener('click', () => {
        this.close();
        this.options.onSelect(example);
      });
    }
  }

  onClose(): void {
    this.contentEl.replaceChildren();
  }
}

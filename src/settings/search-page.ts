import { Notice, Setting } from 'obsidian';
import type { PluginHost } from '../types';
import { t } from '../i18n';
import { el } from '../utils/dom';
import {
  hotkeyLabelsForCommand,
  openHotkeySettingsForCommand,
} from '../utils/hotkeys';
import { toolbarSearchCommandId } from '../palette/constants';
import { LocalizedSettingsPage } from './localized-page';

export class SearchSettingsPage extends LocalizedSettingsPage {
  private readonly plugin: PluginHost;

  constructor(plugin: PluginHost) {
    super(plugin.unloadSignal);
    this.plugin = plugin;
  }

  display(): void {
    this.beginDisplay('settings.searchPage');
    this.containerEl.empty();
    this.containerEl.addClass('crt-search-page');

    const commandId = toolbarSearchCommandId(this.plugin.manifest.id);
    const hotkeys = hotkeyLabelsForCommand(this.plugin.app, commandId);

    el('div', 'crt-hint-desc', this.containerEl, t('settings.searchPageDesc'));
    el('div', 'crt-hint-desc', this.containerEl, t('settings.searchPageHint'));

    const hotkeySetting = new Setting(this.containerEl)
      .setName(t('settings.searchHotkey'))
      .setDesc(hotkeys.length ? hotkeys.join(', ') : t('settings.searchHotkeyUnassigned'));

    hotkeySetting.addButton(button => {
      button.setButtonText(hotkeys.length
        ? t('settings.searchChangeHotkey')
        : t('settings.searchAssignHotkey'));
      if (!hotkeys.length) button.setCta();
      button.onClick(() => {
        if (!openHotkeySettingsForCommand(this.plugin.app, commandId)) {
          new Notice(t('settings.searchHotkeyFallback'));
        }
      });
    });

    hotkeySetting.addExtraButton(button => {
      button.setIcon('refresh-cw');
      button.setTooltip(t('settings.searchRefresh'));
      button.onClick(() => this.display());
    });

    new Setting(this.containerEl)
      .setName(t('settings.searchOpen'))
      .setDesc(t('settings.searchOpenDesc'))
      .addButton(button => {
        button.setButtonText(t('settings.searchOpenButton'));
        button.onClick(() => {
          this.plugin.app.commands?.executeCommandById?.(commandId);
        });
      });

    new Setting(this.containerEl)
      .setName(t('settings.searchCommand'))
      .setDesc(`${t('command.openToolbarSearch')} — ${commandId}`)
      .addButton(button => {
        button.setButtonText(t('settings.searchCopyCommand'));
        button.onClick(() => {
          void this.copyCommandId(commandId);
        });
      });
  }

  private async copyCommandId(commandId: string): Promise<void> {
    try {
      const win = this.containerEl.ownerDocument.defaultView ?? window;
      await win.navigator.clipboard.writeText(commandId);
      new Notice(t('settings.searchCopied'));
    } catch {
      new Notice(t('notice.clipboardUnavailable'));
    }
  }
}

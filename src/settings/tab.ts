import { PluginSettingTab, Setting } from 'obsidian';
import type { App, Plugin, SettingDefinitionItem } from 'obsidian';
import type { Language, PluginHost } from '../types';
import { onLanguageChange, setLanguage, t } from '../i18n';
import { cloneData, createDefaultConfig } from '../config/defaults';
import { ConfirmModal } from '../modals/confirm';
import { ExportSettingsModal } from '../modals/export-settings';
import { ImportSettingsModal } from '../modals/import-settings';
import { CommandsSettingsPage } from './commands-page';
import { ChainsSettingsPage } from './chains-page';
import { FloatingSettingsPage } from './floating-page';
import { ReadingSettingsPage } from './reading-page';
import { SearchSettingsPage } from './search-page';
import { LocalizedSettingsPage } from './localized-page';

export class CustomRibbonToolbarSettingTab extends PluginSettingTab {
  private readonly host: PluginHost;
  private readonly releaseLanguage: () => void;

  constructor(app: App, plugin: Plugin & PluginHost) {
    super(app, plugin);
    this.host = plugin;
    this.releaseLanguage = onLanguageChange(() => {
      if (!this.host.unloadSignal?.aborted) this.update();
    });
    this.host.unloadSignal?.addEventListener('abort', this.releaseLanguage, { once: true });
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    return [
      {
        type: 'group',
        cls: 'crt-settings-page-navigation',
        items: [
          {
            type: 'page',
            name: t('settings.general'),
            desc: t('settings.generalDesc'),
            page: () => new GeneralSettingsPage(this.app, this.host),
          },
          {
            type: 'page',
            name: t('settings.advanced'),
            desc: t('settings.advancedDesc'),
            items: this.createAdvancedDefinitions(),
          },
          {
            type: 'page',
            name: t('settings.commandsPage'),
            desc: t('settings.commandsDesc'),
            page: () => new CommandsSettingsPage(this.host),
          },
          {
            type: 'page',
            name: t('settings.readingPage'),
            desc: t('settings.readingPageDesc'),
            page: () => new ReadingSettingsPage(this.host),
          },
          {
            type: 'page',
            name: t('settings.floatingPage'),
            desc: t('settings.floatingPageDesc'),
            page: () => new FloatingSettingsPage(this.host),
          },
          {
            type: 'page',
            name: t('settings.searchPage'),
            desc: t('settings.searchPageDesc'),
            page: () => new SearchSettingsPage(this.host),
          },
          {
            type: 'page',
            name: t('settings.chainsPage'),
            desc: t('settings.chainsPageDesc'),
            page: () => new ChainsSettingsPage(this.host),
          },
        ],
      },
    ];
  }

  private createAdvancedDefinitions(): SettingDefinitionItem[] {
    return [
      {
        name: t('settings.showGroupLabels'),
        desc: t('settings.showGroupLabelsDesc'),
        render: setting => {
          setting.addToggle(toggle => {
            toggle.setValue(this.host.settings.showGroupLabels);
            toggle.onChange(async value => {
              this.host.settings.showGroupLabels = value;
              await this.host.saveSettings();
              this.host.refreshBars();
            });
          });
        },
      },
      {
        name: t('settings.expandGroupLabels'),
        desc: t('settings.expandGroupLabelsDesc'),
        render: setting => {
          setting.addToggle(toggle => {
            toggle.setValue(this.host.settings.expandGroupLabels);
            toggle.onChange(async value => {
              this.host.settings.expandGroupLabels = value;
              await this.host.saveSettings();
              this.host.refreshBars();
            });
          });
        },
      },
      {
        name: t('settings.showHotkeys'),
        desc: t('settings.showHotkeysDesc'),
        render: setting => {
          setting.addToggle(toggle => {
            toggle.setValue(this.host.settings.showHotkeys);
            toggle.onChange(async value => {
              this.host.settings.showHotkeys = value;
              await this.host.saveSettings();
              this.host.refreshBars();
            });
          });
        },
      },
      {
        name: t('settings.wrapToolbar'),
        desc: t('settings.wrapToolbarDesc'),
        render: setting => {
          setting.addToggle(toggle => {
            toggle.setValue(this.host.settings.wrapToolbar);
            toggle.onChange(async value => {
              this.host.settings.wrapToolbar = value;
              await this.host.saveSettings();
              this.host.refreshBars();
            });
          });
        },
      },
      {
        name: t('settings.readingTableSort'),
        desc: t('settings.readingTableSortDesc'),
        render: setting => {
          setting.addToggle(toggle => {
            toggle.setValue(this.host.settings.reading.tableSort);
            toggle.onChange(async value => {
              this.host.settings.reading.tableSort = value;
              await this.host.saveSettings();
              this.host.refreshBars();
            });
          });
        },
      },
      {
        name: t('settings.showLinkContextMenu'),
        desc: t('settings.showLinkContextMenuDesc'),
        render: setting => {
          setting.addToggle(toggle => {
            toggle.setValue(this.host.settings.showLinkContextMenu);
            toggle.onChange(async (value: boolean): Promise<void> => {
              this.host.settings.showLinkContextMenu = value;
              await this.host.saveSettings();
            });
          });
        },
      },
      {
        name: t('settings.linkVault'),
        desc: t('settings.linkVaultDesc'),
        render: setting => {
          setting.addToggle(toggle => {
            toggle.setValue(this.host.settings.links.useVault);
            toggle.onChange(async value => {
              this.host.settings.links.useVault = value;
              await this.host.saveSettings();
            });
          });
        },
      },
      {
        name: t('settings.linkPathStyle'),
        desc: t('settings.linkPathStyleDesc'),
        render: setting => {
          setting.addDropdown(dropdown => {
            dropdown.addOption('percent', t('settings.linkPathStyle.percent'));
            dropdown.addOption('angle', t('settings.linkPathStyle.angle'));
            dropdown.setValue(this.host.settings.links.markdownPathStyle);
            dropdown.onChange(async value => {
              this.host.settings.links.markdownPathStyle = value === 'angle' ? 'angle' : 'percent';
              await this.host.saveSettings();
            });
          });
        },
      },
      {
        name: t('settings.linkHeadingText'),
        desc: t('settings.linkHeadingTextDesc'),
        render: setting => {
          setting.addDropdown(dropdown => {
            dropdown.addOption('path-and-heading', t('settings.linkHeadingText.path-and-heading'));
            dropdown.addOption('path', t('settings.linkHeadingText.path'));
            dropdown.addOption('heading', t('settings.linkHeadingText.heading'));
            dropdown.setValue(this.host.settings.links.headingText);
            dropdown.onChange(async value => {
              this.host.settings.links.headingText = value === 'path' || value === 'heading'
                ? value
                : 'path-and-heading';
              await this.host.saveSettings();
            });
          });
        },
      },
    ];
  }

}

class GeneralSettingsPage extends LocalizedSettingsPage {
  private readonly app: App;
  private readonly host: PluginHost;

  constructor(app: App, host: PluginHost) {
    super(host.unloadSignal);
    this.app = app;
    this.host = host;
  }

  display(): void {
    this.beginDisplay('settings.general');
    this.containerEl.empty();

    new Setting(this.containerEl)
      .setName(t('settings.language'))
      .setDesc(t('settings.languageDesc'))
      .addDropdown(dropdown => {
        dropdown.addOption('auto', t('settings.languageAuto'));
        dropdown.addOption('en', t('settings.languageEn'));
        dropdown.addOption('ru', t('settings.languageRu'));
        dropdown.setValue(this.host.settings.language);
        dropdown.onChange(value => { void this.changeLanguage(value); });
      });

    new Setting(this.containerEl)
      .setName(t('settings.configuration'))
      .setDesc(t('settings.configurationDesc'))
      .addButton(button => {
        button.setButtonText(t('settings.exportSettings'));
        button.onClick(() => {
          new ExportSettingsModal(this.app, this.host).open();
        });
      })
      .addButton(button => {
        button.setButtonText(t('settings.importSettings'));
        button.onClick(() => {
          new ImportSettingsModal(this.app, this.host, () => this.display()).open();
        });
      });

    new Setting(this.containerEl)
      .setName(t('settings.reset'))
      .setDesc(t('settings.resetDesc'))
      .addButton(button => {
        button.setButtonText(t('settings.reset'));
        button.setDestructive();
        button.onClick(() => {
          new ConfirmModal(this.app, {
            title: t('settings.resetConfirmTitle'),
            message: t('settings.resetConfirmDesc'),
            confirmLabel: t('settings.resetConfirmButton'),
            danger: true,
            onConfirm: () => { void this.resetLayout(); },
          }).open();
        });
      });
  }

  async changeLanguage(value: string): Promise<void> {
    const language: Language = value === 'en' || value === 'ru' ? value : 'auto';
    const previous = this.host.settings.language;
    this.host.settings.language = language;
    if (!await this.host.saveSettings()) {
      if (this.host.settings.language === language) this.host.settings.language = previous;
      this.display();
      return;
    }
    if (this.host.unloadSignal?.aborted) return;
    setLanguage(language);
    this.host.refreshBars();
  }

  private async resetLayout(): Promise<void> {
    const defaults = createDefaultConfig();
    const previous = this.host.settings;
    const next = cloneData(previous);
    next.tabs = defaults.tabs;
    next.lastTabId = defaults.lastTabId;
    next.showGroupLabels = defaults.showGroupLabels;
    next.expandGroupLabels = defaults.expandGroupLabels;
    next.showHotkeys = defaults.showHotkeys;
    next.wrapToolbar = defaults.wrapToolbar;
    next.utilitiesTabAdded = defaults.utilitiesTabAdded;
    next.insertLinkButtonAdded = defaults.insertLinkButtonAdded;
    next.linkToolsAdded = defaults.linkToolsAdded;
    next.lineMoveItemsAdded = defaults.lineMoveItemsAdded;
    next.readableLineLengthAdded = defaults.readableLineLengthAdded;
    next.highlightMenuAdded = defaults.highlightMenuAdded;
    next.typographyQuotesButtonAdded = defaults.typographyQuotesButtonAdded;
    next.reading.buttons = defaults.reading.buttons;
    next.reading.hideProperties = defaults.reading.hideProperties;
    next.reading.tableSort = defaults.reading.tableSort;
    next.floating.buttons = defaults.floating.buttons;
    next.floating.placement = defaults.floating.placement;
    this.host.settings = next;
    if (!await this.host.saveSettings()) {
      if (this.host.settings === next) this.host.settings = previous;
      return;
    }
    if (this.host.unloadSignal?.aborted) return;
    this.host.refreshBars();
    this.display();
  }
}

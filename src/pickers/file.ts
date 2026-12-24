import { TFile, TFolder } from 'obsidian';
import { PluginFuzzySuggestModal } from '../modals/lifecycle';
import type { App } from 'obsidian';
import { t } from '../i18n';

export class FilePickerModal extends PluginFuzzySuggestModal<TFile> {
  private readonly onSelect: (file: TFile) => void;

  constructor(app: App, onSelect: (file: TFile) => void) {
    super(app);
    this.onSelect = onSelect;
  }

  getItems(): TFile[] {
    return this.app.vault.getMarkdownFiles();
  }

  getItemText(file: TFile): string {
    return file.path;
  }

  onChooseItem(file: TFile): void {
    this.onSelect(file);
  }

  onOpen(): void {
    void super.onOpen();
    this.setPlaceholder(t('picker.notePlaceholder'));
  }
}

export class FolderPickerModal extends PluginFuzzySuggestModal<TFolder> {
  private readonly onSelect: (folder: TFolder) => void;

  constructor(app: App, onSelect: (folder: TFolder) => void) {
    super(app);
    this.onSelect = onSelect;
  }

  getItems(): TFolder[] {
    return this.app.vault.getAllLoadedFiles()
      .filter((file): file is TFolder => file instanceof TFolder && file.path !== '/');
  }

  getItemText(folder: TFolder): string {
    return folder.path;
  }

  onChooseItem(folder: TFolder): void {
    this.onSelect(folder);
  }

  onOpen(): void {
    void super.onOpen();
    this.setPlaceholder(t('picker.folderPlaceholder'));
  }
}

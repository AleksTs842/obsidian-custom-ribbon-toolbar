import { SettingPage } from 'obsidian';
import type { I18nKey } from '../i18n';
import { onLanguageChange, t } from '../i18n';

export abstract class LocalizedSettingsPage extends SettingPage {
  private releaseLanguage: (() => void) | null = null;
  private displayQueued = false;
  private readonly unloadSignal?: AbortSignal;

  constructor(unloadSignal?: AbortSignal) {
    super();
    this.unloadSignal = unloadSignal;
  }

  protected beginDisplay(titleKey: I18nKey): void {
    this.title = t(titleKey);
    this.updateTitlebar();
    if (this.releaseLanguage || this.unloadSignal?.aborted) return;
    this.releaseLanguage = onLanguageChange(() => {
      if (this.unloadSignal?.aborted || this.displayQueued) return;
      this.displayQueued = true;
      queueMicrotask(() => {
        this.displayQueued = false;
        if (!this.unloadSignal?.aborted) this.display();
      });
    });
    this.unloadSignal?.addEventListener('abort', () => {
      this.releaseLanguage?.();
      this.releaseLanguage = null;
    }, { once: true });
  }

  private updateTitlebar(): void {
    // Obsidian's SettingPage title is a div.setting-page-title (not an h3).
    // Keep the h3 fallback for older mocks/versions that used the semantic heading.
    const heading = this.titlebarEl.querySelector<HTMLElement>('.setting-page-title, h3');
    if (heading) heading.textContent = this.title;
  }
}

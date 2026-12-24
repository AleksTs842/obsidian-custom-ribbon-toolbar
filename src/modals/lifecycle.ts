import { FuzzySuggestModal, Modal, SuggestModal } from 'obsidian';
import type { App } from 'obsidian';

const OPEN_MODALS = new WeakMap<App, Set<Modal>>();
const UNLOADED_APPS = new WeakSet<App>();

export function startModalLifecycle(app: App): void {
  UNLOADED_APPS.delete(app);
}

export function closePluginModals(app: App): void {
  UNLOADED_APPS.add(app);
  const modals = OPEN_MODALS.get(app);
  OPEN_MODALS.delete(app);
  for (const modal of modals ?? []) {
    try {
      modal.close();
    } catch (error) {
      console.error('Custom Ribbon Toolbar: could not close a dialog', error);
    }
  }
}

export function closePluginModalsInDocument(app: App, doc: Document): void {
  for (const modal of OPEN_MODALS.get(app) ?? []) {
    if (modal.modalEl.ownerDocument === doc) modal.close();
  }
}

function openTracked(modal: Modal, open: () => void): void {
  if (UNLOADED_APPS.has(modal.app)) {
    modal.onClose();
    return;
  }
  let modals = OPEN_MODALS.get(modal.app);
  if (!modals) {
    modals = new Set();
    OPEN_MODALS.set(modal.app, modals);
  }
  if (modals.has(modal)) return;
  modals.add(modal);
  try {
    open();
  } catch (error) {
    modal.close();
    throw error;
  }
}

/** Tracks only this plugin's dialogs; Obsidian and other plugins keep their own lifecycle. */
export class PluginModal extends Modal {
  private readonly deferred = new Map<number, Window>();

  protected lockControls(): () => void {
    const controls = Array.from(this.contentEl.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | HTMLButtonElement>(
      'input, textarea, select, button',
    )).map(element => ({ element, disabled: element.disabled }));
    for (const { element } of controls) element.disabled = true;
    this.contentEl.setAttribute('aria-busy', 'true');
    return () => {
      for (const { element, disabled } of controls) element.disabled = disabled;
      this.contentEl.removeAttribute('aria-busy');
    };
  }

  protected defer(callback: () => void, delay = 0): void {
    const win = this.modalEl.ownerDocument.defaultView ?? window;
    const timer = win.setTimeout(() => {
      this.deferred.delete(timer);
      callback();
    }, delay);
    this.deferred.set(timer, win);
  }

  open(): void { openTracked(this, () => super.open()); }
  close(): void {
    OPEN_MODALS.get(this.app)?.delete(this);
    for (const [timer, win] of this.deferred) win.clearTimeout(timer);
    this.deferred.clear();
    super.close();
  }
}

export abstract class PluginSuggestModal<T> extends SuggestModal<T> {
  open(): void { openTracked(this, () => super.open()); }
  close(): void {
    OPEN_MODALS.get(this.app)?.delete(this);
    super.close();
  }
}

export abstract class PluginFuzzySuggestModal<T> extends FuzzySuggestModal<T> {
  open(): void { openTracked(this, () => super.open()); }
  close(): void {
    OPEN_MODALS.get(this.app)?.delete(this);
    super.close();
  }
}

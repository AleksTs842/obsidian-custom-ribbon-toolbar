import { MarkdownView } from 'obsidian';
import type { PluginHost } from '../types';
import { t } from '../i18n';
import { floatingButtons } from '../config/store';
import { clear, el } from '../utils/dom';
import { closeActiveMenu, closeMenuForElement } from '../utils/menu';
import { closePopoverForElement } from '../utils/anchored-popover';
import {
  createButton,
  updateButtonAvailability,
  updateButtonStates,
} from './button';
import { groupButtonRows } from './group-rows';
import {
  placeFloatingBar,
  selectAnchorRects,
  type RectLike,
} from './floating-geometry';

const SHOW_DELAY = 120;

function rectLike(rect: DOMRect | DOMRectReadOnly): RectLike {
  return {
    top: rect.top,
    left: rect.left,
    right: rect.right,
    bottom: rect.bottom,
    width: rect.width,
    height: rect.height,
  };
}

function preserveSelectionOnEmptyArea(event: Event): void {
  const target = event.target as Element | null;
  if (target && typeof target.closest === 'function' && target.closest('button')) return;
  event.preventDefault();
}

/** Selection-anchored floating formatting bar. */
export class FloatingBar {
  readonly root: HTMLElement;
  private readonly plugin: PluginHost;
  private readonly view: MarkdownView;
  private readonly host: HTMLElement;
  private readonly doc: Document;
  private readonly win: NonNullable<Document['defaultView']>;
  private readonly resizeObserver: ResizeObserver | null;

  private visible = false;
  private dismissed = false;
  private destroyed = false;
  private buttonCount = 0;
  private selectionKeyValue = '';
  private renderedSignature = '';
  private showTimer: number | null = null;
  private frame: number | null = null;

  private readonly onSelectionChange = (): void => this.scheduleUpdate();
  private readonly onScroll = (): void => this.scheduleFrame();
  private readonly onResize = (): void => this.scheduleFrame();
  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || !this.visible) return;
    // A popover, menu, modal, or form control owns Escape while it is open.
    if (this.doc.querySelector('.crt-popover, .menu, .modal-container, .modal')) return;
    const active = this.doc.activeElement;
    if (active && typeof active.closest === 'function' && active.closest('input, textarea, select')) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.dismiss(true);
  };
  private readonly onPointerDown = (event: Event): void => {
    if (!this.visible) return;
    const target = event.target as Element | null;
    if (!target || typeof target.closest !== 'function') return;

    // Clicks inside the open menu belong to that menu.
    if (target.closest('.menu')) return;

    // Any other click closes an open plugin menu, including clicks on the
    // floating toolbar and on its color/font popovers.
    closeActiveMenu(this.doc);

    if (this.root.contains(target)) return;
    if (target.closest('.crt-popover')) return;
    this.dismiss(false);
  };

  constructor(plugin: PluginHost, view: MarkdownView) {
    this.plugin = plugin;
    this.view = view;
    this.host = view.contentEl;
    this.doc = this.host.ownerDocument;
    this.win = this.doc.defaultView ?? window;

    this.host.addClass('crt-floating-host');
    this.root = this.doc.createElement('div');
    this.root.className = 'crt-floating is-hidden';
    this.root.setAttribute('role', 'toolbar');
    this.root.setAttribute('aria-label', t('floating.toolbarLabel'));
    this.root.setAttribute('aria-hidden', 'true');
    this.root.addEventListener('mousedown', preserveSelectionOnEmptyArea);
    this.root.addEventListener('pointerdown', preserveSelectionOnEmptyArea);
    this.host.appendChild(this.root);

    this.doc.addEventListener('selectionchange', this.onSelectionChange);
    this.doc.addEventListener('scroll', this.onScroll, true);
    this.doc.addEventListener('keydown', this.onKeyDown, true);
    this.doc.addEventListener('pointerdown', this.onPointerDown, true);
    this.win.addEventListener('resize', this.onResize);

    if (typeof this.win.ResizeObserver !== 'undefined') {
      this.resizeObserver = new this.win.ResizeObserver(this.onResize);
      this.resizeObserver.observe(this.host);
    } else {
      this.resizeObserver = null;
    }

    this.scheduleUpdate(0);
  }

  /** Rebuild the button DOM; used when settings or language change. */
  refresh(): void {
    if (this.destroyed) return;
    closePopoverForElement(this.root);
    closeMenuForElement(this.root);
    this.ensureAttached();
    this.renderedSignature = '';
    this.selectionKeyValue = '';
    this.dismissed = false;
    this.root.classList.add('is-measuring');
    this.root.setAttribute('aria-hidden', 'true');

    if (!this.plugin.settings.floating.enabled) {
      this.buttonCount = 0;
      clear(this.root);
      this.hide();
      return;
    }

    this.render();
    this.scheduleUpdate(0);
  }

  /** Update disabled/active states without rebuilding the DOM. */
  updateMode(): void {
    if (this.destroyed) return;
    this.ensureAttached();
    if (!this.canShow()) {
      this.hide();
      return;
    }
    updateButtonStates(this.root, this.view);
    if (this.visible) this.scheduleFrame();
    else if (!this.dismissed) this.scheduleUpdate(0);
  }

  updateAvailability(): void {
    if (!this.destroyed) updateButtonAvailability(this.root, this.view);
  }

  scheduleUpdate(delay?: number): void {
    if (this.destroyed) return;
    const wait = delay ?? (this.visible ? 0 : SHOW_DELAY);
    if (this.showTimer !== null) this.win.clearTimeout(this.showTimer);
    this.showTimer = this.win.setTimeout(() => {
      this.showTimer = null;
      if (!this.destroyed) this.update();
    }, Math.max(0, wait));
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    closePopoverForElement(this.root);
    closeMenuForElement(this.root);
    if (this.showTimer !== null) this.win.clearTimeout(this.showTimer);
    this.showTimer = null;
    if (this.frame !== null) this.win.cancelAnimationFrame(this.frame);
    this.frame = null;
    this.resizeObserver?.disconnect();
    this.doc.removeEventListener('selectionchange', this.onSelectionChange);
    this.doc.removeEventListener('scroll', this.onScroll, true);
    this.doc.removeEventListener('keydown', this.onKeyDown, true);
    this.doc.removeEventListener('pointerdown', this.onPointerDown, true);
    this.win.removeEventListener('resize', this.onResize);
    this.root.remove();
    if (!this.host.querySelector('.crt-floating')) {
      this.host.removeClass('crt-floating-host');
    }
  }

  private scheduleFrame(): void {
    if (this.destroyed || this.frame !== null) return;
    this.frame = this.win.requestAnimationFrame(() => {
      this.frame = null;
      if (!this.destroyed) this.update();
    });
  }

  private update(): void {
    if (this.destroyed || !this.canShow()) {
      this.hide();
      return;
    }
    this.ensureAttached();

    const anchors = this.readAnchors();
    if (!anchors) {
      this.selectionKeyValue = '';
      this.dismissed = false;
      this.hide();
      return;
    }

    const key = this.selectionKey();
    if (!key) {
      this.selectionKeyValue = '';
      this.dismissed = false;
      this.hide();
      return;
    }
    if (key !== this.selectionKeyValue) {
      this.selectionKeyValue = key;
      this.dismissed = false;
    }
    if (this.dismissed) {
      this.hide();
      return;
    }

    if (this.signature() !== this.renderedSignature) {
      this.render();
      updateButtonStates(this.root, this.view);
    }
    if (this.buttonCount === 0) {
      this.hide();
      return;
    }

    this.root.classList.remove('is-hidden');
    this.root.classList.add('is-measuring');
    const panelRect = this.root.getBoundingClientRect();
    const hostRect = rectLike(this.host.getBoundingClientRect());
    const placement = placeFloatingBar({
      above: anchors.above,
      below: anchors.below,
      panel: { width: panelRect.width, height: panelRect.height },
      host: hostRect,
      placement: this.plugin.settings.floating.placement,
    });

    if (!placement) {
      this.hide();
      return;
    }

    this.root.style.left = `${Math.round(placement.left)}px`;
    this.root.style.top = `${Math.round(placement.top)}px`;
    this.root.classList.remove('is-measuring');
    this.root.classList.add('is-visible');
    this.root.setAttribute('aria-hidden', 'false');
    this.visible = true;
  }

  private ensureAttached(): void {
    this.host.addClass('crt-floating-host');
    if (this.root.parentElement !== this.host) {
      this.host.appendChild(this.root);
    }
  }

  private render(): void {
    closePopoverForElement(this.root);
    closeMenuForElement(this.root);
    clear(this.root);
    this.root.setAttribute('role', 'toolbar');
    this.root.setAttribute('aria-label', t('floating.toolbarLabel'));

    let count = 0;
    const buttons = floatingButtons(this.plugin.settings);
    for (const rowButtons of groupButtonRows(buttons)) {
      const row = el('div', 'crt-floating-row', this.root);
      for (const config of rowButtons) {
        createButton(row, {
          plugin: this.plugin,
          view: this.view,
          config,
          compact: true,
        });
        count += 1;
      }
    }

    this.buttonCount = count;
    this.root.classList.toggle('is-empty', count === 0);
    this.renderedSignature = this.signature();
  }

  private hide(): void {
    this.visible = false;
    this.root.classList.remove('is-visible', 'is-measuring');
    this.root.classList.add('is-hidden');
    this.root.setAttribute('aria-hidden', 'true');
  }

  private dismiss(focusEditor: boolean): void {
    this.dismissed = true;
    this.hide();
    if (focusEditor) {
      try {
        this.view.editor.focus();
      } catch {
        // The view may have switched to reading mode.
      }
    }
  }

  private canShow(): boolean {
    if (!this.plugin.settings.floating.enabled) return false;
    if (!this.host.isConnected) return false;
    try {
      if (this.view.getMode() !== 'source') return false;
    } catch {
      return false;
    }
    return this.isActiveView();
  }

  private isActiveView(): boolean {
    return this.plugin.app.workspace.getActiveViewOfType(MarkdownView) === this.view;
  }

  private selectionKey(): string {
    try {
      const editor = this.view.editor;
      if (!editor || !editor.somethingSelected()) return '';
      const from = editor.getCursor('from');
      const to = editor.getCursor('to');
      return `${from.line}:${from.ch}-${to.line}:${to.ch}`;
    } catch {
      return '';
    }
  }

  private readAnchors(): { above: RectLike; below: RectLike } | null {
    const selection = this.doc.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;

    const range = selection.getRangeAt(0);
    const node = range.commonAncestorContainer;
    const element = node.nodeType === this.win.Node.TEXT_NODE
      ? node.parentElement
      : node as Element | null;
    if (!element || !this.host.contains(element) || !element.closest('.cm-editor')) {
      return null;
    }

    const hostRect = rectLike(this.host.getBoundingClientRect());
    const rects: RectLike[] = [];
    if (typeof range.getClientRects === 'function') {
      for (const rect of Array.from(range.getClientRects())) {
        const item = rectLike(rect);
        if (item.width > 0 && item.height > 0) rects.push(item);
      }
    }
    if (!rects.length && typeof range.getBoundingClientRect === 'function') {
      const item = rectLike(range.getBoundingClientRect());
      if (item.width > 0 && item.height > 0) rects.push(item);
    }

    return selectAnchorRects(rects, hostRect);
  }

  private signature(): string {
    return [
      JSON.stringify(this.plugin.settings.floating.buttons),
      this.plugin.settings.language,
      String(this.plugin.settings.showHotkeys),
    ].join('|');
  }
}

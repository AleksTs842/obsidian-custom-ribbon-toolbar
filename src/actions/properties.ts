import { Notice } from 'obsidian';
import type { App, Command, MarkdownView } from 'obsidian';
import { t } from '../i18n';
import type { PluginHost, PropertiesSize } from '../types';
import { executeCommand, listCommands } from '../utils/commands';
import { applyIcon, applyTooltip, button, el } from '../utils/dom';
import { renderPropertiesBody } from './properties-render';
import { scrollToTop, setEditMode } from './view';
import { openAnchoredPopover } from '../utils/anchored-popover';

const MIN_WIDTH = 320;
const MIN_HEIGHT = 220;
const VIEWPORT_MARGIN = 8;
const RESIZE_STEP = 8;
const RESIZE_STEP_LARGE = 32;
const PROPERTIES_VIEW_COMMAND_ID = 'properties:open-local';
const PROPERTIES_VIEW_COMMAND_NAME = /(?:show file properties|показать свойства файла)/i;

interface ResizeStart {
  x: number;
  y: number;
  width: number;
  height: number;
}

let currentAnchor: HTMLElement | null = null;
let currentCleanup: (() => void) | null = null;

function closePopover(): void {
  const cleanup = currentCleanup;
  currentCleanup = null;
  cleanup?.();
  currentAnchor?.classList.remove('is-popover-open');
  currentAnchor = null;
}

export function closePropertiesPopover(): void {
  closePopover();
}

function viewportOf(element: HTMLElement): Window {
  return element.ownerDocument.defaultView ?? window;
}

function clampSize(width: number, height: number, win: Window): PropertiesSize {
  const maxWidth = Math.max(MIN_WIDTH, win.innerWidth - VIEWPORT_MARGIN * 2);
  const maxHeight = Math.max(MIN_HEIGHT, win.innerHeight - VIEWPORT_MARGIN * 2);
  return {
    width: Math.round(Math.min(Math.max(MIN_WIDTH, width), maxWidth)),
    height: Math.round(Math.min(Math.max(MIN_HEIGHT, height), maxHeight)),
  };
}

function applySize(popover: HTMLElement, size: PropertiesSize, win: Window): void {
  const next = clampSize(size.width, size.height, win);
  popover.style.width = `${next.width}px`;
  popover.style.height = `${next.height}px`;
}

function rememberSize(plugin: PluginHost, popover: HTMLElement): void {
  const rect = popover.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const next = clampSize(rect.width, rect.height, viewportOf(popover));
  const current = plugin.settings.propertiesSize;
  if (
    current
    && Math.abs(current.width - next.width) < 2
    && Math.abs(current.height - next.height) < 2
  ) {
    return;
  }
  plugin.settings.propertiesSize = next;
  void plugin.saveSettings();
}

function findPropertiesViewCommand(app: App): Command | undefined {
  const commands = listCommands(app, true);
  const byId = commands.find(command => command.id === PROPERTIES_VIEW_COMMAND_ID);
  if (byId) return byId;
  return commands.find(command =>
    command.id.startsWith('properties:')
    && PROPERTIES_VIEW_COMMAND_NAME.test(command.name),
  );
}

function openBuiltInPropertiesView(app: App): void {
  const command = findPropertiesViewCommand(app);
  if (!command) {
    new Notice(t('notice.propertiesViewUnavailable'), 8000);
    return;
  }
  if (!executeCommand(app, command.id)) {
    new Notice(t('notice.propertiesViewOpenFailed'), 6000);
  }
}

export function openPropertiesPopover(
  plugin: PluginHost,
  view: MarkdownView,
  anchor: HTMLElement,
  onEdit?: () => void,
): void {
  const wasOpen = currentAnchor === anchor;
  closePopover();
  if (wasOpen) {
    anchor.classList.remove('is-popover-open');
    return;
  }

  const win = viewportOf(anchor);
  const doc = anchor.ownerDocument;
  let cleanup = (): void => {};
  const layer = openAnchoredPopover({
    anchor,
    ariaLabel: t('props.title'),
    className: 'crt-properties-popover',
    onClose: () => cleanup(),
  });
  currentAnchor = anchor;
  const popover = layer.root;

  const saved = plugin.settings.propertiesSize;
  if (saved) applySize(popover, saved, win);

  const header = el('div', 'crt-popover-header', popover);
  popover.insertBefore(header, layer.body);
  el('span', 'crt-popover-title', header, t('props.title'));
  const close = button(header, 'crt-popover-close', t('props.close'), () => {
    anchor.classList.remove('is-popover-open');
    cleanup();
  });
  applyIcon(close, 'x');
  applyTooltip(close, t('props.close'));

  const body = layer.body;

  let text = '';
  if (view.file) {
    try {
      text = view.getViewData();
    } catch {
      text = '';
    }
  }
  renderPropertiesBody(body, text, !!view.file);

  const footer = el('div', 'crt-popover-footer', popover);
  const sidebar = button(
    footer,
    'crt-popover-secondary crt-properties-sidebar',
    t('props.openInSidebar'),
    () => {
      anchor.classList.remove('is-popover-open');
      cleanup();
      openBuiltInPropertiesView(plugin.app);
    },
  );
  applyIcon(sidebar, 'panel-right');
  sidebar.appendChild(sidebar.ownerDocument.createTextNode(t('props.openInSidebar')));

  const edit = button(footer, 'crt-popover-edit', t('props.edit'), () => {
    anchor.classList.remove('is-popover-open');
    cleanup();
    void setEditMode(view, onEdit, plugin.unloadSignal).catch(error => {
      console.error('Custom Ribbon Toolbar: could not switch edit mode', error);
      if (!plugin.unloadSignal?.aborted) new Notice(t('notice.operationFailed'));
    });
    win.setTimeout(() => {
      if (!plugin.unloadSignal?.aborted && view.containerEl.isConnected) scrollToTop(view);
    }, 50);
  });
  edit.textContent = t('props.edit');

  const grip = el('div', 'crt-properties-resize', popover);
  grip.tabIndex = 0;
  grip.setAttribute('role', 'separator');
  grip.setAttribute('aria-label', t('props.resize'));
  applyTooltip(grip, t('props.resize'));

  let resizeStart: ResizeStart | null = null;
  let resizeMoved = false;

  const resizeTo = (width: number, height: number): void => {
    const rect = popover.getBoundingClientRect();
    const maxWidth = Math.max(MIN_WIDTH, win.innerWidth - rect.left - VIEWPORT_MARGIN);
    const maxHeight = Math.max(MIN_HEIGHT, win.innerHeight - rect.top - VIEWPORT_MARGIN);
    const nextWidth = Math.round(Math.min(Math.max(MIN_WIDTH, width), maxWidth));
    const nextHeight = Math.round(Math.min(Math.max(MIN_HEIGHT, height), maxHeight));
    popover.style.width = `${nextWidth}px`;
    popover.style.height = `${nextHeight}px`;
  };

  const onResizeMove = (event: PointerEvent): void => {
    if (!resizeStart) return;
    const dx = event.clientX - resizeStart.x;
    const dy = event.clientY - resizeStart.y;
    if (!dx && !dy) return;
    resizeMoved = true;
    resizeTo(resizeStart.width + dx, resizeStart.height + dy);
  };

  const onResizeEnd = (event?: PointerEvent): void => {
    if (!resizeStart) return;
    resizeStart = null;
    const changed = resizeMoved;
    resizeMoved = false;
    if (event) {
      try {
        grip.releasePointerCapture(event.pointerId);
      } catch {
        // The pointer may already be released.
      }
    }
    doc.removeEventListener('pointermove', onResizeMove);
    doc.removeEventListener('pointerup', onResizeEnd);
    doc.removeEventListener('pointercancel', onResizeEnd);
    if (changed) rememberSize(plugin, popover);
  };

  const onResizeDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = popover.getBoundingClientRect();
    resizeStart = {
      x: event.clientX,
      y: event.clientY,
      width: rect.width,
      height: rect.height,
    };
    resizeMoved = false;
    try {
      grip.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is not available in every host.
    }
    doc.addEventListener('pointermove', onResizeMove);
    doc.addEventListener('pointerup', onResizeEnd);
    doc.addEventListener('pointercancel', onResizeEnd);
  };

  const onResizeKeyDown = (event: KeyboardEvent): void => {
    const step = event.shiftKey ? RESIZE_STEP_LARGE : RESIZE_STEP;
    const dx = event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0;
    const dy = event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0;
    if (!dx && !dy) return;
    event.preventDefault();
    const rect = popover.getBoundingClientRect();
    resizeMoved = true;
    resizeTo(rect.width + dx, rect.height + dy);
  };

  const onResizeKeyUp = (event: KeyboardEvent): void => {
    if (!resizeMoved || !event.key.startsWith('Arrow')) return;
    resizeMoved = false;
    rememberSize(plugin, popover);
  };

  grip.addEventListener('pointerdown', onResizeDown);
  grip.addEventListener('keydown', onResizeKeyDown);
  grip.addEventListener('keyup', onResizeKeyUp);

  let cleaned = false;
  cleanup = (): void => {
    if (cleaned) return;
    cleaned = true;
    grip.removeEventListener('pointerdown', onResizeDown);
    grip.removeEventListener('keydown', onResizeKeyDown);
    grip.removeEventListener('keyup', onResizeKeyUp);
    doc.removeEventListener('pointermove', onResizeMove);
    doc.removeEventListener('pointerup', onResizeEnd);
    doc.removeEventListener('pointercancel', onResizeEnd);
    anchor.classList.remove('is-popover-open');
    if (currentAnchor === anchor) currentAnchor = null;
    if (currentCleanup === cleanup) currentCleanup = null;
    layer.close();
  };

  currentCleanup = cleanup;
  layer.place();
}

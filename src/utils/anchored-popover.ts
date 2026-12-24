export interface AnchoredPopoverOptions {
  anchor: HTMLElement;
  ariaLabel: string;
  className?: string;
  /** Runs after Escape closed the popover, e.g. to return focus to the editor. */
  onEscape?: () => void;
  /** Runs after any close, including an outside click or a resize. */
  onClose?: () => void;
}

export interface AnchoredPopover {
  readonly anchor: HTMLElement;
  readonly root: HTMLElement;
  readonly body: HTMLElement;
  place(): void;
  close(): void;
}

let activePopover: AnchoredPopover | null = null;

export function closeAnchoredPopover(doc?: Document): void {
  if (!doc || activePopover?.root.ownerDocument === doc) activePopover?.close();
}

export function closePopoverForElement(container: HTMLElement): void {
  if (activePopover && container.contains(activePopover.anchor)) activePopover.close();
}

/** A fixed-position popover that stays inside the viewport and fullscreen host. */
export function openAnchoredPopover(options: AnchoredPopoverOptions): AnchoredPopover {
  activePopover?.close();

  const { anchor } = options;
  const doc = anchor.ownerDocument;
  const win = doc.defaultView ?? window;
  const host = doc.fullscreenElement instanceof win.HTMLElement
    ? doc.fullscreenElement
    : doc.body;

  const root = doc.createElement('div');
  root.className = `crt-popover ${options.className ?? ''}`.trim();
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', options.ariaLabel);
  root.tabIndex = -1;
  host.appendChild(root);
  anchor.classList.add('is-popover-open');

  const body = doc.createElement('div');
  body.className = 'crt-popover-body';
  root.appendChild(body);

  let closed = false;

  const close = (): void => {
    if (closed) return;
    closed = true;
    doc.removeEventListener('pointerdown', onPointerDown, true);
    doc.removeEventListener('keydown', onKeyDown, true);
    win.removeEventListener('resize', onResize);
    win.removeEventListener('pagehide', close);
    anchor.classList.remove('is-popover-open');
    root.remove();
    if (activePopover === instance) activePopover = null;
    options.onClose?.();
  };

  const onPointerDown = (event: PointerEvent): void => {
    const target = event.target as Node | null;
    if (!target) return;
    if (root.contains(target) || anchor.contains(target)) return;
    close();
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    close();
    options.onEscape?.();
  };

  const onResize = (): void => close();

  const place = (): void => {
    const anchorRect = anchor.getBoundingClientRect();
    const rect = root.getBoundingClientRect();
    const left = Math.min(
      Math.max(8, anchorRect.left),
      Math.max(8, win.innerWidth - rect.width - 8),
    );
    let top = anchorRect.bottom + 6;
    if (top + rect.height > win.innerHeight - 8) {
      top = Math.max(8, anchorRect.top - rect.height - 6);
    }
    root.style.left = `${Math.round(left)}px`;
    root.style.top = `${Math.round(top)}px`;
  };

  const instance: AnchoredPopover = { anchor, body, close, place, root };
  activePopover = instance;

  doc.addEventListener('pointerdown', onPointerDown, true);
  doc.addEventListener('keydown', onKeyDown, true);
  win.addEventListener('resize', onResize);
  win.addEventListener('pagehide', close);

  return instance;
}

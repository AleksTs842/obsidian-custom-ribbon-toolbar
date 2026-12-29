import { addIcon, getIconIds, removeIcon, setIcon, setTooltip } from 'obsidian';

let iconSet: Set<string> | null = null;
const customIconNames = new Map<string, string>();

/** Icons missing from some bundled Lucide sets. See THIRD_PARTY_NOTICES.md for Lucide/Feather notices. */
const ICON_SVGS: Readonly<Record<string, string>> = {
  combine:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
    + '<path d="M14 3a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1"/>'
    + '<path d="M19 3a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1"/>'
    + '<path d="m7 15 3 3"/>'
    + '<path d="m7 21 3-3H5a2 2 0 0 1-2-2v-2"/>'
    + '<rect x="14" y="14" width="7" height="7" rx="1"/>'
    + '<rect x="3" y="3" width="7" height="7" rx="1"/>'
    + '</svg>',
  'columns-2-plus-left':
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
    + '<path d="M12 3v18"/>'
    + '<path d="M3 5.536V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-.535"/>'
    + '<path d="M5 15V9"/>'
    + '<path d="M8 12H2"/>'
    + '</svg>',
  'columns-2-plus-right':
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
    + '<path d="M12 3v18"/>'
    + '<path d="M16 12h6"/>'
    + '<path d="M19 15V9"/>'
    + '<path d="M21 5.536V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-.535"/>'
    + '</svg>',
  'rows-2-plus-bottom':
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
    + '<path d="M12 22v-6"/>'
    + '<path d="M18.464 21H19a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h.535"/>'
    + '<path d="M21 12H3"/>'
    + '<path d="M9 19h6"/>'
    + '</svg>',
  'rows-2-plus-top':
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
    + '<path d="M12 2v6"/>'
    + '<path d="M18.464 3H19a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h.535"/>'
    + '<path d="M21 12H3"/>'
    + '<path d="M9 5h6"/>'
    + '</svg>',
  'chevrons-from-axis-dashed-vertical':
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
    + '<path d="M12 14v2"/>'
    + '<path d="M12 20v2"/>'
    + '<path d="M12 2v2"/>'
    + '<path d="M12 8v2"/>'
    + '<path d="m17 8 4 4-4 4"/>'
    + '<path d="m7 8-4 4 4 4"/>'
    + '</svg>',
  'chevrons-to-axis-dashed-vertical':
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
    + '<path d="M12 14v2"/>'
    + '<path d="M12 20v2"/>'
    + '<path d="M12 2v2"/>'
    + '<path d="M12 8v2"/>'
    + '<path d="m21 8-4 4 4 4"/>'
    + '<path d="m3 8 4 4-4 4"/>'
    + '</svg>',
  'grid-2x2-plus':
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
    + '<path d="M12 3v17a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1H3"/>'
    + '<path d="M16 19h6"/>'
    + '<path d="M19 22v-6"/>'
    + '</svg>',
  'link-2':
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
    + '<path d="M9 17H7A5 5 0 0 1 7 7h2"/>'
    + '<path d="M15 7h2a5 5 0 1 1 0 10h-2"/>'
    + '<line x1="8" x2="16" y1="12" y2="12"/>'
    + '</svg>',
  'message-circle-warning':
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
    + '<path d="M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719"/>'
    + '<path d="M12 8v4"/>'
    + '<path d="M12 16h.01"/>'
    + '</svg>',
  pickaxe:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
    + '<path d="m14 13-8.381 8.38a1 1 0 0 1-3.001-3L11 9.999"/>'
    + '<path d="M15.973 4.027A13 13 0 0 0 5.902 2.373c-1.398.342-1.092 2.158.277 2.601a19.9 19.9 0 0 1 5.822 3.024"/>'
    + '<path d="M16.001 11.999a19.9 19.9 0 0 1 3.024 5.824c.444 1.369 2.26 1.676 2.603.278A13 13 0 0 0 20 8.069"/>'
    + '<path d="M18.352 3.352a1.205 1.205 0 0 0-1.704 0l-5.296 5.296a1.205 1.205 0 0 0 0 1.704l2.296 2.296a1.205 1.205 0 0 0 1.704 0l5.296-5.296a1.205 1.205 0 0 0 0-1.704z"/>'
    + '</svg>',
  'redo-dot':
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
    + '<circle cx="12" cy="17" r="1"/>'
    + '<path d="M21 7v6h-6"/>'
    + '<path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3l3 2.7"/>'
    + '</svg>',
  'replace-all':
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
    + '<path d="M14 14a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1"/>'
    + '<path d="M14 4a1 1 0 0 1 1-1"/>'
    + '<path d="M15 10a1 1 0 0 1-1-1"/>'
    + '<path d="M19 14a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1"/>'
    + '<path d="M21 4a1 1 0 0 0-1-1"/>'
    + '<path d="M21 9a1 1 0 0 1-1 1"/>'
    + '<path d="m3 7 3 3 3-3"/>'
    + '<path d="M6 10V5a2 2 0 0 1 2-2h2"/>'
    + '<rect x="3" y="14" width="7" height="7" rx="1"/>'
    + '</svg>',
  'square-x':
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
    + '<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/>'
    + '<path d="m15 9-6 6"/>'
    + '<path d="m9 9 6 6"/>'
    + '</svg>',
  'table-of-contents':
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
    + '<path d="M16 5H3"/>'
    + '<path d="M16 12H3"/>'
    + '<path d="M16 19H3"/>'
    + '<path d="M21 5h.01"/>'
    + '<path d="M21 12h.01"/>'
    + '<path d="M21 19h.01"/>'
    + '</svg>',
  'highlight-red': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="6" fill="var(--color-red, #e93147)"/></svg>',
  'highlight-orange': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="6" fill="var(--color-orange, #ec7500)"/></svg>',
  'highlight-yellow': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="6" fill="var(--color-yellow, #e0ac00)"/></svg>',
  'highlight-green': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="6" fill="var(--color-green, #08b94e)"/></svg>',
  'highlight-blue': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="6" fill="var(--color-blue, #086ddd)"/></svg>',
  'highlight-purple': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="6" fill="var(--color-purple, #7852ee)"/></svg>',
};

export function registerCustomIcons(): () => void {
  const known = new Set(getIconIds().map(id => id.startsWith('lucide-') ? id.slice(7) : id));
  const owned: string[] = [];
  for (const [id, svg] of Object.entries(ICON_SVGS)) {
    if (known.has(id)) continue;
    const registeredId = `crt-${id}`;
    if (!known.has(registeredId)) {
      addIcon(registeredId, svg);
      owned.push(registeredId);
    }
    customIconNames.set(id, registeredId);
  }
  refreshIconCache();
  return () => {
    for (const id of owned) removeIcon(id);
    owned.length = 0;
    customIconNames.clear();
    refreshIconCache();
  };
}

export function resolveIconName(name: string): string {
  const normalized = normalizeIconName(name);
  if (normalized === 'link-2-off' && !iconExists(normalized)) return 'trash-2';
  return customIconNames.get(normalized) ?? normalized;
}

export function normalizeIconName(name: string | undefined | null): string {
  const value = (name ?? '').trim();
  if (value.startsWith('crt-') && Object.prototype.hasOwnProperty.call(ICON_SVGS, value.slice(4))) {
    return value.slice(4);
  }
  return value.startsWith('lucide-') ? value.slice('lucide-'.length) : value;
}

export function refreshIconCache(): void {
  iconSet = null;
}

export function iconExists(name: string): boolean {
  if (!iconSet) {
    try {
      iconSet = new Set();
      for (const raw of getIconIds()) {
        const id = raw.trim();
        iconSet.add(id);
        iconSet.add(normalizeIconName(id));
      }
    } catch {
      iconSet = new Set();
    }
  }
  return iconSet.has(name) || iconSet.has(normalizeIconName(name));
}

export function applyIcon(parent: HTMLElement, name: string, fallback = 'command'): void {
  const resolved = resolveIconName(name);
  const icon = resolved && iconExists(resolved) ? resolved : resolveIconName(fallback);
  try {
    setIcon(parent, icon);
  } catch {
    parent.textContent = '';
  }
}

export function applyTooltip(el: HTMLElement, text: string): void {
  const value = text.trim();
  if (!value) return;
  el.setAttribute('aria-label', value);
  try {
    setTooltip(el, value);
  } catch {
    el.setAttribute('title', value);
  }
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  parent?: HTMLElement,
  text?: string,
): HTMLElementTagNameMap[K] {
  if (parent) return parent.createEl(tag, { cls, text });
  const doc = typeof activeDocument === 'undefined' ? document : activeDocument;
  const element = doc.createElement(tag);
  if (cls) element.className = cls;
  if (text !== undefined) element.textContent = text;
  return element;
}

export function clear(element: HTMLElement): void {
  element.replaceChildren();
}

export function toggleClass(element: HTMLElement, cls: string, enabled: boolean): void {
  element.classList.toggle(cls, enabled);
}

export function button(
  parent: HTMLElement,
  cls: string,
  label: string,
  onClick: () => void,
): HTMLButtonElement {
  const result = el('button', cls, parent);
  result.type = 'button';
  result.setAttribute('aria-label', label);
  applyTooltip(result, label);
  result.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    onClick();
  });
  return result;
}

export function focusWithoutScroll(element: HTMLElement): void {
  try {
    element.focus({ preventScroll: true });
  } catch {
    element.focus();
  }
}

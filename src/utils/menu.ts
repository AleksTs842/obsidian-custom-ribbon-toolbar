import { Menu } from 'obsidian';

let activeMenu: Menu | null = null;
let menuDocument: Document | null = null;
let menuAnchor: HTMLElement | null = null;

/** Hide the menu opened last by this plugin, if it is still open. */
export function closeActiveMenu(doc?: Document): void {
  if (doc && menuDocument !== doc) return;
  const menu = activeMenu;
  activeMenu = null;
  menuDocument = null;
  menuAnchor = null;
  menu?.hide();
}

export function closeMenuForElement(container: HTMLElement): void {
  if (menuAnchor && container.contains(menuAnchor)) closeActiveMenu();
}

/**
 * Show a menu anchored below an element.
 *
 * Opening a second plugin menu hides the first one first. Obsidian closes menus
 * on an outside click, but a floating toolbar can prevent that pointer event
 * from reaching the menu layer, so the plugin closes its own menu explicitly.
 */
export function showMenuAt(menu: Menu, anchor: HTMLElement): void {
  closeActiveMenu();
  activeMenu = menu;
  menuDocument = anchor.ownerDocument;
  menuAnchor = anchor;
  menu.onHide(() => {
    if (activeMenu === menu) {
      activeMenu = null;
      menuDocument = null;
      menuAnchor = null;
    }
  });

  const rect = anchor.getBoundingClientRect();
  menu.showAtPosition({ x: rect.left, y: rect.bottom + 4 }, anchor.ownerDocument);
}

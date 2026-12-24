import type { ButtonConfig } from '../types';

/**
 * Split a group's buttons into visual rows.
 *
 * The break is attached to a button, so a hidden button with `breakAfter` still
 * starts a new row after the last visible button before it. Empty rows and a
 * trailing break are ignored.
 */
export function groupButtonRows(buttons: ButtonConfig[]): ButtonConfig[][] {
  const rows: ButtonConfig[][] = [];
  let row: ButtonConfig[] = [];

  for (const button of buttons) {
    if (!button.hidden) row.push(button);
    if (button.breakAfter && row.length) {
      rows.push(row);
      row = [];
    }
  }

  if (row.length) rows.push(row);
  return rows;
}

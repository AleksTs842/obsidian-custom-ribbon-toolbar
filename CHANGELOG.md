# Changelog

## 1.0.1

- Switched toolbar controls, popovers, table sort indicators, and export links to Obsidian’s DOM helpers. Added tests for moving notes between windows and cleaning up when a popout closes.
- Removed `!important` from toolbar styles and scoped color swatch styles to the picker to prevent Obsidian’s default button background from hiding the colors.
- Split the documentation into English and Russian guides. Both explain installation, updates, and access to vault paths, the clipboard, and local fonts.
- Separated third-party notices from the project’s MIT license and added checks that the production build retains the full notices.
- Added a GitHub Actions workflow to verify release files, attest `main.js` and `styles.css`, and prepare a draft with the three plugin files.

## 1.0.0 — Initial public release

Custom Ribbon Toolbar requires Obsidian 1.13.0 or later on desktop. The interface is available in English and Russian.

- Arrange Obsidian commands, plugin commands, and built-in actions into tabs, groups, and menus. Search the ribbon from the keyboard.
- Customize the reading toolbar and the floating toolbar for selected text independently.
- Format text, choose fonts and colors, and clean up Markdown in Source mode and Live Preview.
- Use the Table tab while editing a table, or sort rows in Reading view without changing the note.
- Save a sequence of text transformations as a chain and preview the result before applying it.
- Export and import toolbar settings and chains.

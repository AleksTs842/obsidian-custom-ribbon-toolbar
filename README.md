# Custom Ribbon Toolbar

A customizable Word-style ribbon toolbar for Obsidian's Markdown editor.

Keep formatting and frequently used commands above your note. Arrange them into tabs, groups, and menus, or use separate toolbars for reading and selected text. The plugin works in Obsidian's Source mode and Live Preview.

[Русский](README.ru.md) · [Installation](#installation) · [Quick start](#quick-start) · [Customization](#customization)

![The default Home ribbon above a note in Live Preview, using the English interface](img/CRT_Main_en.webp)

## Features

- Configurable tabs, groups, and buttons, with drag-and-drop and arrow controls.
- Buttons for Obsidian commands, commands from enabled plugins, built-in actions, and custom menus.
- Custom icons, labels, sizes, and tooltip descriptions.
- Separate reading view and floating selection toolbars.
- Keyboard search across visible ribbon actions.
- Formatting, font and color pickers, text cleanup, and typography commands.
- A contextual Table tab and sortable tables in reading view.
- Reusable chains of text transformations, with optional previews.
- Context menu actions for editing, unlinking, and deleting a single link.
- Settings and chain backups, plus English and Russian interfaces.

## Installation

Requires Obsidian 1.13.0 or later on desktop. Mobile devices are not supported.

### Install from the Obsidian community directory (recommended)

Open [Custom Ribbon Toolbar](https://community.obsidian.md/plugins/custom-ribbon-toolbar) and select **Add to Obsidian**, or install it from the app:

1. Open **Settings → Community plugins**. If prompted, select **Turn on community plugins**.
2. Select **Browse** and search for **Custom Ribbon Toolbar**.
3. Open the plugin, select **Install**, then **Enable**.

### Manual installation

1. Download `main.js`, `manifest.json`, and `styles.css` from the [latest GitHub release](https://github.com/AleksTs842/obsidian-custom-ribbon-toolbar/releases/latest), or [build from source](#build-from-source).
2. Create `<your vault>/.obsidian/plugins/custom-ribbon-toolbar/` and copy the three files into it. If you use a custom configuration folder, replace `.obsidian` with its name.
3. Restart Obsidian if the plugin is missing from the list. Under **Settings → Community plugins**, turn on community plugins if prompted and enable **Custom Ribbon Toolbar**.

## Quick start

1. Open a Markdown note in editing mode. The ribbon appears above the editor.
2. Select text and try **Bold** or **Italic** on Home. These toggles also work on the word under the cursor; using the same toggle again removes that formatting.
3. Open **Settings → Custom Ribbon Toolbar → Commands** to add a command or rearrange the ribbon.
4. To use the selection toolbar, enable it on **Floating toolbar**. For keyboard access, assign a hotkey to **Search toolbar actions** on **Toolbar search**.

Other plugins may add their own toolbars above the note or floating toolbars beside selected text. Using them together can show duplicate or overlapping toolbars. Turn off the extra toolbars in the relevant plugin settings, or disable the plugins you do not need.

## Default layout

| Tab | Groups |
| --- | --- |
| Home | History, Clipboard, Font, Paragraph, Search, Service |
| Insert | Links, Tables, Code and equations, Note elements |
| Tools | Processing, Cleanup, Lines, Transformations, Links |
| View | Modes, Display |
| Table (contextual) | Rows, Columns, Alignment, Processing |

All default buttons use **Small icon**. The Settings button is pinned to the right of Home. The Table tab appears last and becomes active when the cursor enters a Markdown table. Leaving the table returns to the previous tab unless you have chosen another tab. Table can be configured or hidden, but cannot be deleted or reordered. The Table Rows and Columns groups use two rows with explicit row breaks. Built-in actions that open menus, such as Font size, Code block, and Callout, show a menu arrow.

### Reading view and floating toolbars

The reading view toolbar has its own button list. You can hide the toolbar, align it left, center, or right, and customize its buttons independently of the ribbon.

Under **Reading view toolbar → Excluded notes and folders**, hide the reading toolbar for individual notes or whole folders, including subfolders. **Hide/show reading view toolbar for current note** toggles a note exclusion by setting or removing the property `custom-ribbon-toolbar: false` in its frontmatter. Folder exclusions take priority.

The floating toolbar is **disabled by default**. Enable it in settings or with **Toggle floating formatting toolbar**. It has its own formatting buttons and menus, always shown as small icons. Buttons wrap onto multiple rows; you can also insert row breaks. The toolbar prefers the selected placement above or below the text and uses the other side if needed. It stays hidden if neither side has room.

![The floating toolbar beside selected text](img/CRT_Floating_toolbar_en.webp)

![The reading view toolbar](img/CRT_Reading_toolbar_en.webp)

## Customization

Open **Settings → Custom Ribbon Toolbar**:

| Page | What you can change |
| --- | --- |
| General | Interface language, settings import/export, and reset |
| Advanced | Group labels, hotkey display, toolbar wrapping, context menu link actions, table sorting, and link conversion preferences |
| Commands | Ribbon tabs, groups, buttons, and menus |
| Reading view toolbar | Visibility, alignment, exclusions, and a separate button list |
| Floating toolbar | Enable or disable the toolbar, set its placement, and edit buttons and row breaks with a preview |
| Toolbar search | Assign or change its hotkey, or open the search |
| Chains | Create and edit chains, reorder steps, preview results, and import/export chains |

By default, the interface uses Russian when Obsidian is set to Russian, and English otherwise. You can also choose a language under **General → Language**.

![The Commands settings page with a tab, its groups, and button controls expanded](img/CRT_Settings_en.webp)

### Tabs, groups, and buttons

On **Commands**, use **Add tab** and **Add group** to organize your layout. Rename, hide, delete, or reorder items with their controls. Drag to reorder, or use the arrow controls. Groups can also be moved or copied between tabs.

Use **Pin group to the right** in a group's actions to keep it at the right edge; **Unpin group** returns it to the normal flow.

Choose a button type:

- **Add command** — a command from Obsidian or another enabled plugin.
- **Add built-in** — an action provided by this plugin.
- **Add menu** — a menu of commands, built-in actions.

An existing button's action can be replaced with **Change command** or **Change built-in action**. For command buttons, **Require selection or word** disables the button when there is no selection or word under the cursor.

Use **Move to…** or **Copy to…** to place a button in another ribbon group. Command and built-in buttons can also go into a ribbon menu. **Add from toolbar…** in the menu editor copies or moves several existing buttons at once, including into reading view toolbar menus. Nested menus are not supported.

Click an icon to search Lucide icons or enter an icon name. Default icons can be restored. Set a custom label and choose **Small icon**, **Large icon**, or **Large with label**; the same sizes are available for reading view buttons. Floating buttons stay icon-only.

For each tooltip description, keep the default, write your own, or select **Hide hint**. Hiding the hint leaves the button name and assigned hotkey visible. **Advanced → Show hotkeys in tooltips** controls shortcut labels in tooltips, menus, and toolbar search. User-added commands initially use their Obsidian name as the label and their ID as the description. Custom text is not translated; surrounding whitespace is trimmed.

### Wrapping

Enable **Advanced → Auto-wrap when space is tight** to wrap groups and buttons onto a new line instead of scrolling horizontally. **Don't truncate group labels** widens narrow groups so their names fit completely.

In a button's properties, you can also enable **Row break after button** to move subsequent buttons onto a new row within the group.

## Toolbar search

Run **Search toolbar actions** while editing, type a few letters, and press Enter. It searches visible ribbon buttons and menu items, including the Table tab when applicable. Hidden items and the reading/floating toolbar lists are excluded. Built-in actions must be added to the ribbon to appear here.

The plugin assigns no default hotkeys. Set them in **Settings → Hotkeys**; the **Toolbar search** settings page opens that list filtered to its search command. **Open toolbar settings** is also available in the command palette.

With an empty query, results follow tab order. Create a Favorites tab and put it first for quick access. Typed queries are ranked by relevance, with tab order breaking ties. Repeated entries for the same command or built-in action use the first occurrence; an action added as both types can appear twice.

## Formatting and text tools

### Fonts, colors, and alignment

**Font color** and **Background color** offer palettes, recent colors, a native color picker, hex input, and background opacity. Choose a swatch, adjust it, then press **Apply**. Colors use inline HTML, except the default yellow highlight, which uses `==text==`.

**Font size** offers 0.75–3 em and **Default**. **Font family** includes search, previews, recently used fonts, and fonts used in the note. When local font access is available, it also offers installed fonts and **Installed only**. Local font access begins when you first open the picker and may request permission. Missing fonts are dimmed in the full list; an unmatched search can be applied as a custom family. Color, size, and family can share an existing HTML span.

In **Home → Font**, **Font options** contains subscript, superscript, and **Custom background color…**. **Change case** includes Sentence case, lowercase, UPPERCASE, Capitalize each word, and tOGGLE cASE; the programming-style cases are in **Utilities → Transformations → Code naming**. **Highlight** offers Obsidian's standard highlight colors, while **Font color** opens the custom color picker. **Font family** and **Font size** come first.

**Headings** changes the current or selected lines to body text or levels 1–6. **Alignment** wraps selected text in an HTML paragraph, or inserts an empty wrapper when nothing is selected. Selecting an existing wrapper lets you change its alignment or remove it by choosing the same alignment again. **Lists and sections** renumbers lists and moves list items or heading sections.

### Clear formatting

**Clear formatting** works only on a selection. It removes inline Markdown formatting, inline code markers, HTML formatting tags, and paragraph alignment wrappers. Heading, list, task, and quote markers are retained; inline formatting inside those structures is removed. Recognized links, images, tables, fenced code, math, and comments are preserved, subject to the [partial-selection limitation](#limitations).

Selecting exactly the inner text of an alignment wrapper also removes the wrapper. A partial inner selection leaves the alignment intact.

**Convert code block to text** removes fence lines from code blocks at the cursor or intersecting the selection, in one undoable edit. Their contents may then render as Markdown. Find it in Obsidian's command palette, or add **Remove code block formatting** through **Add built-in** to include it in toolbar search.

### Insertions and tables

Insert a linked table of contents, the current date and time, or one of 13 standard callout types. **Table** opens a 10 × 8 size grid; choose dimensions with the mouse or arrow keys.

In **Callout → More callouts…**, search standard types and custom types defined in enabled CSS snippets. **Insert → Tables** contains **Table** and **Convert text to table**. In **Insert → Code and equations**, **Equation** wraps a single-line selection as inline math or a multiline selection as a block equation, **Code block** offers a choice of language, and **Inline code** toggles code formatting. **Convert text to table** turns two or more selected text rows into a Markdown table, using the first row as the header. **Insert → Note elements** collects callouts, comments, horizontal rules, tables of contents, and date and time.

The contextual **Table** tab provides row and column operations, alignment, sorting, duplicate removal, transposition, formatting, and conversion to text. In reading view, click a table header to sort ascending, click again for descending, and a third time to restore the original order. Shift-click adds secondary sort columns. Reading view sorting does not change the note and can be disabled under **Advanced → Sort tables by header**.

### Cleanup and transformations

- **Utilities → Cleanup** removes trailing spaces, collapses blank lines, and removes invisible characters. **Markdown markup** normalizes emphasis and bullets. These actions use the selection or the whole note.
- **Utilities → Processing** groups **Advanced replace…**, **Extract matches**, and **Run chain…**. The separate **Home → Search** group provides the standard **Find** and **Replace** commands.
- **Normalize dates** works on all text, tables only, or callouts only.
- **Extract matches** collects wiki links, tags, URLs, tasks, or matches for a custom literal or regex pattern from the selection or note. Insert the results at the cursor, copy them, or replace a selection; duplicate removal is optional.
- **Transliterate** converts Russian Cyrillic letters in the selection to Latin characters.
- **Advanced replace…** supports literal text or JavaScript regular expressions, whole words, capture-group replacements, and case preservation. Choose **Plain text**, **Markdown content**, **Everything, including frontmatter and code**, **Tables only**, **Callouts only**, or **Code only**. The Find field uses the selection or current word when it is a non-empty single line of up to 1,024 characters after trimming.
- **Home → Paragraph → Lists and sections** renumbers lists and moves list items or heading sections with their contents.
- In **Tools → Links**, **Unlink** keeps the display text. **Delete links** removes the text as well. Both work on complete wiki links, Markdown links, and angle-bracketed web addresses in the selection or current line. They skip images, embeds, inline code, and fenced code blocks.
- **Convert Markdown links to wiki links** and **Convert wiki links to Markdown** handle internal links, headings, blocks, aliases, and attachments. Find them with **Tools → Links → Link conversion**, along with **Convert bare URLs**. In **Advanced**, use **Resolve links through the vault**, **Markdown link path format**, and **Link text for headings** to control the result. With vault resolution enabled, unresolved wiki links are left unchanged. Chains use text conversion without vault resolution.
- **Editor context menu:** right-click a wiki link, internal or external Markdown link, or angle-bracketed HTTP/HTTPS autolink to access **Edit link (dialog)**, **Unlink**, and **Delete link**. The actions are available in Source Mode and Live Preview and always target only the link under the cursor. **Edit link (dialog)** opens the existing insert-link dialog with the original display text and destination prefilled; unchanged links are saved without rewriting their original syntax. **Unlink** keeps the display text, while **Delete link** removes the link together with its text. Images, wiki embeds, inline code, fenced code blocks, and links inside them are skipped, and no actions appear while text is selected or in Reading View. The toggle **Advanced → Link actions in context menu** is on by default and applies immediately without reloading Obsidian.

Toolbar commands and the editor context menu work on different scopes:

| Where you invoke it | Scope |
| --- | --- |
| Command palette and ribbon toolbar | Selection or current line |
| Editor context menu | One specific link |

**Utilities → Lines** shows ascending and descending sort, duplicate-line removal, and two menus for the selection or current block:

| Menu | Actions |
| --- | --- |
| Join and split | Merge lines, Join lines with a separator, Split at punctuation, Split by separator |
| Other line operations | Duplicate line or selection, Move line up/down, Reverse lines, Add text to line starts and ends |

**Wrap lines** adds a prefix and suffix to non-empty lines; recent pairs can be reused. **Remove duplicate lines** keeps the first occurrence of repeated lines or list items within each block, optionally ignoring case. **Join lines** joins plain-text lines using a chosen separator; headings, lists, quotes, tables, and code are not accepted. **Split by separator** splits at a literal separator, with options to trim items and skip empty ones.

**Join lines** and **Split by separator** use a separator you specify. They are separate from **Merge lines** and **Split at punctuation**, which use built-in rules. Block operations stop at blank lines and code fences.

Typography commands handle tabs, punctuation spacing, em dashes, repeated spaces, quotes, and apostrophes. **Convert quotes and apostrophes** is in **Utilities → Transformations**; the other typography actions are available through the command palette or as chain steps.

These transformations protect recognized Markdown structures according to the action and target. Typography can change link labels while preserving destinations. See [Limitations](#limitations) for partial selections.

## Chains

In **Settings → Custom Ribbon Toolbar → Chains**, create a chain or use **Add example…** for a Russian or English typography example. Add steps, set their parameters, and reorder them. You can save up to **20 chains**, each with up to **20 steps**.

Choose **Selection or block** or **Selection or document**. Without a selection, the first uses the current block and the second uses the whole note, including frontmatter. Protection depends on the steps and their parameters. Preview is off by default. Previewing in the chain editor does not apply changes.

Use **Run chain…** from the command palette or **Utilities → Processing** to apply a saved chain. Steps run in order and the result is one undoable edit. A failed step leaves the note unchanged. Empty chains and chains with unavailable steps or invalid parameters are shown disabled with a reason.

Use **Export chains…** for all chains or **Export** for one. Import with **Add to existing chains** or **Replace all chains**. Chain files are separate from panel settings backups.

## Backups, updates, and reset

Under **General**, **Export…** downloads or copies a JSON settings backup. **Import…** accepts a file or pasted JSON, validates it, shows a summary, and lets you keep the current interface language. These files exclude chains; importing settings leaves saved chains unchanged.

Settings are stored in `data.json` and retained between updates. Individual migrations may add or update standard tabs, buttons, menus, and icons. Not every new default button is added automatically; use **Add built-in** for missing actions.

To update from Obsidian, open **Settings → Community plugins**, select **Check for updates**, and update **Custom Ribbon Toolbar** from the list. For a manual update, download `main.js`, `manifest.json`, and `styles.css` from the new release, turn off **Custom Ribbon Toolbar** under **Settings → Community plugins**, replace those three files in the plugin folder, then turn the plugin back on. Keep the existing `data.json`.

**Reset to defaults** restores the three toolbars and resets group label display and truncation, hotkey display, wrapping, hidden properties, table sorting, and floating placement. It preserves language, reading toolbar mode and alignment, exclusions, floating toolbar enablement, chains, link preferences, and color/font history.

## Privacy and permissions

The plugin makes no network requests and collects no telemetry. Commands from other plugins that you add to the toolbar or menus run with their own behavior and data access.

The plugin reads vault data only for its features:

- **Note and folder pickers:** the note picker for reading view exclusions lists Markdown file paths from Obsidian's vault (`vault.getMarkdownFiles()`). The folder picker lists folders from Obsidian's loaded vault file objects (`vault.getAllLoadedFiles()`).
- **Reading view exclusions:** the exclusions list and the `custom-ribbon-toolbar` property check read note properties from Obsidian's metadata cache. Excluding a note sets `custom-ribbon-toolbar: false` in its properties through `processFrontMatter`. Removing the exclusion deletes that key. Folder exclusions take priority: the toggle command reports the folder exclusion for a note in an excluded folder and does not change its properties.
- **Link conversion:** when **Resolve links through the vault** is enabled, link conversion reads the metadata cache to resolve note paths and heading names.
- **Local fonts:** the first time you open the font family picker, the plugin may read installed font names through the `queryLocalFonts` API when it is available. The system or the app may ask for permission; if you decline or the API is unavailable, the built-in font list remains available.

**Clipboard:** **Paste** is the only action that reads the clipboard; it reads plain text and replaces the selection or inserts at the cursor. Plain text is written to the clipboard only by six explicit actions: **Copy**, **Cut**, **Copy to clipboard** in **Extract matches**, **Copy to clipboard** in **Export settings** (settings JSON), **Copy to clipboard** in **Export chains** (chains JSON), and **Copy command ID** on the **Ribbon toolbar search** settings page. **Cut** removes the selection only after copying succeeds; if copying fails, the text stays unchanged. When the clipboard is unavailable, the plugin shows **Clipboard is unavailable.** Copying JSON to the clipboard is separate from **Download JSON**, which saves a JSON file.

## Limitations

- **Inline HTML in Live Preview:** Markdown inside colored or styled HTML spans may stay raw while editing, even when it renders in Reading view.
- **Partial selections:** some actions recognize protected regions only from the selected fragment. Selecting the contents of a code block or link without its markup may lose that context. For example, Clear formatting changes selected `**bold**` inside a code block to `bold`. This also affects chain steps.
- **Menus and shortcuts:** menu items have no individual sizes or tooltip descriptions. A built-in action shows a hotkey only if its own registered command or a matching Obsidian command has one assigned.
- **Clipboard:** Cut, Copy, and Paste use plain text; rich text and images are not preserved.
- **Large operations:** regex searches have a two-second timeout and a 200,000-character input limit, plus limits on matches and captured text. The general input limit for Advanced replace, Normalize dates, and chains is 500,000 characters; output and intermediate chain results have the same limit. Regex steps still use the lower input limit. Exceeding a limit cancels the operation without applying changes.
- **Command context:** commands from other plugins may require their own view or editor context. Unavailable commands produce a notice.

## Build from source

Use Node.js **24.x, version 24.15 or later**. Development and CI use **24.19.0**, recorded in `.nvmrc`. Download or clone the sources and run these commands from the project root:

```sh
npm ci --ignore-scripts
npm run package
```

Copy only `main.js`, `manifest.json`, and `styles.css` from `dist/custom-ribbon-toolbar/` into the plugin folder and keep the existing `data.json`. The `dist/custom-ribbon-toolbar/` folder also contains `LICENSE` for local verification. To build only `main.js`, use `npm run build`; `npm run dev` rebuilds it as you edit. Run `npm run check` to run all checks and package the plugin. See [RELEASING.md](RELEASING.md) for validation and release instructions.

## Acknowledgements

Thanks to AwesomeDog for [Awesome Format Bar](https://github.com/AwesomeDog/obsidian-awesome-format-bar), the main inspiration for Custom Ribbon Toolbar. Local font support, the table size picker, table text parsing, and bare URL linking are adapted from [Awesome Format Bar at revision 8223c78](https://github.com/AwesomeDog/obsidian-awesome-format-bar/tree/8223c783396b6d881bace9096300ec4b09a3952a), licensed under the MIT License.

Thanks to NatLee for [Word Mode](https://github.com/NatLee/obsidian-word-mode), which influenced the toolbar’s design. Custom Ribbon Toolbar adapts some of its CSS.

The plugin includes icons from [Lucide](https://lucide.dev/), some of which are based on [Feather](https://feathericons.com/).

## License

Custom Ribbon Toolbar is released under the [MIT License](LICENSE).

Copyright © 2026 AleksTs842.

See [Third-party notices](THIRD_PARTY_NOTICES.md) for third-party licenses and copyright notices.

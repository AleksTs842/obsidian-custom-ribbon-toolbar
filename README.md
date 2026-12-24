# Custom Ribbon Toolbar

A customizable Word-style ribbon toolbar for Obsidian's Markdown editor.

Keep formatting and frequently used commands above your note. Arrange them into tabs, groups, and menus, or use separate toolbars for reading and selected text. The plugin works in Obsidian's Source mode and Live Preview.

[Русский](#custom-ribbon-toolbar-русский) · [Installation](#installation) · [Quick start](#quick-start) · [Customization](#customization)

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
- Settings and chain backups, plus English and Russian interfaces.

## Installation

Requires **Obsidian 1.13.0 or later on desktop**. Mobile is not supported. The plugin makes no network requests and collects no telemetry.

1. Obtain `main.js`, `manifest.json`, and `styles.css` from a plugin release, or [build from source](#build-from-source).
2. Create `<your vault>/.obsidian/plugins/custom-ribbon-toolbar/` and copy the three files into it.
3. Restart Obsidian if the plugin does not appear in the list.
4. Open **Settings → Community plugins**, enable community plugins if needed, and enable **Custom Ribbon Toolbar**.

If you use a custom configuration folder, replace `.obsidian` with its name.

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
| Utilities | Processing, Cleanup, Lines, Transformations |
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
| Advanced | Group labels, hotkey display, toolbar wrapping, table sorting, and link conversion preferences |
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
- **Convert Markdown links to wiki links** and **Convert wiki links to Markdown** handle internal links, headings, blocks, aliases, and attachments. Find them with **Utilities → Transformations → Link conversion**, along with **Convert bare URLs**. In **Advanced**, use **Resolve links through the vault**, **Markdown link path format**, and **Link text for headings** to control the result. With vault resolution enabled, unresolved wiki links are left unchanged. Chains use text conversion without vault resolution.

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

**Reset to defaults** restores the three toolbars and resets group label display and truncation, hotkey display, wrapping, hidden properties, table sorting, and floating placement. It preserves language, reading toolbar mode and alignment, exclusions, floating toolbar enablement, chains, link preferences, and color/font history.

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

Copy the contents of `dist/custom-ribbon-toolbar/` into the plugin folder. To build only `main.js`, use `npm run build`; `npm run dev` rebuilds it as you edit. Run `npm run check` to run all checks and package the plugin. See [RELEASING.md](RELEASING.md) for validation and release instructions.

## License

MIT. See [LICENSE](LICENSE).

[Awesome Format Bar](https://github.com/AwesomeDog/obsidian-awesome-format-bar) by AwesomeDog ([MIT](https://github.com/AwesomeDog/obsidian-awesome-format-bar/blob/main/LICENSE)) was the main source of inspiration for this plugin. [Word Mode](https://github.com/NatLee/obsidian-word-mode) by NatLee (MIT) also influenced the visual design, and parts of the CSS are adapted from it.

Bundled SVG icons come from [Lucide](https://lucide.dev/) (ISC), including icons derived from Feather (MIT). Full license notices for the adapted CSS and bundled icons are included in LICENSE and the built `main.js`.

---

# Custom Ribbon Toolbar (Русский)

Настраиваемая ленточная панель инструментов в стиле Word для Markdown-редактора Obsidian.

Вынесите инструменты форматирования и часто используемые команды прямо над заметкой. Организуйте их во вкладки, группы и меню, а также настройте отдельные панели для режима чтения и работы с выделенным текстом. Плагин работает в штатном редакторе Obsidian — в режимах исходного кода и динамического просмотра.

[English](#custom-ribbon-toolbar) · [Установка](#установка) · [Быстрый старт](#быстрый-старт) · [Настройка](#настройка)

![Стандартная панель «Главная» над заметкой в Live Preview, русский интерфейс](img/CRT_Main_ru.webp)

## Возможности

- Настраиваемые вкладки, группы и кнопки: перемещение перетаскиванием и клавишами со стрелками.
- Кнопки для команд Obsidian, активных плагинов, встроенных действий и собственных меню.
- Настройка иконок, подписей, размеров и текста всплывающих подсказок.
- Отдельная панель для режима чтения и плавающая панель при выделении текста.
- Быстрый поиск с клавиатуры по видимым командам основной панели.
- Форматирование, выбор шрифтов и цвета, очистка текста и типографика.
- Контекстная вкладка для работы с таблицами; сортировка по столбцам таблицы в режиме просмотра.
- Сохранённые цепочки преобразований с возможностью предпросмотра.
- Резервное копирование настроек и цепочек; интерфейс на русском и английском языках.

## Установка

Требуется **Obsidian 1.13.0 или новее для компьютера**. Мобильные устройства не поддерживаются. Плагин не отправляет сетевых запросов и не собирает телеметрию.

1. Скачайте файлы `main.js`, `manifest.json` и `styles.css` со страницы релизов или [соберите плагин из исходников](#сборка-из-исходников).
2. Создайте папку `<ваше хранилище>/.obsidian/plugins/custom-ribbon-toolbar/` и скопируйте туда эти файлы.
3. Откройте **«Настройки → Сторонние плагины»**, при необходимости разрешите их использование и включите **Custom Ribbon Toolbar**.
4. Если плагин не появился в списке, перезапустите Obsidian.

Если папка конфигурации переименована, используйте её имя вместо `.obsidian`.

## Быстрый старт

1. Откройте Markdown-заметку в режиме редактирования — панель появится над редактором.
2. Выделите текст и нажмите **«Полужирный»** или **«Курсив»** на вкладке «Главная». Эти кнопки также применяются к слову под курсором; повторное нажатие снимает форматирование.
3. Откройте **«Настройки → Custom Ribbon Toolbar → Настройка команд»**, чтобы добавить нужные команды или изменить расположение элементов.
4. Включите панель для выделенного текста на странице **«Плавающая панель»**. Для быстрого доступа с клавиатуры назначьте горячую клавишу команде **«Поиск по панели»** на одноимённой странице.

Другие плагины могут добавлять собственные панели. При совместном использовании они могут дублироваться или перекрывать друг друга — в этом случае отключите лишние панели в настройках соответствующих плагинов либо сами эти плагины.

## Стандартная раскладка

| Вкладка | Группы |
| --- | --- |
| Главная | История, Буфер обмена, Шрифт, Абзац, Поиск, Сервис |
| Вставка | Ссылки, Таблицы, Код и формулы, Элементы заметки |
| Инструменты | Обработка, Очистка, Строки, Преобразования |
| Вид | Режимы, Отображение |
| Таблица (контекстная) | Строки, Столбцы, Выравнивание, Обработка |

Все стандартные кнопки имеют размер **«Маленькая иконка»**. Кнопка настроек закреплена справа на «Главной». Вкладка «Таблица» появляется последней и становится активной при входе курсора в Markdown-таблицу. При выходе возвращается прежняя вкладка, если вы не выбрали другую. Вкладку «Таблица» можно настраивать и скрывать, но нельзя удалить или переставить. Группы «Строки» и «Столбцы» на вкладке «Таблица» разложены на два ряда явными разрывами строк. Встроенные действия, открывающие меню, например размер шрифта, блок кода и выноска, показывают стрелку меню.

### Панели чтения и выделения

У панели чтения собственные кнопки. Панель можно скрыть, выровнять по левому краю, по центру или по правому краю, а её кнопки настроить независимо от основной панели.

В разделе **«Панель в режиме просмотра → Исключённые заметки и папки»** можно скрыть панель чтения для отдельных заметок или целых папок, включая вложенные. Команда **«Скрыть/показать панель в режиме просмотра для текущей заметки»** добавляет или удаляет свойство `custom-ribbon-toolbar: false` во frontmatter заметки. Исключение папки имеет приоритет.

Плавающая панель **по умолчанию выключена**. Включите её в настройках или командой **«Включить/выключить плавающую панель форматирования»**. У неё собственные кнопки форматирования и меню, всегда с маленькими иконками. Кнопки переносятся на несколько рядов; можно задать разрывы строк вручную. Панель предпочитает выбранную позицию над или под текстом, при нехватке места переходит на другую сторону. Если места нет с обеих сторон, она остаётся скрытой.

![Плавающая панель рядом с выделенным текстом](img/CRT_Floating_toolbar_ru.webp)

![Панель в режиме просмотра](img/CRT_Reading_toolbar_ru.webp)

## Настройка

Откройте **«Настройки → Custom Ribbon Toolbar»**:

| Страница | Что можно настроить |
| --- | --- |
| Основные | Язык интерфейса, импорт и экспорт настроек, сброс |
| Дополнительно | Названия групп, показ горячих клавиш, перенос панели, сортировка таблиц и конвертация ссылок |
| Настройка команд | Вкладки, группы, кнопки и меню ленточной панели |
| Панель в режиме просмотра | Видимость, выравнивание, исключения и собственный список кнопок |
| Плавающая панель | Включение, позиция, предпросмотр, кнопки и разрывы строк |
| Поиск по панели | Назначение горячей клавиши и запуск поиска |
| Цепочки | Создание и редактирование цепочек, порядок шагов, предпросмотр, импорт и экспорт |

По умолчанию интерфейс русский, если в Obsidian выбран русский язык, и английский в остальных случаях. Язык можно выбрать вручную в **«Основные → Язык»**.

![Страница «Настройка команд» с раскрытой вкладкой, её группами и настройками кнопок](img/CRT_Settings_ru.webp)

### Вкладки, группы и кнопки

На странице **«Настройка команд»** используйте кнопки **«Добавить вкладку»** и **«Добавить группу»**. Элементы можно переименовывать, скрывать, удалять и перемещать перетаскиванием или кнопками со стрелками. Группы также можно переносить и копировать между вкладками.

В меню действий группы выберите **«Закрепить группу справа»**, чтобы выровнять её по правому краю. Пункт **«Открепить группу»** возвращает её к исходному расположению.

Выберите тип кнопки:

- **«Добавить команду»** — команда Obsidian или другого активного плагина.
- **«Добавить built-in»** — встроенное действие этого плагина.
- **«Добавить меню»** — выпадающий список, объединяющий команды Obsidian и встроенные действия.

У существующей кнопки можно выбрать **«Сменить команду»** или **«Сменить встроенное действие»**. Для кнопок команд предусмотрена опция **«Нужно выделение или слово»**: она отключает кнопку, если текст не выделен и курсор не находится на слове.

С помощью **«Переместить в…»** и **«Скопировать в…»** кнопку можно перенести в другую группу основной панели, а команды и встроенные действия — ещё и в её меню. Кнопка **«Добавить из панели…»** в редакторе меню позволяет скопировать или переместить сразу несколько существующих кнопок, в том числе в меню панели для режима чтения. Вложенные меню не поддерживаются.

Нажмите на иконку, чтобы найти значок Lucide или ввести его название. При необходимости можно вернуть стандартную иконку. Задайте собственную подпись и размер: **«Маленькая иконка»**, **«Большая иконка»** или **«Большая с подписью»**. Те же размеры доступны и на панели для режима чтения, а на плавающей панели всегда используются маленькие иконки.

Описание во всплывающей подсказке может быть стандартным, пользовательским или скрытым через **«Скрыть подсказку»**. Название кнопки и горячая клавиша при этом остаются. Опция **«Дополнительно → Показывать горячие клавиши в подсказках»** управляет отображением сочетаний клавиш в подсказках, меню и поиске. Для добавленных команд подписью по умолчанию служит название из Obsidian, а описанием — ID команды. Пользовательский текст не переводится, а пробелы по краям автоматически удаляются.

### Перенос строк

Включите **«Дополнительно → Автоматический перенос при нехватке ширины»**, чтобы группы и кнопки переносились на новую строку вместо появления горизонтальной прокрутки. Опция **«Не обрезать подписи групп»** расширяет узкие группы, чтобы их названия помещались целиком.

В свойствах кнопки также можно включить пункт **«Разрыв строки после кнопки»** — он переносит последующие кнопки на новый ряд внутри группы.

## Поиск по панели

Вызовите **«Поиск по панели»** в режиме редактирования, введите несколько букв и нажмите Enter. Поиск охватывает видимые кнопки и пункты меню ленточной панели, включая контекстную вкладку «Таблица», когда она активна. Скрытые элементы, а также элементы панели для режима чтения и выделенного текста в поиске не участвуют. Встроенные действия появляются в результатах поиска только после их добавления на ленточную панель.

Плагин не назначает сочетания клавиш по умолчанию. Задайте их в настройках горячих клавиш Obsidian — со страницы **«Поиск по панели»** можно сразу открыть этот список с фильтром по нужной команде. Команда **«Открыть настройки панели»** также доступна в палитре команд.

При пустом запросе результаты отображаются в порядке вкладок. Например, вы можете создать вкладку «Избранное» и поставить её первой для быстрого доступа. После ввода запроса результаты сортируются по релевантности, а при равной оценке учитывается порядок вкладок. Если одна и та же команда или встроенное действие встречаются на панели несколько раз, в результатах показывается только первое вхождение. Однако действие, добавленное одновременно обоими способами (как команда и как встроенное действие), может появиться дважды.

## Форматирование и работа с текстом

### Шрифты, цвета и выравнивание

В меню **«Цвет текста»** и **«Цвет фона»** доступны палитры, недавние цвета, системный выбор цвета, поле для ввода HEX-кода и настройка прозрачности фона. Выберите цвет, отрегулируйте его и нажмите **«Применить»**. Цвета сохраняются как встроенный HTML, за исключением стандартного жёлтого выделения, для которого используется синтаксис `==текст==`.

**«Размер шрифта»** позволяет выбрать значение от `0.75` до `3 em` или вернуть вариант **«По умолчанию»**. В **«Шрифт (Font)»** доступны поиск, предпросмотр, недавние шрифты и шрифты, уже используемые в заметке. Если доступен список локальных шрифтов, в окне появляются установленные варианты и переключатель **«Только установленные»**. Список загружается при первом открытии окна — при этом может потребоваться разрешение. В полном списке отсутствующие шрифты отображаются приглушённым цветом; если поиск не дал результатов, можно указать собственное семейство шрифтов. Цвет, размер и семейство шрифта при возможности применяются к существующей HTML-обёртке.

В разделе **«Главная → Шрифт»** меню **«Параметры шрифта»** содержит подстрочный и надстрочный текст, а также **«Произвольный цвет фона…»**. В меню **«Регистр»** доступны варианты «Как в предложении», «все строчные», «ВСЕ ПРОПИСНЫЕ», «Каждое слово с прописной» и «иЗМЕНИТЬ РЕГИСТР»; варианты для программирования находятся в **«Инструменты → Преобразования → Имена в коде»**. Меню **«Выделение»** содержит стандартные цвета выделения Obsidian, а **«Цвет текста»** открывает расширенную палитру. **«Шрифт»** и **«Размер шрифта»** стоят первыми.

**«Заголовки»** применяется к текущей строке или ко всем выделенным строкам. **«Выравнивание»** оборачивает выделенный фрагмент в HTML-абзац, а если ничего не выделено — вставляет пустую обёртку. Если выделить существующую обёртку, можно изменить выравнивание или снять его повторным выбором того же варианта. **«Списки и разделы»** перенумеровывает списки и перемещает пункты списков или разделы.

### Очистка форматирования

**«Очистить форматирование»** работает только с выделенным текстом. Команда снимает строчное форматирование Markdown, маркеры встроенного кода, форматирующие HTML-теги и обёртки выравнивания абзацев. Маркеры заголовков, списков, задач и цитат сохраняются, а форматирование текста внутри них удаляется. Распознанные ссылки, изображения, таблицы, блоки кода, формулы и комментарии остаются нетронутыми с учётом [ограничений частичного выделения](#ограничения).

Если выделить весь текст внутри обёртки выравнивания, сама обёртка тоже будет удалена. При частичном выделении выравнивание сохраняется.

**«Превратить блок кода в текст»** удаляет ограничители блоков кода под курсором или попадающих в выделение; изменение можно отменить одним шагом. После этого содержимое может отображаться как обычный Markdown. Команда доступна в палитре команд Obsidian. Чтобы она появлялась в поиске по панели, добавьте **«Убрать форматирование блока кода»** через **«Добавить built-in»**.

### Вставки и таблицы

В заметку можно вставить оглавление со ссылками, текущую дату и время или один из 13 стандартных типов выносок. Кнопка **«Таблица»** открывает сетку 10 × 8, где нужный размер можно выбрать мышью или клавишами со стрелками.

В меню **«Выноска → Больше выносок…»** доступен поиск по стандартным и пользовательским типам выносок из активных CSS-сниппетов. В группе **«Вставка → Таблицы»** находятся **«Таблица»** и **«Преобразовать текст в таблицу»**. В группе **«Вставка → Код и формулы»** кнопка **«Формула»** оборачивает однострочное выделение во встроенную формулу, а многострочное — в блочную; **«Блок кода»** позволяет выбрать язык подсветки; **«Код в строке»** переключает оформление кода. Команда **«Преобразовать текст в таблицу»** превращает две или более выделенных строк в Markdown-таблицу, используя первую строку в качестве заголовка. В группе **«Вставка → Элементы заметки»** собраны выноски, комментарии, горизонтальная линия, оглавление и дата с временем.

Контекстная вкладка **«Таблица»** содержит операции со строками и столбцами, выравнивание, сортировку, форматирование и меню **«Другие операции с таблицей»** с удалением дубликатов, транспонированием и преобразованием в текст. В режиме просмотра щелчок по заголовку столбца сортирует строки по возрастанию, повторный — по убыванию, а третий возвращает исходный порядок. `Shift` + щелчок добавляет дополнительные столбцы в сортировку. Такая сортировка не изменяет исходный текст заметки; её можно отключить в разделе **«Дополнительно → Сортировка таблиц по заголовку»**.

### Очистка и преобразования

- **«Инструменты → Очистка»** удаляет пробелы в конце строк, убирает лишние пустые строки и невидимые символы. Меню **«Разметка Markdown»** нормализует выделение и маркеры списков. Эти действия применяются к выделенному фрагменту или ко всей заметке.
- **«Инструменты → Обработка»** объединяет **«Расширенная замена…»**, **«Извлечь совпадения»** и **«Выполнить цепочку…»**. Стандартные команды **«Найти»** и **«Заменить»** находятся в группе **«Главная → Поиск»**.
- **«Нормализовать даты»** обрабатывает весь текст, только таблицы или только выноски.
- **«Извлечь совпадения»** собирает вики-ссылки, теги, URL, задачи или совпадения по собственному текстовому шаблону либо регулярному выражению из выделения или всей заметки. Результат можно вставить в позицию курсора, скопировать или заменить им выделение; удаление дубликатов можно включить или отключить.
- **«Транслитерировать»** преобразует русскую кириллицу в выделенном тексте в латиницу.
- **«Расширенная замена…»** поддерживает обычный текст и регулярные выражения JavaScript, поиск целых слов, группы захвата при замене и сохранение регистра. Доступны области **«Обычный текст»**, **«Содержимое Markdown»**, **«Везде, включая свойства и код»**, **«Только таблицы»**, **«Только выноски»** и **«Только код»**. Поле поиска автоматически заполняется выделенным фрагментом или словом под курсором, если после удаления пробелов по краям получается непустая однострочная запись длиной до 1024 символов.
- **«Главная → Абзац → Списки и разделы»** перенумеровывает списки и перемещает их пункты или разделы под заголовками вместе с содержимым.
- **«Преобразовать Markdown-ссылки в вики-ссылки»** и **«Преобразовать вики-ссылки в Markdown»** работают с внутренними ссылками, заголовками, блоками, псевдонимами и вложениями. Они находятся в **«Инструменты → Преобразования → Преобразование ссылок»** вместе с командой **«Оформить URL как ссылки Markdown»**. В разделе **«Дополнительно»** настроек плагина настраиваются разрешение путей через хранилище, формат Markdown-путей и подписи ссылок на заголовки. При включённом разрешении путей ненайденные вики-ссылки остаются без изменений. В цепочках используется преобразование текста без разрешения путей через хранилище.

На вкладке **«Инструменты → Строки»** видны кнопки сортировки по возрастанию и убыванию, удаления дубликатов и два меню для выделения или текущего блока:

| Меню | Действия |
| --- | --- |
| Объединение и разделение | Объединить строки, Объединить через разделитель, Разделить по знакам препинания, Разделить по разделителю |
| Другие операции со строками | Дублировать строку или выделение, Переместить строку выше/ниже, Обратный порядок строк, Добавить текст в начало и конец строк |

**«Добавить текст в начало и конец строк»** добавляет префикс и суффикс к непустым строкам; недавние пары можно использовать повторно. **«Удалить повторяющиеся строки»** сохраняет первое вхождение повторяющихся строк или пунктов списка в каждом блоке, при желании без учёта регистра. **«Объединить через разделитель»** соединяет строки обычного текста выбранным разделителем; заголовки, списки, цитаты, таблицы и код не поддерживаются. **«Разделить по разделителю»** разбивает текст по заданному разделителю; можно удалять пробелы по краям и пропускать пустые элементы.

**«Объединить через разделитель»** и **«Разделить по разделителю»** используют заданный вами разделитель. Они отличаются от **«Объединить строки»** и **«Разделить по знакам препинания»**, работающих по встроенным правилам. Блочные операции останавливаются на пустых строках и блоках кода.

Типографские команды обрабатывают табуляции, пробелы вокруг знаков препинания и тире, повторяющиеся пробелы, кавычки и апострофы. Команда **«Преобразовать кавычки и апострофы»** находится в **«Инструменты → Преобразования»**; остальные типографские действия доступны через палитру команд или как шаги цепочек.

Преобразования сохраняют распознанные конструкции Markdown в зависимости от действия и выбранной области. Типографика может менять подписи ссылок, не затрагивая их адреса. Для частичных выделений действуют [ограничения](#ограничения).

## Цепочки

В разделе **«Настройки → Custom Ribbon Toolbar → Цепочки»** создайте новую цепочку или нажмите **«Добавить пример…»**, чтобы загрузить готовый шаблон для русской или английской типографики. Добавьте нужные шаги, настройте их параметры и порядок выполнения. Можно сохранить до **20 цепочек** по **20 шагов** в каждой.

Выберите область действия: **«Выделение или блок»** либо **«Выделение или тело заметки»**. Если текст не выделен, первый вариант обрабатывает текущий блок, а второй — всю заметку, включая frontmatter. Защита конструкций Markdown зависит от выбранных шагов и их параметров. Предпросмотр по умолчанию отключён, а запуск предпросмотра из редактора цепочки не вносит изменений в заметку.

Запустить сохранённую цепочку можно через команду **«Выполнить цепочку…»** в палитре команд или в группе **«Инструменты → Обработка»**. Шаги выполняются последовательно, а весь результат можно отменить одним действием. Если на каком-либо шаге возникает ошибка, заметка остаётся без изменений. Пустые цепочки, а также цепочки с неизвестными действиями или некорректными параметрами запустить нельзя — рядом с ними отображается причина.

Можно экспортировать как одну цепочку, так и все сразу, а затем импортировать их в режиме **«Добавить к существующим цепочкам»** или **«Заменить все цепочки»**. Файлы цепочек хранятся отдельно от резервных копий настроек панели.

## Резервные копии, обновления и сброс

В разделе **«Основные»** кнопка **«Экспорт…»** позволяет скачать файл JSON с настройками или скопировать его в буфер обмена. Кнопка **«Импорт…»** принимает файл или вставленный JSON, проверяет его, показывает сводку и позволяет сохранить текущий язык интерфейса. Цепочки в этот экспорт не входят и при импорте настроек не изменяются.

Настройки хранятся в файле `data.json` и не теряются при обновлениях. Отдельные миграции при обновлении могут добавлять или обновлять стандартные вкладки, кнопки, меню и иконки. Не все новые кнопки появляются автоматически — недостающие действия можно добавить вручную через **«Добавить built-in»**.

Кнопка **«Сбросить к настройкам по умолчанию»** восстанавливает все три панели и сбрасывает отображение и обрезку названий групп, показ горячих клавиш, перенос строк, скрытие свойств, сортировку таблиц и позицию плавающей панели. При этом сохраняются язык интерфейса, режим показа и выравнивание панели для режима чтения, исключения, состояние плавающей панели, цепочки, настройки ссылок, а также история цветов и шрифтов.

## Ограничения

- **Встроенный HTML в режиме динамического просмотра:** Markdown внутри текста с HTML-оформлением может отображаться как исходный текст при редактировании, даже если он корректно рендерится в режиме просмотра.
- **Частичные выделения:** некоторые действия распознают защищённые области только по выделенному фрагменту. Если выделить содержимое блока кода или ссылки без окружающей разметки, контекст может потеряться. Например, очистка форматирования превратит выделенное `**жирный**` внутри блока кода в `жирный`. Это касается и шагов цепочек.
- **Меню и горячие клавиши:** у пунктов меню нет индивидуальных размеров и описаний во всплывающих подсказках. Горячая клавиша для встроенного действия отображается только в том случае, если она назначена ему напрямую или соответствующей команде Obsidian.
- **Буфер обмена:** вырезание, копирование и вставка работают только с обычным текстом; форматирование и изображения не сохраняются.
- **Большие операции:** поиск по регулярным выражениям ограничен двумя секундами и 200 000 символов исходного текста; также ограничены количество совпадений и объём захваченного текста. Общий лимит исходного текста для поиска и замены, нормализации дат и цепочек составляет 500 000 символов; такое же ограничение действует для итогового и промежуточных результатов цепочек. Для шагов с регулярными выражениями лимит ниже. При его превышении операция отменяется без внесения изменений.
- **Контекст команд:** команды других плагинов могут требовать собственного представления или определённого контекста редактора. Если команда недоступна, появляется уведомление.

## Сборка из исходников

Требуется Node.js **ветки 24.x (версии 24.15 или новее)**. В разработке и CI используется версия **24.19.0**, указанная в `.nvmrc`. Скачайте или клонируйте репозиторий и выполните в корневой папке проекта:

```sh
npm ci --ignore-scripts
npm run package
```

Скопируйте содержимое `dist/custom-ribbon-toolbar/` в папку плагина. Чтобы собрать только `main.js`, используйте `npm run build`, а команда `npm run dev` будет автоматически пересобирать его при изменениях. Для полной проверки и упаковки выполните `npm run check`. Подробности о проверках и порядке публикации описаны в [RELEASING.md](RELEASING.md).

## Лицензия

MIT. См. [LICENSE](LICENSE).

Основным ориентиром при разработке плагина служил [Awesome Format Bar](https://github.com/AwesomeDog/obsidian-awesome-format-bar) от AwesomeDog ([MIT](https://github.com/AwesomeDog/obsidian-awesome-format-bar/blob/main/LICENSE)). На визуальный дизайн также повлиял [Word Mode](https://github.com/NatLee/obsidian-word-mode) от NatLee (MIT); часть CSS адаптирована из этого проекта.

Встроенные SVG-иконки взяты из [Lucide](https://lucide.dev/) (ISC), включая иконки на основе Feather (MIT). Полные тексты лицензий для адаптированного CSS и встроенных иконок включены в файл `LICENSE` и собранный `main.js`.

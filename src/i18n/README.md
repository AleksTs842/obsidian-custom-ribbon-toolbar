# Тексты интерфейса

`en.ts` задаёт набор ключей (`I18nKey`), `ru.ts` содержит соответствующий русский перевод. При добавлении ключа обновлять оба словаря. Имена параметров в фигурных скобках должны совпадать: `{count}`, `{name}`, `{step}` и т. д.

## Термины

| Объект | RU | EN |
| --- | --- | --- |
| Основная панель с вкладками и группами | Ленточная панель | Ribbon toolbar |
| Панель над заметкой в режиме просмотра | Панель в режиме просмотра | Reading view toolbar |
| Панель рядом с выделением | Плавающая панель | Floating toolbar |
| Все панели плагина | Панели | Toolbars |
| Callout | Выноска | Callout |
| Действие, реализованное плагином | Встроенное действие | Built-in action |
| Команда из реестра Obsidian | Команда | Command |
| Markdown-файл пользователя | Заметка | Note |
| Выбранный фрагмент | Выделенный текст / выделение | Selected text / selection |
| Цветовое выделение | Выделение цветом | Highlight |
| Метаданные заметки | Свойства заметки | Note properties |
| Исходный текст метаданных | Свойства в формате YAML | Raw YAML properties |
| Всплывающая подсказка целиком | Подсказка | Tooltip |
| Пояснение под названием в подсказке | Описание | Description |
| Возврат к стандартному значению | По умолчанию | Default |
| Пользовательский тип выноски | Пользовательская выноска | Custom callout |

«Основная» поясняет роль ленточной панели, но не заменяет её название. Внутри предложения писать «ленточная панель» со строчной буквы. «Настройки плагина» относятся ко всей конфигурации, включая цепочки; не называть их настройками ленточной панели. Идентификаторы команд, CSS-классы, имена свойств и название продукта Custom Ribbon Toolbar не переводить.

## Стиль

- Описания действий: инфинитив в RU («Вставить», «Показать»), повелительная форма в EN (`Insert`, `Show`). Пояснения состояния и формата хранения могут быть повествовательными.
- Названия вкладок, групп и режимов: короткие существительные. В EN использовать sentence case, сохраняя написание имён собственных и режимов Obsidian.
- Полные предложения в описаниях, инструкциях, ошибках и уведомлениях заканчивать точкой. Подписи кнопок, полей, разделов и короткие счётчики — без точки. Вопросы подтверждения заканчивать вопросительным знаком.
- В действиях, требующих ввода или выбора перед выполнением, использовать `…`. Не добавлять многоточие к немедленному действию или простому открытию информационной панели. В поисковых полях также использовать `…`, а не три точки.
- Заголовки окон хранить отдельно от подписей вызывающих кнопок. В заголовке не должно быть многоточия. Для RU предпочтительны «Новая вкладка», «Редактирование меню»; в EN допустимы `New tab`, `Edit menu`.
- Инструкции пользователю в сообщениях об ошибке: «Выделите текст», `Select text`. Это отличается от описания действия кнопки: «Выделить текст», `Select text`.
- Использовать «ёлочки» в RU и “curly quotes” в EN. Синтаксис кода, имена параметров и примеры не менять ради типографики.
- Не применять общие правила регистра к демонстрационным подписям `ВСЕ ПРОПИСНЫЕ`, `все строчные`, `UPPERCASE`, `tOGGLE cASE`, `camelCase` и т. п.
- Не обещать сохранение кода, разметки или свойств без проверки обработчика, включая выделение внутри защищённой конструкции. Область действия и исключения должны совпадать в RU и EN.

## Откуда берутся названия и описания

| Контекст | Источник |
| --- | --- |
| Стандартные вкладки и группы | `TAB_KEYS`, `GROUP_KEYS` в `index.ts`; пользовательские `name` имеют приоритет |
| Подпись кнопки на панели | `bar/button.ts`: пользовательский `label` → `labelKey` → `BuiltinAction.buttonLabelKey ?? labelKey` либо название команды; зарегистрированные команды этого плагина используют метаданные действия без префикса Obsidian |
| Название в настройках, палитре и tooltip | `resolveActionLabel`: пользовательский `label` → `labelKey` → `BuiltinAction.labelKey` (полное название действия, даже если у кнопки короткая подпись) |
| Описание кнопки | Пользовательский `hint` → `hintKey` → `BuiltinAction.descKey` (также для зарегистрированных команд этого плагина); для остальных команд без описания используется ID |
| Скрытое описание | `hint: null` убирает описание, но название и горячая клавиша остаются в tooltip |
| Стандартные подсказки | `DEFAULT_HINT_KEYS` и явные `hintKey` в `config/defaults.ts`; при создании конфигурации копируются в кнопки |
| Выбор встроенного действия | Полное название `BuiltinAction.labelKey` и описание `descKey` из `actions/builtin.ts`; `buttonLabelKey` задаёт только короткую подпись кнопки |
| Название пункта меню | `bar/menu.ts`: пользовательский `label` → `labelKey` → название команды или встроенного действия |
| Поиск по ленточной панели | `palette/items.ts`: описания кнопок через `resolveButtonDescription`; описания встроенных пунктов меню через `descKey` |
| Палитра команд Obsidian | `commandNameKey ?? labelKey`; `main.ts` обновляет имена зарегистрированных команд через `onLanguageChange` и при обновлении панелей, сохраняя префикс Obsidian |
| Параметры преобразования | `TransformActionDefinition.titleKey`; резервный вариант — `labelKey` |
| Параметры шага цепочки | `ChainableCapability.titleKey` → `ChainTransform.titleKey`; резервный вариант — `labelKey` |

Добавляя преобразование с параметрами, задавать отдельный `titleKey`. `chainableFromAction` переносит его в цепочки; для самостоятельной реализации `ChainableCapability` указать ключ явно. Для действий без параметров отдельный заголовок не нужен.

Пользовательские названия и описания не переписывать при смене языка или редактуре словарей. Пока плагин не опубликован, неиспользуемые ключи удаляются без миграций: поддержка старых конфигураций не требуется. При проверке использования учитывать динамически формируемые ключи.

## Карта пар `hint.*` / `desc.*`

Здесь перечислены стандартные кнопки с отдельной подсказкой и связанные описания. При смысловой правке проверить обе строки, если они существуют. Для команд Obsidian без собственного обработчика используется `hint.*`; неиспользуемые дубликаты `desc.*` удалены.

| Действие | Подсказка стандартной кнопки | Связанное описание / обработчик |
| --- | --- | --- |
| Маркированный список | `hint.bulletedList` | `desc.bulletedList`; стандартная кнопка вызывает команду Obsidian, встроенное действие использует `actions/list.ts` |
| Нумерованный список | `hint.numberedList` | `desc.numberedList`; то же различие обработчиков |
| Задача | `hint.taskList` | `editor:toggle-checklist-status` |
| Уменьшить / увеличить отступ | `hint.outdent`, `hint.indent` | `editor:unindent-list`, `editor:indent-list` |
| Цитата | `hint.quote` | `editor:toggle-blockquote` |
| Размер шрифта | `hint.fontSize` | `desc.fontSize`, `actions/span.ts` |
| Шрифт | `hint.fontFamily` | `desc.fontFamily`, `actions/font-picker.ts` |
| Цвет текста | `hint.fontColor` | `desc.fontColor`, `actions/color-picker.ts`, `actions/color.ts` |
| Цвет фона | `hint.backgroundColor` | `desc.backgroundColor`, те же файлы |
| Выделение цветом | `hint.highlight` | Меню команд Obsidian; `desc.highlight` описывает отдельное встроенное действие с `==` |
| Дополнительное оформление | `hint.moreFont` | Меню; `desc.strikethrough`, `desc.superscript`, `desc.subscript` описывают пункты |
| Регистр | `hint.changeCase` | Меню; `desc.uppercase`, `lowercase`, `sentenceCase`, `capitalizeWords`, `toggleCase`, `camelCase`, `pascalCase`, `snakeCase`, `kebabCase` |
| Выравнивание | `hint.alignment` | Меню; `desc.alignLeft`, `alignCenter`, `alignRight`, `alignJustify`, `actions/alignment.ts` |
| Операции со строками | `hint.lines` | Меню; описания сортировки, объединения, разделения и перемещения из `actions/builtin.ts`, обработчики в `actions/lines.ts` |
| Таблица | `hint.table` | `desc.table`, `actions/table-grid.ts`, `actions/table.ts` |
| Ссылка | `hint.link` | `editor:insert-link` |
| Вставить ссылку (диалог) | `insertLink.description` | `BuiltinAction.descKey`, `custom-ribbon-toolbar:insert-link`; полное название — `insertLink.command`, подпись кнопки — `insertLink.button` (`buttonLabelKey`) |
| Внутренняя ссылка | `hint.internalLink` | `editor:insert-wikilink` |
| Оглавление | `hint.tableOfContents` | `desc.tableOfContents`, `actions/insert.ts` |
| Дата и время | `hint.dateTime` | `desc.dateTime`, `actions/insert.ts` |
| Выноска | `hint.callout` | `desc.callout`, `actions/insert.ts`, `pickers/callout.ts` |
| Комментарий | `hint.comment` | `editor:toggle-comments` |
| Горизонтальная линия | `hint.horizontalRule` | `editor:insert-horizontal-rule` |
| Поиск / замена Obsidian | `hint.find`, `hint.replace` | `editor:open-search`, `editor:open-search-replace` |
| Режим просмотра | `hint.readingView` | `markdown:toggle-preview` |
| Исходный код | `hint.sourceMode` | `editor:toggle-source` |
| Структура заметки | `hint.outline` | `desc.outline`, `utils/view-state.ts` |
| Читаемая длина строки | `hint.readableLineLength` | `editor:toggle-readable-line-length` |
| Свернуть / развернуть | `hint.collapse`, `hint.expand` | `editor:fold-all`, `editor:unfold-all` |
| Стиль абзаца | `hint.paragraphStyle` | Меню заголовков; `desc.paragraphStyle` описывает встроенное меню, `desc.heading` — отдельные уровни |
| Скрытие свойств | `hint.hideProperties` | `desc.hideProperties`, общая настройка `reading.hideProperties` |
| Команды строк, столбцов и выравнивания таблицы | `hint.tableNative` | `NATIVE_TABLE_COMMANDS` в `actions/table.ts`; названия `tableMenu.*` |
| Пользовательское меню | `hint.menu` | `actions/execute.ts`, отдельного `desc.*` нет |

Кнопки без отдельного `hintKey` используют `descKey` встроенного действия: формулы, режим редактирования, окно свойств, очистка форматирования, очистка текста, типографика, даты, извлечение, замена плагина, обрамление, удаление дублей, объединение через разделитель, транслитерация, преобразование ссылок, цепочки и собственные операции таблиц. Их источники — `BUILTINS`, `TEXT_TRANSFORM_BUILTINS`, `CLEANUP_ACTIONS`, `TYPOGRAPHY_ACTIONS`, `TABLE_ACTIONS`.

## Отдельные ключи заголовков

| Вызывающее действие | Заголовок окна |
| --- | --- |
| `settings.addTab` | `settings.addTabTitle` |
| `settings.addGroup` | `settings.addGroupTitle` |
| `settings.addMenu` | `settings.addMenuTitle` |
| `settings.editMenu` | `settings.editMenuTitle` |
| `settings.editHint` | `settings.editHintTitle` |
| `settings.renameTab` | `settings.tabName` |
| `settings.addBuiltin`, `settings.changeBuiltin` | `picker.builtinTitle` |
| `settings.addCommand`, `settings.changeCommand` | `picker.commandTitle` |
| `settings.addChain` | `settings.newChain` |
| `settings.editChain` | `settings.editChainTitle` |
| `settings.chainAddStep` | `picker.chainStepTitle` |
| Преобразования с параметрами | `dialog.*Title`; ключ указан в определении действия и передаётся в редактор цепочек |

Для импорта, экспорта, удаления, выбора назначения, значков, выносок и цепочек уже существуют собственные ключи заголовков. Окна параметров используют общие `param.*` для полей; `common.*` предназначены для действительно одинаковых действий.

## Проверка изменений

`node tests/i18n-source.mjs` проверяет словари и обращения к ним по AST TypeScript: дубликаты, пустые переводы, паритет ключей и параметров, прямые вызовы `t()`, ключи метаданных и неиспользуемые строки. Проверка также запускается через `npm test` и общий `npm run check`. Восемь динамических ключей извлечения сверяются с `EXTRACT_PRESETS` и `EXTRACT_OUTPUTS`.

1. Сверить ключи RU/EN, отсутствие дубликатов и наборы параметров `{…}`.
2. Проверить обращения к новым ключам, включая динамические `param.preset.${value}` и `param.output.${value}`.
3. Проверить стандартную кнопку с `hintKey`, вручную добавленное встроенное действие и пункт меню в поиске.
4. Для заголовков параметров проверить обычный запуск и редактирование шага цепочки.
5. Выполнить проверку типов и линтер; при изменениях подключения окон — существующие тесты интерфейса и преобразований.
6. Проверить RU и EN в Obsidian: длину подписей, переносы и доступные имена элементов. Статические проверки не заменяют просмотр интерфейса.

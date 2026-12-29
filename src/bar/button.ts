import type { App, EditorPosition, MarkdownView } from 'obsidian';
import type { ButtonConfig, ButtonSize, PluginHost } from '../types';
import { t } from '../i18n';
import { BUILTIN_IDS } from '../actions/builtin-ids';
import {
  getBuiltin,
  getBuiltinForCommand,
  builtinButtonLabel,
  builtinCommandFullId,
  builtinDescription,
  builtinLabel,
} from '../actions/builtin';
import {
  evaluateAvailability,
  type AvailabilityContext,
} from '../actions/availability';
import { hasTextTarget } from '../actions/format';
import { isEditorInTable, nativeTableCommand } from '../actions/table';
import { executeButton } from '../actions/execute';
import { applyIcon, applyTooltip, el } from '../utils/dom';
import { getCommand } from '../utils/commands';
import { commandHotkeyLabel } from '../utils/hotkeys';
import { editorForView, editorModeState, isSidebarViewVisible, searchPanelState } from '../utils/view-state';

export interface CreateButtonOptions {
  plugin: PluginHost;
  view: MarkdownView;
  config: ButtonConfig;
  /** Render as a small icon-only button regardless of the configured size. */
  compact?: boolean;
}

export function resolveButtonSize(config: ButtonConfig, compact = false): ButtonSize {
  return compact ? 'small' : config.size;
}

export function buttonSizeClass(size: ButtonSize): string {
  if (size === 'large') return 'crt-btn-large';
  if (size === 'largeLabel') return 'crt-btn-large-label';
  return 'crt-btn-small';
}

export function buttonShowsLabel(size: ButtonSize): boolean {
  return size === 'largeLabel';
}

function resolveButtonAction(plugin: PluginHost, config: ButtonConfig) {
  if (config.kind === 'builtin') return getBuiltin(config.builtinId);
  if (config.kind === 'command') return getBuiltinForCommand(plugin, config.commandId);
  return undefined;
}

function resolveCommandLabel(plugin: PluginHost, config: ButtonConfig): string {
  if (config.kind === 'command' && config.commandId) {
    const command = getCommand(plugin.app, config.commandId);
    if (command) return command.name;
    const native = nativeTableCommand(config.commandId);
    if (native) return t(native.labelKey);
  }
  if (config.kind === 'menu') return t('button.menu');
  return t('settings.unnamedCommand');
}

/** Short caption for a toolbar button. */
export function resolveButtonLabel(plugin: PluginHost, config: ButtonConfig): string {
  if (config.label) return config.label;
  if (config.labelKey) return t(config.labelKey);
  const action = resolveButtonAction(plugin, config);
  if (action) return builtinButtonLabel(action);
  return resolveCommandLabel(plugin, config);
}

/** Full action name for command palettes and tooltips. */
export function resolveActionLabel(plugin: PluginHost, config: ButtonConfig): string {
  if (config.label) return config.label;
  if (config.labelKey) return t(config.labelKey);
  const action = resolveButtonAction(plugin, config);
  if (action) return builtinLabel(action);
  return resolveCommandLabel(plugin, config);
}

export function resolveDefaultButtonDescription(plugin: PluginHost, config: ButtonConfig): string {
  if (config.hintKey) return t(config.hintKey);
  if (config.kind === 'builtin') {
    const action = getBuiltin(config.builtinId);
    if (action) return builtinDescription(action);
  }
  if (config.kind === 'command' && config.commandId) {
    const action = getBuiltinForCommand(plugin, config.commandId);
    if (action) return builtinDescription(action);
    const command = getCommand(plugin.app, config.commandId);
    if (command) return command.id;
    return config.commandId;
  }
  if (config.kind === 'menu') return t('hint.menu');
  return '';
}

export function resolveButtonDescription(plugin: PluginHost, config: ButtonConfig): string {
  if (config.hint !== undefined) return config.hint ?? '';
  return resolveDefaultButtonDescription(plugin, config);
}

export function resolveButtonHotkey(plugin: PluginHost, config: ButtonConfig): string {
  if (!plugin.settings.showHotkeys) return '';
  if (config.kind === 'command' && config.commandId) {
    return commandHotkeyLabel(plugin.app, config.commandId);
  }
  if (config.kind === 'builtin') {
    const action = getBuiltin(config.builtinId);
    return commandHotkeyLabel(plugin.app, builtinCommandFullId(plugin, action))
      || commandHotkeyLabel(plugin.app, action?.hotkeyCommandId);
  }
  return '';
}

export function resolveButtonTooltip(plugin: PluginHost, config: ButtonConfig): string {
  return [
    resolveActionLabel(plugin, config),
    resolveButtonDescription(plugin, config),
    resolveButtonHotkey(plugin, config),
  ].filter(Boolean).join('\n');
}

export function resolveButtonIcon(plugin: PluginHost, config: ButtonConfig): string {
  if (config.kind === 'builtin') {
    const action = getBuiltin(config.builtinId);
    if (action && (!config.icon || config.icon === 'command')) return action.icon;
  }
  if (config.kind === 'command' && (!config.icon || config.icon === 'command') && config.commandId) {
    const command = getCommand(plugin.app, config.commandId);
    if (command?.icon) return command.icon;
    const native = nativeTableCommand(config.commandId);
    if (native) return native.icon;
  }
  return config.icon || 'command';
}

/** Whether clicking the button opens an action menu. */
export function buttonOpensMenu(config: ButtonConfig): boolean {
  if (config.kind === 'menu') return true;
  return config.kind === 'builtin' && getBuiltin(config.builtinId)?.opensMenu === true;
}

function resolveButtonColor(plugin: PluginHost, config: ButtonConfig): string | null {
  if (config.kind !== 'builtin') return null;
  if (config.builtinId === BUILTIN_IDS.fontColor) return plugin.settings.colors.font;
  if (config.builtinId === BUILTIN_IDS.backgroundColor) return plugin.settings.colors.background;
  return null;
}

function hasActiveState(config: ButtonConfig): boolean {
  if (config.builtinId === 'set-edit-mode'
    || config.builtinId === 'toggle-outline'
    || config.builtinId === 'hide-reading-properties') return true;
  return config.commandId === 'editor:toggle-source'
    || config.commandId === 'markdown:toggle-preview'
    || config.commandId === 'editor:open-search'
    || config.commandId === 'editor:open-search-replace'
    || config.commandId === 'editor:toggle-readable-line-length';
}

function readableLineLengthEnabled(app: App): boolean {
  try {
    const vault = app.vault as unknown as { getConfig?: (key: string) => unknown };
    return vault.getConfig?.('readableLineLength') === true;
  } catch {
    return false;
  }
}

export function addMenuArrow(parent: HTMLElement): void {
  const arrow = el('span', 'crt-btn-menu-arrow', parent);
  arrow.setAttribute('aria-hidden', 'true');
  applyIcon(arrow, 'chevron-down');
}

export function createButton(
  parent: HTMLElement,
  options: CreateButtonOptions,
): HTMLButtonElement {
  const { plugin, view, config } = options;
  const size = resolveButtonSize(config, options.compact);
  const label = resolveButtonLabel(plugin, config);
  const icon = resolveButtonIcon(plugin, config);

  const result = el('button', `crt-btn ${buttonSizeClass(size)}`, parent);
  result.type = 'button';
  result.dataset.buttonId = config.id;
  result.dataset.kind = config.kind;
  if (buttonOpensMenu(config)) {
    result.classList.add('crt-btn-has-menu');
    addMenuArrow(result);
  }
  if (config.commandId) result.dataset.commandId = config.commandId;
  if (config.builtinId) result.dataset.builtinId = config.builtinId;
  if (config.requiresText) result.dataset.requiresText = 'true';
  const color = resolveButtonColor(plugin, config);
  if (color) {
    result.classList.add('crt-btn-has-color');
    result.style.setProperty('--crt-color', color);
  }
  if (hasActiveState(config)) {
    result.dataset.toggle = 'true';
    result.setAttribute('aria-pressed', 'false');
  }

  const iconEl = el('span', 'crt-btn-icon', result);
  applyIcon(iconEl, icon);
  if (buttonShowsLabel(size)) el('span', 'crt-btn-label', result, label);

  const refreshTooltip = (): void => {
    const reason = result.dataset.disabledReason;
    const hint = reason === 'text' ? t('hint.textRequired')
      : reason === 'selection' ? t('notice.selectionRequired')
        : reason === 'table' ? t('notice.tableRequired')
          : reason === 'editor' ? t('notice.noEditor') : '';
    const tooltip = [resolveButtonTooltip(plugin, config), hint].filter(Boolean).join('\n');
    if (result.getAttribute('aria-label') !== tooltip) applyTooltip(result, tooltip);
  };
  refreshTooltip();
  result.addEventListener('mouseenter', refreshTooltip);
  result.addEventListener('focus', refreshTooltip);

  let savedSelection: { from: EditorPosition; to: EditorPosition } | null = null;

  result.addEventListener('mousedown', event => {
    event.preventDefault();
    savedSelection = null;
    try {
      const editor = view.editor;
      if (editor?.somethingSelected()) {
        savedSelection = {
          from: editor.getCursor('from'),
          to: editor.getCursor('to'),
        };
      }
    } catch {
      // The view may have detached or changed modes; nothing to preserve.
    }
  });
  result.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    const selection = savedSelection;
    savedSelection = null;
    if (selection && event.detail > 0) {
      try {
        view.editor?.setSelection(selection.from, selection.to);
      } catch {
        // The view may have switched to reading mode.
      }
    }
    const availability = evaluateAvailability(
      config.builtinId,
      !!config.requiresText,
      availabilityContext(view),
    );
    result.classList.toggle('is-disabled', !availability.available);
    result.setAttribute('aria-disabled', String(!availability.available));
    if (availability.reason) result.dataset.disabledReason = availability.reason;
    else delete result.dataset.disabledReason;
    if (!availability.available) return;
    executeButton(plugin, view, config, result);
  });

  return result;
}

export function updateButtonActiveStates(container: HTMLElement, view: MarkdownView): void {
  const mode = editorModeState(view);
  const search = searchPanelState(view);
  let outlineVisible: boolean | null = null;
  const isOutlineVisible = (): boolean => {
    if (outlineVisible === null) outlineVisible = isSidebarViewVisible(view.app, 'outline');
    return outlineVisible;
  };

  container.querySelectorAll<HTMLElement>('.crt-btn').forEach(button => {
    const builtinId = button.dataset.builtinId;
    const commandId = button.dataset.commandId;
    let active = false;

    if (builtinId === 'set-edit-mode') active = mode.live;
    if (builtinId === 'toggle-outline') active = isOutlineVisible();
    if (builtinId === 'hide-reading-properties') {
      active = view.containerEl.ownerDocument.body.classList.contains('crt-hide-reading-properties');
    }

    if (commandId === 'editor:toggle-source') active = mode.source;
    if (commandId === 'markdown:toggle-preview') active = mode.reading;
    if (commandId === 'editor:open-search') active = search.open && !search.replace;
    if (commandId === 'editor:open-search-replace') active = search.open && search.replace;
    if (commandId === 'editor:toggle-readable-line-length') {
      active = readableLineLengthEnabled(view.app);
    }

    button.classList.toggle('is-active', active);
    if (button.dataset.toggle === 'true') button.setAttribute('aria-pressed', String(active));
  });
}

function availabilityContext(view: MarkdownView): AvailabilityContext {
  const editor = editorForView(view);
  const reading = editorModeState(view).reading;
  const hasText = !reading && hasTextTarget(editor);
  let hasSelection = false;
  if (!reading) {
    try {
      hasSelection = !!editor?.somethingSelected();
    } catch {
      hasSelection = false;
    }
  }
  return { editor, hasText, hasSelection };
}

/** Update the disabled state of toolbar buttons for the current cursor/selection. */
export function updateButtonAvailability(container: HTMLElement, view: MarkdownView): void {
  const context = availabilityContext(view);
  const entries = Array.from(container.querySelectorAll<HTMLElement>('.crt-btn')).map(button => ({
    button,
    builtinId: button.dataset.builtinId,
    requiresText: button.dataset.requiresText === 'true',
  }));

  const needsTable = entries.some(entry => (
    !!entry.builtinId && !!getBuiltin(entry.builtinId)?.requiresTable
  ));
  if (needsTable && context.editor) {
    try {
      context.inTable = isEditorInTable(context.editor);
    } catch {
      context.inTable = false;
    }
  }

  for (const entry of entries) {
    const { available, reason } = evaluateAvailability(
      entry.builtinId,
      entry.requiresText,
      context,
    );
    entry.button.classList.toggle('is-disabled', !available);
    entry.button.setAttribute('aria-disabled', String(!available));
    if (reason) entry.button.dataset.disabledReason = reason;
    else delete entry.button.dataset.disabledReason;
  }
}

/** Refresh both toggled-active and disabled button states. */
export function updateButtonStates(container: HTMLElement, view: MarkdownView): void {
  updateButtonActiveStates(container, view);
  updateButtonAvailability(container, view);
}

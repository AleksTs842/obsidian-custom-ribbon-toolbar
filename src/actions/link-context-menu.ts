import { Notice } from 'obsidian';
import type { Editor, EditorPosition, MarkdownView, Menu } from 'obsidian';
import type { BuiltinContext } from './builtin';
import type { PluginHost } from '../types';
import { captureEditorOperation } from './editor-operation';
import { openEditLink } from './insert-link';
import { findLinkAtCursor, type ParsedLink } from '../utils/link-at-cursor';
import { unlinkText } from '../utils/link-cleanup';
import { resolveIconName } from '../utils/dom';
import { t } from '../i18n';

export interface LinkReplacement {
  from: EditorPosition;
  to: EditorPosition;
  text: string;
}

export function getLinkDeletionRange(line: string, link: ParsedLink): LinkReplacement {
  const from: EditorPosition = { ...link.from };
  const to: EditorPosition = { ...link.to };
  const before = link.from.ch > 0 ? line[link.from.ch - 1] : '';
  const after = link.to.ch < line.length ? line[link.to.ch] : '';
  if (before === ' ' && after === ' ') {
    to.ch += 1;
  }
  return { from, to, text: '' };
}

export function applySingleLinkAction(
  ctx: BuiltinContext,
  link: ParsedLink,
  action: 'unlink' | 'delete',
): void {
  const editor = ctx.editor;
  if (!editor) return;
  const operation = captureEditorOperation(ctx);
  if (!operation) return;
  if (editor.getRange(link.from, link.to) !== link.raw) {
    new Notice(t('notice.editCancelled'));
    return;
  }
  const replacement: LinkReplacement = action === 'unlink'
    ? { from: { ...link.from }, to: { ...link.to }, text: unlinkText(link.raw) }
    : getLinkDeletionRange(editor.getLine(link.from.line), link);
  const original = editor.getRange(replacement.from, replacement.to);
  if (replacement.text === original) return;
  editor.replaceRange(replacement.text, replacement.from, replacement.to);
  editor.focus();
  ctx.plugin.refreshActiveStates();
}

export function addLinkContextMenuItems(
  plugin: PluginHost,
  menu: Menu,
  editor: Editor,
  view: MarkdownView,
): void {
  if (plugin.unloadSignal.aborted) return;
  if (!plugin.settings.showLinkContextMenu) return;
  if (view.editor !== editor) return;
  if (view.getMode() !== 'source') return;
  const link = findLinkAtCursor(editor);
  if (!link) return;
  const ctx: BuiltinContext = {
    app: plugin.app,
    plugin,
    view,
    editor,
    button: view.containerEl,
  };
  const operation = captureEditorOperation(ctx);
  if (!operation) return;

  const guarded = (callback: () => void): () => void => () => {
    if (plugin.unloadSignal.aborted) return;
    if (!plugin.settings.showLinkContextMenu) return;
    if (!operation.canApply()) return;
    if (editor.getRange(link.from, link.to) !== link.raw) return;
    callback();
  };

  menu.addSeparator();
  menu.addItem(item => item
    .setTitle(t('linkContext.edit'))
    .setIcon('pencil')
    .onClick(guarded(() => openEditLink(ctx, link))));
  menu.addItem(item => item
    .setTitle(t('linkContext.unlink'))
    .setIcon('unlink')
    .onClick(guarded(() => applySingleLinkAction(ctx, link, 'unlink'))));
  menu.addItem(item => item
    .setTitle(t('linkContext.delete'))
    .setIcon(resolveIconName('link-2-off'))
    .onClick(guarded(() => applySingleLinkAction(ctx, link, 'delete'))));
}

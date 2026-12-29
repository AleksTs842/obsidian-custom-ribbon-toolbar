import { Notice } from 'obsidian';
import type { BuiltinContext } from './builtin';
import { captureEditorOperation } from './editor-operation';
import { InsertLinkModal } from '../modals/insert-link';
import type { ParsedLink } from '../utils/link-at-cursor';
import { t } from '../i18n';

export function openInsertLink(ctx: BuiltinContext): void {
  openLinkDialog(ctx);
}

export function openEditLink(ctx: BuiltinContext, link: ParsedLink): void {
  openLinkDialog(ctx, link);
}

function openLinkDialog(ctx: BuiltinContext, initialLink?: ParsedLink): void {
  const operation = captureEditorOperation(ctx);
  if (!operation) return;
  const { editor, from, to } = operation;
  if (initialLink && editor.getRange(initialLink.from, initialLink.to) !== initialLink.raw) {
    new Notice(t('notice.editCancelled'));
    return;
  }
  new InsertLinkModal(ctx.app, {
    activeFile: ctx.view.file,
    text: initialLink ? initialLink.text : editor.getSelection(),
    initialLink,
    onSubmit: link => {
      if (!operation.canApply()) return;
      if (initialLink) {
        if (editor.getRange(initialLink.from, initialLink.to) !== initialLink.raw) {
          new Notice(t('notice.editCancelled'));
          return;
        }
        if (link !== initialLink.raw) {
          editor.replaceRange(link, initialLink.from, initialLink.to);
        }
        editor.focus();
        ctx.plugin.refreshActiveStates();
        return;
      }
      editor.setSelection(from, to);
      editor.replaceSelection(link);
      editor.focus();
      ctx.plugin.refreshActiveStates();
    },
  }).open();
}

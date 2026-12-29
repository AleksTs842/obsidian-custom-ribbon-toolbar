import type { BuiltinContext } from './builtin';
import { captureEditorOperation } from './editor-operation';
import { InsertLinkModal } from '../modals/insert-link';

export function openInsertLink(ctx: BuiltinContext): void {
  const operation = captureEditorOperation(ctx);
  if (!operation) return;
  const { editor, from, to } = operation;
  new InsertLinkModal(ctx.app, {
    activeFile: ctx.view.file,
    text: editor.getSelection(),
    onSubmit: link => {
      if (!operation.canApply()) return;
      editor.setSelection(from, to);
      editor.replaceSelection(link);
      editor.focus();
      ctx.plugin.refreshActiveStates();
    },
  }).open();
}

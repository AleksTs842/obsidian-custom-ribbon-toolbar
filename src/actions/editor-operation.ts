import { Notice } from 'obsidian';
import type { Editor, EditorPosition } from 'obsidian';
import type { BuiltinContext } from './builtin';
import { t } from '../i18n';

export interface EditorOperation {
  editor: Editor;
  from: EditorPosition;
  to: EditorPosition;
  signal: AbortSignal;
  canApply(): boolean;
}

/** Preserve the document and selection across a dialog or clipboard request. */
export function captureEditorOperation(ctx: BuiltinContext): EditorOperation | null {
  const { editor, view, app } = ctx;
  const signal = ctx.plugin.unloadSignal;
  if (!editor || signal.aborted) return null;

  const file = view.file;
  const path = file?.path;
  const text = editor.getValue();
  const operation: EditorOperation = {
    editor,
    from: { ...editor.getCursor('from') },
    to: { ...editor.getCursor('to') },
    signal,
    canApply(): boolean {
      if (signal.aborted) return false;
      if (
        !file
        || view.file !== file
        || file.path !== path
        || !view.containerEl.isConnected
        || view.getMode() !== 'source'
        || view.editor !== editor
        || app.vault.getFileByPath(file.path) !== file
        || editor.getValue() !== text
      ) {
        new Notice(t('notice.editCancelled'));
        return false;
      }
      return true;
    },
  };
  return operation.canApply() ? operation : null;
}

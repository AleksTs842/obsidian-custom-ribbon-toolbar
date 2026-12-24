import { Notice } from 'obsidian';
import type { BuiltinContext } from './builtin';
import { captureEditorOperation } from './editor-operation';
import { t } from '../i18n';

export async function copySelection(ctx: BuiltinContext): Promise<void> {
  const text = ctx.editor?.getSelection();
  if (!text) return;
  try {
    const win = ctx.view.containerEl.ownerDocument.defaultView ?? window;
    await win.navigator.clipboard.writeText(text);
  } catch {
    new Notice(t('notice.clipboardUnavailable'));
  }
}

export async function cutSelection(ctx: BuiltinContext): Promise<void> {
  const operation = captureEditorOperation(ctx);
  if (!operation) return;
  const { editor, from, to } = operation;
  const text = editor.getRange(from, to);
  if (!text) return;
  try {
    const win = ctx.view.containerEl.ownerDocument.defaultView ?? window;
    await win.navigator.clipboard.writeText(text);
  } catch {
    if (!operation.signal.aborted) new Notice(t('notice.clipboardUnavailable'));
    return;
  }
  if (!operation.canApply()) return;
  editor.replaceRange('', from, to);
  editor.setCursor(from);
  editor.focus();
}

export async function pastePlainText(ctx: BuiltinContext): Promise<void> {
  const operation = captureEditorOperation(ctx);
  if (!operation) return;
  const { editor, from, to } = operation;
  let text: string;
  try {
    const win = ctx.view.containerEl.ownerDocument.defaultView ?? window;
    text = await win.navigator.clipboard.readText();
  } catch {
    if (!operation.signal.aborted) new Notice(t('notice.clipboardUnavailable'));
    return;
  }
  if (!text || !operation.canApply()) return;
  const offset = editor.posToOffset(from);
  editor.replaceRange(text, from, to);
  editor.setCursor(editor.offsetToPos(offset + text.length));
  editor.focus();
}

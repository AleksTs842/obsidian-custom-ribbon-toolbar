import type { Editor } from 'obsidian';
import { deleteLinks, unlinkText } from '../utils/link-cleanup';

export function cleanEditorLinks(editor: Editor, mode: 'unlink' | 'delete'): void {
  const selected = editor.somethingSelected();
  const from = selected ? editor.getCursor('from') : { line: editor.getCursor().line, ch: 0 };
  const text = selected ? editor.getSelection() : editor.getLine(from.line);
  const transform = mode === 'unlink' ? unlinkText : deleteLinks;
  const result = transform(text, { fullText: editor.getValue(), from: editor.posToOffset(from) });
  if (result === text) return;
  if (selected) editor.replaceSelection(result);
  else editor.replaceRange(result, from, { line: from.line, ch: text.length });
}

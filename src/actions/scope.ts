import type { Editor } from 'obsidian';
import type { ScopePolicy, TransformScope } from './transform';
import { codeLineFlags } from '../utils/markdown';

function lineStartOffset(lines: readonly string[], line: number): number {
  let offset = 0;
  for (let index = 0; index < line; index += 1) offset += lines[index].length + 1;
  return offset;
}

function selectionScope(editor: Editor): TransformScope | null {
  if (!editor.somethingSelected()) return null;
  const fullText = editor.getValue();
  const fromOffset = editor.posToOffset(editor.getCursor('from'));
  const toOffset = editor.posToOffset(editor.getCursor('to'));
  const from = Math.min(fromOffset, toOffset);
  const to = Math.max(fromOffset, toOffset);
  return {
    kind: 'selection',
    fullText,
    from,
    to,
    text: fullText.slice(from, to),
  };
}

function documentScope(editor: Editor): TransformScope {
  const fullText = editor.getValue();
  return {
    kind: 'document-body',
    fullText,
    from: 0,
    to: fullText.length,
    text: fullText,
  };
}

function blockScope(editor: Editor): TransformScope | null {
  const fullText = editor.getValue();
  const lines = fullText.split('\n');
  const cursorLine = editor.getCursor('from').line;
  if (cursorLine < 0 || cursorLine >= lines.length) return null;

  const inCode = codeLineFlags(lines);
  if (inCode[cursorLine] || lines[cursorLine].trim() === '') return null;

  let start = cursorLine;
  while (start > 0 && !inCode[start - 1] && lines[start - 1].trim() !== '') {
    start -= 1;
  }

  let end = cursorLine;
  while (end + 1 < lines.length && !inCode[end + 1] && lines[end + 1].trim() !== '') {
    end += 1;
  }

  const from = lineStartOffset(lines, start);
  const to = lineStartOffset(lines, end) + lines[end].length;
  return {
    kind: 'block',
    fullText,
    from,
    to,
    text: fullText.slice(from, to),
  };
}

export function resolveScope(
  editor: Editor,
  policy: ScopePolicy,
): TransformScope | null {
  if (policy === 'selection') return selectionScope(editor);
  if (policy === 'selection-or-block') {
    return selectionScope(editor) ?? blockScope(editor);
  }
  return selectionScope(editor) ?? documentScope(editor);
}

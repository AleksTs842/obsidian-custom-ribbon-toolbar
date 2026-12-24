import type { Editor } from 'obsidian';
import {
  blocksInRange,
  findFencedCodeBlocks,
  unformatCodeBlocks,
} from '../utils/code-blocks';

/** Remove fence lines of code blocks at the cursor or intersecting the selection. */
export function removeCodeBlockFormatting(editor: Editor): boolean {
  const lines = editor.getValue().split('\n');
  const from = editor.getCursor('from');
  const to = editor.getCursor('to');
  const hadSelection = editor.somethingSelected();

  // A selection ending at column 0 of the next line does not include that line.
  let toLine = to.line;
  if (hadSelection && to.ch === 0 && to.line > from.line) toLine -= 1;

  const firstLine = Math.min(from.line, toLine);
  const lastLine = Math.max(from.line, toLine);

  const blocks = findFencedCodeBlocks(lines);
  const targets = blocksInRange(blocks, firstLine, lastLine);
  if (targets.length === 0) return false;

  const result = unformatCodeBlocks(lines, targets);
  let replaceFrom = { line: result.startLine, ch: 0 };
  let replaceTo = { line: result.endLine, ch: lines[result.endLine].length };
  if (result.text === '') {
    // When all selected lines disappear, remove one adjacent newline too so no
    // empty line is left behind.
    if (result.endLine + 1 < lines.length) {
      replaceTo = { line: result.endLine + 1, ch: 0 };
    } else if (result.startLine > 0) {
      replaceFrom = { line: result.startLine - 1, ch: lines[result.startLine - 1].length };
    }
  }
  editor.replaceRange(result.text, replaceFrom, replaceTo);

  const mappedFrom = result.mapPosition(from.line, from.ch);
  const mappedTo = result.mapPosition(to.line, to.ch);
  if (hadSelection) {
    editor.setSelection(mappedFrom, mappedTo);
  } else {
    editor.setCursor(mappedFrom);
  }
  editor.focus();
  return true;
}

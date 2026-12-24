import {
  noChange,
  ok,
  type TransformResult,
  type TransformScope,
} from './transform';
import { collectProtectedRanges, protectedLineFlags } from '../utils/markdown-ranges';
import { joinScopeLines, splitEditableRuns, splitScopeLines } from './lines';

/**
 * Apply a line-list transform to each editable block of the scope.
 * Blank lines and protected Markdown blocks separate the blocks.
 */
export function transformLineRuns(
  scope: TransformScope,
  transform: (lines: string[]) => string[],
): TransformResult {
  const { lines, trailingNewline } = splitScopeLines(scope.text);
  const ranges = collectProtectedRanges(scope, {
    frontmatter: true,
    fencedCode: true,
    tableRows: true,
    inlineCode: false,
    math: false,
    comments: false,
    links: false,
  });
  const flags = protectedLineFlags(scope.text, ranges);
  const runs = splitEditableRuns(lines, flags);

  if (runs.length === 0) return noChange(scope.text, { count: 0 });

  const output: string[] = [];
  let cursor = 0;

  for (const run of runs) {
    while (cursor < run.startLine) {
      output.push(lines[cursor]);
      cursor += 1;
    }
    output.push(...transform(run.lines));
    cursor = run.endLine + 1;
  }

  while (cursor < lines.length) {
    output.push(lines[cursor]);
    cursor += 1;
  }

  const count = output.reduce(
    (total, line, index) => total + (line !== lines[index] ? 1 : 0),
    0,
  );
  if (count === 0) return noChange(scope.text, { count: 0 });

  return ok(scope.text, joinScopeLines(output, trailingNewline), { count });
}

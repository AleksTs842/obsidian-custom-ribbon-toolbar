import { BUILTIN_IDS } from './builtin-ids';
import {
  noChange,
  ok,
  type ParamValues,
  type TransformResult,
  type TransformScope,
} from './transform';
import type { TransformActionDefinition } from './run-transform';
import { collectProtectedRanges, protectedLineFlags } from '../utils/markdown-ranges';
import {
  joinScopeLines,
  listUnits,
  splitEditableRuns,
  splitScopeLines,
  parseListItem,
} from './lines';

export interface DedupeLinesParams {
  ignoreCase: boolean;
}

function getBoolean(params: ParamValues, name: string, fallback: boolean): boolean {
  const value = params[name];
  return typeof value === 'boolean' ? value : fallback;
}

function dedupeRun(lines: string[], ignoreCase: boolean): string[] {
  const units = listUnits(lines);
  const seen = new Set<string>();
  const result: string[] = [];

  if (units && units.length > 0) {
    for (const unit of units) {
      // Ignore list numbering, but include children, continuations and nesting.
      const key = JSON.stringify(unit.map(line => {
        const item = parseListItem(line);
        return item ? [item.indent, item.ordered, item.text] : [line];
      }));
      const normalized = ignoreCase ? key.toLocaleLowerCase() : key;
      if (seen.has(normalized)) continue;
      seen.add(normalized);
      result.push(...unit);
    }
    return result;
  }

  for (const line of lines) {
    const normalized = ignoreCase ? line.toLocaleLowerCase() : line;
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(line);
  }
  return result;
}

export function dedupeLinesText(
  scope: TransformScope,
  params: ParamValues = {},
): TransformResult {
  const ignoreCase = getBoolean(params, 'ignoreCase', false);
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

  if (runs.length === 0) return noChange(scope.text, { count: 0, removedLines: 0 });

  const output: string[] = [];
  let cursor = 0;
  let removed = 0;

  for (const run of runs) {
    while (cursor < run.startLine) {
      output.push(lines[cursor]);
      cursor += 1;
    }

    const before = run.lines.length;
    const deduped = dedupeRun(run.lines, ignoreCase);
    output.push(...deduped);
    removed += before - deduped.length;
    cursor = run.endLine + 1;
  }

  while (cursor < lines.length) {
    output.push(lines[cursor]);
    cursor += 1;
  }

  if (removed === 0) return noChange(scope.text, { count: 0, removedLines: 0 });
  return ok(scope.text, joinScopeLines(output, trailingNewline), {
    count: removed,
    removedLines: removed,
  });
}

export const dedupeLinesAction: TransformActionDefinition = {
  builtinId: BUILTIN_IDS.dedupeLines,
  labelKey: 'button.dedupeLines',
  titleKey: 'dialog.dedupeLinesTitle',
  descriptionKey: 'desc.dedupeLines',
  icon: 'copy-x',
  commandId: 'dedupe-lines',
  params: [
    {
      name: 'ignoreCase',
      type: 'boolean',
      labelKey: 'param.ignoreCase',
      defaultValue: false,
    },
  ],
  defaults: { ignoreCase: false },
  scope: 'selection-or-block',
  protection: {
    frontmatter: true,
    fencedCode: true,
    tableRows: true,
    inlineCode: false,
    math: false,
    comments: false,
    links: false,
  },
  transform: dedupeLinesText,
  successNoticeKey: 'notice.dedupeLinesDone',
  emptyScopeNoticeKey: 'notice.blockRequired',
};

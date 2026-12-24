export type FenceChar = '`' | '~';

export interface FencedCodeBlock {
  /** 0-based line index of the opening fence. */
  openLine: number;
  /** Line index of the closing fence, or null for an unclosed block. */
  closeLine: number | null;
  /** Last line that belongs to the block (closing fence or end of unclosed content). */
  lastLine: number;
  /** Number of blockquote levels around the block. */
  quoteDepth: number;
  /** Leading indentation of the opening fence inside its blockquote container. */
  indent: number;
  fenceChar: FenceChar;
  fenceLength: number;
  info: string;
}

export interface PositionLike {
  line: number;
  ch: number;
}

export interface UnformatCodeBlocksResult {
  /** Replacement text for lines `startLine`..`endLine` (inclusive). */
  text: string;
  startLine: number;
  endLine: number;
  /** Map a position in the old document to the transformed document. */
  mapPosition(line: number, ch: number): PositionLike;
}

const FENCE_OPEN = /^([ \t]{0,3})(`{3,}|~{3,})(.*)$/;
const FENCE_CLOSE = /^([ \t]{0,3})(`{3,}|~{3,})[ \t]*$/;

interface QuoteSplit {
  prefix: string;
  content: string;
}

interface QuoteLevels extends QuoteSplit {
  depth: number;
}

/**
 * Split all leading blockquote levels from a line.
 * Only one optional space/tab after each `>` belongs to the marker, so extra
 * indentation stays in the content for fence indentation handling.
 */
function splitQuoteLevels(line: string): QuoteLevels {
  let index = 0;
  while (index < line.length && (line[index] === ' ' || line[index] === '\t')) index += 1;
  if (line[index] !== '>') return { depth: 0, prefix: '', content: line };

  let depth = 0;
  while (line[index] === '>') {
    depth += 1;
    index += 1;
    if (line[index] === ' ' || line[index] === '\t') index += 1;
  }
  return { depth, prefix: line.slice(0, index), content: line.slice(index) };
}

/**
 * Split exactly `depth` blockquote levels from a line.
 * Returns null when the line does not belong to a container of that depth.
 */
function takeQuoteLevels(line: string, depth: number): QuoteSplit | null {
  if (depth === 0) return { prefix: '', content: line };

  let index = 0;
  while (index < line.length && (line[index] === ' ' || line[index] === '\t')) index += 1;
  for (let level = 0; level < depth; level += 1) {
    if (line[index] !== '>') return null;
    index += 1;
    if (line[index] === ' ' || line[index] === '\t') index += 1;
  }
  return { prefix: line.slice(0, index), content: line.slice(index) };
}

interface OpeningFence {
  fenceChar: FenceChar;
  fenceLength: number;
  indent: number;
  info: string;
}

function parseOpeningFence(content: string): OpeningFence | null {
  const match = FENCE_OPEN.exec(content);
  if (!match) return null;
  const marker = match[2];
  const fenceChar = marker[0] as FenceChar;
  const info = match[3];
  // CommonMark: a backtick fence info string cannot contain backticks.
  if (fenceChar === '`' && info.includes('`')) return null;
  return {
    fenceChar,
    fenceLength: marker.length,
    indent: match[1].length,
    info: info.trim(),
  };
}

function isClosingFence(content: string, char: FenceChar, length: number): boolean {
  const match = FENCE_CLOSE.exec(content);
  if (!match) return false;
  return match[2][0] === char && match[2].length >= length;
}

/** Find every fenced code block, including blocks inside blockquotes and callouts. */
export function findFencedCodeBlocks(lines: readonly string[]): FencedCodeBlock[] {
  const blocks: FencedCodeBlock[] = [];
  let index = 0;

  while (index < lines.length) {
    const split = splitQuoteLevels(lines[index]);
    const quoteDepth = split.depth;
    const open = parseOpeningFence(split.content);
    if (!open) {
      index += 1;
      continue;
    }

    let closeLine: number | null = null;
    let lastLine = index;
    for (let scan = index + 1; scan < lines.length; scan += 1) {
      const container = takeQuoteLevels(lines[scan], quoteDepth);
      if (!container) break;
      if (isClosingFence(container.content, open.fenceChar, open.fenceLength)) {
        closeLine = scan;
        lastLine = scan;
        break;
      }
      lastLine = scan;
    }

    blocks.push({
      openLine: index,
      closeLine,
      lastLine,
      quoteDepth,
      indent: open.indent,
      fenceChar: open.fenceChar,
      fenceLength: open.fenceLength,
      info: open.info,
    });
    index = lastLine + 1;
  }

  return blocks;
}

/** Blocks intersecting the inclusive line range. */
export function blocksInRange(
  blocks: readonly FencedCodeBlock[],
  fromLine: number,
  toLine: number,
): FencedCodeBlock[] {
  const first = Math.min(fromLine, toLine);
  const last = Math.max(fromLine, toLine);
  return blocks.filter(block => block.openLine <= last && block.lastLine >= first);
}

function stripIndent(content: string, indent: number): string {
  if (indent <= 0) return content;
  let index = 0;
  while (
    index < indent
    && index < content.length
    && (content[index] === ' ' || content[index] === '\t')
  ) {
    index += 1;
  }
  return content.slice(index);
}

function contentEndLine(block: FencedCodeBlock): number {
  return block.closeLine === null ? block.lastLine : block.closeLine - 1;
}

interface KeptLineMapping {
  kind: 'kept';
  outputIndex: number;
  columnMode: 'identity' | 'trimmed';
  prefixLength: number;
  removedLength: number;
}

interface OmittedLineMapping {
  kind: 'omitted';
  block: FencedCodeBlock;
  role: 'open' | 'close';
  fallback: PositionLike | null;
}

type LineMapping = KeptLineMapping | OmittedLineMapping;

/**
 * Remove fence lines and fence indentation for the selected blocks.
 * Returns replacement text for the range from the first opening fence to the
 * last block's final line, plus a position mapping for cursor preservation.
 */
export function unformatCodeBlocks(
  lines: readonly string[],
  blocks: readonly FencedCodeBlock[],
): UnformatCodeBlocksResult {
  if (blocks.length === 0) {
    throw new Error('unformatCodeBlocks requires at least one block');
  }

  const selected = blocks.slice().sort((left, right) => left.openLine - right.openLine);
  const startLine = selected[0].openLine;
  const endLine = selected[selected.length - 1].lastLine;

  const openBlocks = new Map<number, FencedCodeBlock>();
  const closeBlocks = new Map<number, FencedCodeBlock>();
  const contentByLine = new Map<number, FencedCodeBlock>();

  for (const block of selected) {
    openBlocks.set(block.openLine, block);
    if (block.closeLine !== null) closeBlocks.set(block.closeLine, block);
    const lastContent = contentEndLine(block);
    for (let line = block.openLine + 1; line <= lastContent; line += 1) {
      contentByLine.set(line, block);
    }
  }

  const outputLines: string[] = [];
  const mappings: LineMapping[] = [];

  for (let oldLine = startLine; oldLine <= endLine; oldLine += 1) {
    const raw = lines[oldLine] ?? '';

    const openBlock = openBlocks.get(oldLine);
    if (openBlock) {
      mappings.push({ kind: 'omitted', block: openBlock, role: 'open', fallback: null });
      continue;
    }

    const closeBlock = closeBlocks.get(oldLine);
    if (closeBlock) {
      mappings.push({ kind: 'omitted', block: closeBlock, role: 'close', fallback: null });
      continue;
    }

    const block = contentByLine.get(oldLine);
    if (block) {
      const split = takeQuoteLevels(raw, block.quoteDepth) ?? { prefix: '', content: raw };
      const stripped = stripIndent(split.content, block.indent);
      const removedLength = split.content.length - stripped.length;
      const outputIndex = outputLines.length;
      outputLines.push(split.prefix + stripped);
      mappings.push({
        kind: 'kept',
        outputIndex,
        columnMode: 'trimmed',
        prefixLength: split.prefix.length,
        removedLength,
      });
      continue;
    }

    const outputIndex = outputLines.length;
    outputLines.push(raw);
    mappings.push({
      kind: 'kept',
      outputIndex,
      columnMode: 'identity',
      prefixLength: 0,
      removedLength: 0,
    });
  }

  const removedLines = (endLine - startLine + 1) - outputLines.length;

  const positionAfterBlock = (block: FencedCodeBlock): PositionLike => {
    for (let oldLine = block.lastLine + 1; oldLine <= endLine; oldLine += 1) {
      const mapping = mappings[oldLine - startLine];
      if (mapping?.kind === 'kept') {
        return { line: startLine + mapping.outputIndex, ch: 0 };
      }
    }
    if (endLine + 1 < lines.length) {
      return { line: startLine + outputLines.length, ch: 0 };
    }
    if (outputLines.length > 0) {
      const lastIndex = outputLines.length - 1;
      return {
        line: startLine + lastIndex,
        ch: outputLines[lastIndex].length,
      };
    }
    if (startLine > 0) {
      return { line: startLine - 1, ch: lines[startLine - 1]?.length ?? 0 };
    }
    return { line: 0, ch: 0 };
  };

  for (const mapping of mappings) {
    if (mapping.kind !== 'omitted') continue;
    const { block, role } = mapping;
    const firstContent = block.openLine + 1;
    const lastContent = contentEndLine(block);
    if (firstContent > lastContent) {
      mapping.fallback = positionAfterBlock(block);
      continue;
    }

    if (role === 'open') {
      const firstMapping = mappings[firstContent - startLine];
      if (firstMapping?.kind === 'kept') {
        mapping.fallback = {
          line: startLine + firstMapping.outputIndex,
          ch: firstMapping.columnMode === 'trimmed' ? firstMapping.prefixLength : 0,
        };
      } else {
        mapping.fallback = positionAfterBlock(block);
      }
      continue;
    }

    const lastMapping = mappings[lastContent - startLine];
    if (lastMapping?.kind === 'kept') {
      mapping.fallback = {
        line: startLine + lastMapping.outputIndex,
        ch: outputLines[lastMapping.outputIndex].length,
      };
    } else {
      mapping.fallback = positionAfterBlock(block);
    }
  }

  return {
    text: outputLines.join('\n'),
    startLine,
    endLine,
    mapPosition(line: number, ch: number): PositionLike {
      const safeCh = Math.max(0, ch);
      if (line < startLine) return { line, ch: safeCh };
      if (line > endLine) return { line: line - removedLines, ch: safeCh };

      const mapping = mappings[line - startLine];
      if (!mapping) return { line, ch: safeCh };
      if (mapping.kind === 'omitted') return mapping.fallback ?? { line: startLine, ch: 0 };

      const newLine = startLine + mapping.outputIndex;
      const newLength = outputLines[mapping.outputIndex].length;
      let newCh = safeCh;
      if (mapping.columnMode === 'trimmed') {
        newCh = safeCh <= mapping.prefixLength
          ? safeCh
          : Math.max(mapping.prefixLength, safeCh - mapping.removedLength);
      }
      return { line: newLine, ch: Math.max(0, Math.min(newLength, newCh)) };
    },
  };
}

import type { Editor, EditorPosition } from 'obsidian';

interface SelectionRange {
  from: EditorPosition;
  to: EditorPosition;
}

export class MockEditor {
  text = '';
  cursor: EditorPosition = { line: 0, ch: 0 };
  selection: SelectionRange | null = null;
  replaceCalls = 0;
  focusCount = 0;

  constructor(text: string) {
    this.text = text;
  }

  get focuses(): number {
    return this.focusCount;
  }

  focus(): void {
    this.focusCount += 1;
  }

  getValue(): string {
    return this.text;
  }

  somethingSelected(): boolean {
    return !!this.selection && this.getSelection().length > 0;
  }

  getSelection(): string {
    if (!this.selection) return '';
    return this.text.slice(
      this.posToOffset(this.selection.from),
      this.posToOffset(this.selection.to),
    );
  }

  getCursor(which?: 'from' | 'to' | 'head' | 'anchor'): EditorPosition {
    if (which === 'from' || which === 'anchor') return this.selection?.from ?? this.cursor;
    if (which === 'to' || which === 'head') return this.selection?.to ?? this.cursor;
    return this.cursor;
  }

  getRange(from: EditorPosition, to: EditorPosition): string {
    return this.text.slice(this.posToOffset(from), this.posToOffset(to));
  }

  posToOffset(pos: EditorPosition): number {
    const lines = this.text.split('\n');
    let offset = 0;
    for (let index = 0; index < pos.line && index < lines.length; index += 1) {
      offset += lines[index].length + 1;
    }
    return offset + pos.ch;
  }

  offsetToPos(offset: number): EditorPosition {
    const clamped = Math.max(0, Math.min(offset, this.text.length));
    const before = this.text.slice(0, clamped);
    return {
      line: before.split('\n').length - 1,
      ch: clamped - before.lastIndexOf('\n') - 1,
    };
  }

  replaceRange(text: string, from: EditorPosition, to: EditorPosition): void {
    this.replaceCalls += 1;
    const start = this.posToOffset(from);
    const end = this.posToOffset(to);
    this.text = this.text.slice(0, start) + text + this.text.slice(end);
  }

  replaceSelection(text: string): void {
    this.replaceCalls += 1;
    if (this.selection) {
      const start = this.posToOffset(this.selection.from);
      const end = this.posToOffset(this.selection.to);
      this.text = this.text.slice(0, start) + text + this.text.slice(end);
      this.cursor = this.offsetToPos(start + text.length);
      this.selection = null;
      return;
    }
    const offset = this.posToOffset(this.cursor);
    this.text = this.text.slice(0, offset) + text + this.text.slice(offset);
    this.cursor = this.offsetToPos(offset + text.length);
  }

  setSelection(from: EditorPosition, to: EditorPosition): void {
    this.selection = { from, to };
    this.cursor = to;
  }

  setCursor(pos: EditorPosition): void {
    this.selection = null;
    this.cursor = pos;
  }

  select(fromOffset: number, toOffset: number): void {
    this.setSelection(this.offsetToPos(fromOffset), this.offsetToPos(toOffset));
  }

  getLine(line: number): string {
    return this.text.split('\n')[line] ?? '';
  }

  setLine(line: number, text: string): void {
    this.replaceRange(text, { line, ch: 0 }, { line, ch: this.getLine(line).length });
  }

  lastLine(): number {
    return Math.max(0, this.text.split('\n').length - 1);
  }

  scrollIntoView(): void {}
}

export function asEditor(mock: MockEditor): Editor {
  return mock as unknown as Editor;
}

export function select(mock: MockEditor, from: number, to: number): void {
  mock.setSelection(mock.offsetToPos(from), mock.offsetToPos(to));
}

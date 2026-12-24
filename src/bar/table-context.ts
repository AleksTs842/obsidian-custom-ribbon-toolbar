import type { Editor, MarkdownView } from 'obsidian';
import { isEditorInTable, isTableLine } from '../actions/table';

/** Tracks whether this view's cursor is inside a Markdown table. */
export class TableContextTracker {
  private readonly view: MarkdownView;
  private readonly win: Window;
  private readonly onChange: (inTable: boolean) => void;
  private frame: number | null = null;
  private inTable = false;
  private destroyed = false;

  constructor(
    view: MarkdownView,
    onChange: (inTable: boolean) => void,
  ) {
    this.view = view;
    this.win = view.containerEl.ownerDocument.defaultView ?? window;
    this.onChange = onChange;

    this.schedule();
  }

  editorUpdated(_docChanged: boolean): void {
    this.schedule();
  }

  schedule(): void {
    if (this.destroyed || this.frame !== null) return;
    this.frame = this.win.requestAnimationFrame(() => {
      this.frame = null;
      if (!this.destroyed) this.update();
    });
  }

  /** Synchronously recompute the context, bypassing a queued frame. */
  refreshNow(): void {
    if (this.destroyed) return;
    if (this.frame !== null) {
      this.win.cancelAnimationFrame(this.frame);
      this.frame = null;
    }
    this.update();
  }

  private update(): void {
    const next = this.detect();
    if (next === this.inTable) return;
    this.inTable = next;
    this.onChange(next);
  }

  private detect(): boolean {
    let mode: string;
    let editor: Editor;
    try {
      mode = this.view.getMode();
      editor = this.view.editor;
    } catch {
      return false;
    }
    if (mode !== 'source' || !editor) return false;

    const cursor = editor.getCursor();
    if (!isTableLine(editor.getLine(cursor.line))) return false;
    return isEditorInTable(editor);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.frame !== null) {
      this.win.cancelAnimationFrame(this.frame);
      this.frame = null;
    }
  }
}

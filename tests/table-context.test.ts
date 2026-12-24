import assert from 'node:assert/strict';
import { TableContextTracker } from '../src/bar/table-context';
import { MockEditor } from './editor-stub';

const frames = new Map<number, ReturnType<typeof setTimeout>>();
let nextFrame = 1;
(globalThis as unknown as {
  window: {
    requestAnimationFrame(callback: () => void): number;
    cancelAnimationFrame(id: number): void;
  };
}).window = {
  requestAnimationFrame(callback: () => void): number {
    const id = nextFrame++;
    frames.set(id, setTimeout(() => {
      frames.delete(id);
      callback();
    }, 0));
    return id;
  },
  cancelAnimationFrame(id: number): void {
    const timer = frames.get(id);
    if (timer) clearTimeout(timer);
    frames.delete(id);
  },
};

async function main(): Promise<void> {
  const editor = new MockEditor('plain\n| A | B |\n| --- | --- |\n| 1 | 2 |');
  const view = {
    containerEl: { ownerDocument: { defaultView: window } },
    file: { path: 'first.md' },
    getMode: () => 'source',
    editor,
  };
  const states: boolean[] = [];
  const tracker = new TableContextTracker(view as never, inTable => {
    states.push(inTable);
  });

  const flush = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 5));

  await flush();
  assert.deepEqual(states, []);

  editor.cursor = { line: 3, ch: 2 };
  tracker.editorUpdated(false);
  await flush();
  assert.deepEqual(states, [true]);

  editor.cursor = { line: 0, ch: 0 };
  tracker.editorUpdated(false);
  await flush();
  assert.deepEqual(states, [true, false]);

  editor.cursor = { line: 2, ch: 2 };
  tracker.editorUpdated(false);
  await flush();
  assert.deepEqual(states, [true, false, true]);

  editor.text = 'plain text';
  editor.cursor = { line: 0, ch: 0 };
  tracker.editorUpdated(true);
  await flush();
  assert.deepEqual(states, [true, false, true, false]);

  editor.text = '```\n| A |\n| --- |\n```';
  editor.cursor = { line: 1, ch: 2 };
  tracker.editorUpdated(true);
  await flush();
  assert.deepEqual(states, [true, false, true, false]);

  editor.text = '| X |\n| --- |';
  editor.cursor = { line: 1, ch: 1 };
  view.file = { path: 'second.md' };
  tracker.schedule();
  await flush();
  assert.deepEqual(states, [true, false, true, false, true]);

  tracker.editorUpdated(true);
  tracker.destroy();
  assert.equal(frames.size, 0);
  tracker.editorUpdated(true);
  assert.equal(frames.size, 0);

  // refreshNow bypasses the queued frame, cancels it, and recomputes immediately.
  {
    const immediateEditor = new MockEditor('plain\n| A | B |\n| --- | --- |\n| 1 | 2 |');
    immediateEditor.cursor = { line: 3, ch: 2 };
    const immediateView = {
      containerEl: { ownerDocument: { defaultView: window } },
      file: { path: 'immediate.md' },
      getMode: () => 'source',
      editor: immediateEditor,
    };
    const immediateStates: boolean[] = [];
    const tracker = new TableContextTracker(immediateView as never, inTable => {
      immediateStates.push(inTable);
    });
    assert.equal(frames.size, 1, 'constructor queues a frame');

    tracker.refreshNow();
    assert.deepEqual(immediateStates, [true], 'refreshNow updates synchronously');
    assert.equal(frames.size, 0, 'refreshNow cancels the queued frame');

    immediateEditor.cursor = { line: 0, ch: 0 };
    tracker.editorUpdated(false);
    assert.equal(frames.size, 1);
    immediateEditor.cursor = { line: 3, ch: 2 };
    tracker.editorUpdated(false);
    tracker.refreshNow();
    assert.equal(frames.size, 0, 'refreshNow cancels an already scheduled update');
    assert.deepEqual(immediateStates, [true], 'unchanged context does not notify twice');

    immediateEditor.text = '```\n| A |\n| --- |\n```';
    immediateEditor.cursor = { line: 1, ch: 2 };
    tracker.refreshNow();
    assert.deepEqual(immediateStates, [true, false], 'refreshNow ignores stale cached tables');

    immediateEditor.text = '| X |\n| --- |';
    immediateEditor.cursor = { line: 1, ch: 1 };
    tracker.refreshNow();
    assert.deepEqual(immediateStates, [true, false, true]);

    tracker.destroy();
    immediateEditor.cursor = { line: 0, ch: 0 };
    tracker.refreshNow();
    assert.deepEqual(immediateStates, [true, false, true], 'destroyed tracker ignores refreshNow');
    await flush();
    assert.deepEqual(immediateStates, [true, false, true]);
  }

  // Cached tables are rebuilt when text changes after cursor-only updates.
  {
    const cachedEditor = new MockEditor('| A |\n| --- |\n| 1 |\nplain');
    cachedEditor.cursor = { line: 0, ch: 2 };
    const cachedView = {
      containerEl: { ownerDocument: { defaultView: window } },
      file: { path: 'cached.md' },
      getMode: () => 'source',
      editor: cachedEditor,
    };
    const cachedStates: boolean[] = [];
    const tracker = new TableContextTracker(cachedView as never, inTable => {
      cachedStates.push(inTable);
    });
    await flush();
    assert.deepEqual(cachedStates, [true]);
    cachedEditor.cursor = { line: 1, ch: 2 };
    tracker.editorUpdated(false);
    await flush();
    assert.deepEqual(cachedStates, [true], 'cursor-only updates keep the table context');
    cachedEditor.cursor = { line: 3, ch: 0 };
    tracker.editorUpdated(false);
    await flush();
    assert.deepEqual(cachedStates, [true, false]);
    cachedEditor.text = 'plain\n| A |\n| --- |\n| 1 |';
    cachedEditor.cursor = { line: 3, ch: 2 };
    tracker.editorUpdated(false);
    await flush();
    assert.deepEqual(cachedStates, [true, false, true], 'changed text rebuilds table boundaries');
    tracker.destroy();
  }

  console.log('ALL TABLE CONTEXT TESTS PASS');
}

void main().catch(error => {
  console.error(error);
  process.exit(1);
});

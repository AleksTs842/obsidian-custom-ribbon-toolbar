import { Worker as NodeWorker } from 'node:worker_threads';
import type { RegexResponse } from '../src/regex/protocol';

/** Exercise the bundled browser worker in a real, terminable Node worker thread. */
export class RegexWorkerHost {
  static active = new Set<RegexWorkerHost>();
  static created = 0;
  onmessage: ((event: { data: RegexResponse }) => void) | null = null;
  onerror: ((event: { preventDefault(): void }) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  private worker: NodeWorker | null = null;
  private stopped = false;
  private queue: unknown[] = [];

  constructor(url: string) {
    RegexWorkerHost.created += 1;
    RegexWorkerHost.active.add(this);
    void fetch(url).then(response => response.text()).then(source => {
      if (this.stopped) return;
      const bridge = `
        import { parentPort } from 'node:worker_threads';
        globalThis.self = globalThis;
        globalThis.postMessage = data => parentPort.postMessage(data);
        ${source}
        parentPort.on('message', data => self.onmessage({ data }));
      `;
      this.worker = new NodeWorker(new URL(`data:text/javascript,${encodeURIComponent(bridge)}`));
      this.worker.on('message', data => this.onmessage?.({ data }));
      this.worker.on('error', () => this.onerror?.({ preventDefault() {} }));
      this.worker.on('messageerror', () => this.onmessageerror?.());
      for (const data of this.queue) this.worker.postMessage(data);
      this.queue = [];
    }).catch(() => this.onerror?.({ preventDefault() {} }));
  }

  postMessage(data: unknown): void {
    if (this.worker) this.worker.postMessage(data);
    else this.queue.push(data);
  }

  terminate(): void {
    this.stopped = true;
    this.queue = [];
    void this.worker?.terminate();
    RegexWorkerHost.active.delete(this);
  }
}

export function installRegexWorkerHost(): void {
  if (typeof window === 'undefined') {
    Object.assign(globalThis, { window: { setTimeout, clearTimeout } });
  }
  Object.assign(globalThis, { Worker: RegexWorkerHost });
}

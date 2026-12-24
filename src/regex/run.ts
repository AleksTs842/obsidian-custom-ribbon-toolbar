import source from './worker.ts?worker';
import { MAX_REGEX_INPUT_LENGTH } from '../actions/transform';
import {
  MAX_REGEX_PATTERN_LENGTH,
  REGEX_TIMEOUT_MS,
  type RegexRequest,
  type RegexResponse,
} from './protocol';

export function scanRegex(request: RegexRequest, signal?: AbortSignal): Promise<RegexResponse> {
  if (signal?.aborted) return Promise.resolve({ ok: false, error: 'cancelled' });
  if (
    request.pattern.length > MAX_REGEX_PATTERN_LENGTH
    || request.texts.reduce((sum, text) => sum + text.length, 0) > MAX_REGEX_INPUT_LENGTH
  ) return Promise.resolve({ ok: false, error: 'input-too-large' });

  return new Promise(resolve => {
    let worker: Worker | null = null;
    let url: string | null = null;
    let timer: number | null = null;
    let settled = false;
    const finish = (result: RegexResponse): void => {
      if (settled) return;
      settled = true;
      if (timer !== null) window.clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      if (worker) {
        worker.onmessage = null;
        worker.onerror = null;
        worker.onmessageerror = null;
        worker.terminate();
      }
      if (url !== null) URL.revokeObjectURL(url);
      resolve(result);
    };
    const onAbort = (): void => finish({ ok: false, error: 'cancelled' });

    try {
      url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
      worker = new Worker(url);
      worker.onmessage = (event: MessageEvent<RegexResponse>) => finish(event.data);
      worker.onerror = event => {
        event.preventDefault();
        finish({ ok: false, error: 'worker-unavailable' });
      };
      worker.onmessageerror = () => finish({ ok: false, error: 'worker-unavailable' });
      signal?.addEventListener('abort', onAbort, { once: true });
      timer = window.setTimeout(() => finish({ ok: false, error: 'regex-timeout' }), REGEX_TIMEOUT_MS);
      worker.postMessage(request);
    } catch (error) {
      console.error('Custom Ribbon Toolbar: could not start regex worker', error);
      finish({ ok: false, error: 'worker-unavailable' });
    }
  });
}

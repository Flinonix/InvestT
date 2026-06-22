export type FetchWithTimeoutInit = RequestInit & { timeoutMs?: number };

/**
 * fetch с AbortSignal по таймауту (по умолчанию 20 с).
 * При abort выбрасывает TypeError/DOMException как у нативного fetch.
 */
export async function fetchWithTimeout(input: RequestInfo | URL, init: FetchWithTimeoutInit = {}): Promise<Response> {
  const { timeoutMs = 20_000, signal: outerSignal, ...rest } = init;
  const ctrl = new AbortController();
  const id = setTimeout(() => ctrl.abort(), timeoutMs);

  const onOuterAbort = () => ctrl.abort();
  if (outerSignal) {
    if (outerSignal.aborted) ctrl.abort();
    else outerSignal.addEventListener('abort', onOuterAbort, { once: true });
  }

  try {
    return await fetch(input, { ...rest, signal: ctrl.signal });
  } finally {
    clearTimeout(id);
    if (outerSignal) outerSignal.removeEventListener('abort', onOuterAbort);
  }
}

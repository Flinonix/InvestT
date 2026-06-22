/** Логи только в dev-сборке (без отправки на сервер). */
export function devLog(...args: unknown[]): void {
  if (__DEV__) console.log('[investt]', ...args);
}

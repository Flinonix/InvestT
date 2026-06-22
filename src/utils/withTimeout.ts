/** Ограничивает ожидание промиса; при таймауте или ошибке возвращает fallback. */
export function withTimeout<T>(promise: Promise<T>, ms: number, onTimeoutOrError: T): Promise<T> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(onTimeoutOrError), ms);
    promise.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      () => {
        clearTimeout(t);
        resolve(onTimeoutOrError);
      }
    );
  });
}

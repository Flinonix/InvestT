/** Синхронизация шапки drawer с косметикой профиля (титул, рамка аватара, фон) без задержки после сохранения в AsyncStorage. */

type Listener = () => void;
const listeners = new Set<Listener>();

export function subscribeProfileAppearanceChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notifyProfileAppearanceChanged(): void {
  listeners.forEach((l) => {
    try {
      l();
    } catch {
      /* ignore */
    }
  });
}

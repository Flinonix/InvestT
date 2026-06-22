import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from 'react';

const KEY = '@invest_sim_stress_wallet_v2';

type Persisted = {
  stressId: string | null;
  /** Множитель к «базовому» shock сценария (0.5 … 1.5). */
  intensity: number;
};

const DEFAULT: Persisted = { stressId: null, intensity: 1 };

/**
 * Выбранный стресс-сценарий и сила — общие для «Портфель» и «Анализ», сохраняются на устройстве.
 */
export function useStressWalletPersistence() {
  const [stressId, setStressIdState] = useState<string | null>(null);
  const [intensity, setIntensityState] = useState(1);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(KEY);
        if (!raw || cancelled) {
          setHydrated(true);
          return;
        }
        const p = JSON.parse(raw) as Partial<Persisted>;
        if (p.stressId === null || typeof p.stressId === 'string') {
          setStressIdState(p.stressId ?? null);
        }
        if (typeof p.intensity === 'number' && Number.isFinite(p.intensity)) {
          setIntensityState(Math.min(1.5, Math.max(0.5, p.intensity)));
        }
      } catch {
        /* ignore */
      } finally {
        if (!cancelled) setHydrated(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const payload: Persisted = { stressId, intensity };
    void AsyncStorage.setItem(KEY, JSON.stringify(payload));
  }, [stressId, intensity, hydrated]);

  const setIntensity: Dispatch<SetStateAction<number>> = useCallback((n) => {
    setIntensityState((prev) => {
      const next = typeof n === 'function' ? n(prev) : n;
      return Math.min(1.5, Math.max(0.5, next));
    });
  }, []);

  const reset = useCallback(() => {
    setStressIdState(DEFAULT.stressId);
    setIntensityState(DEFAULT.intensity);
  }, []);

  return {
    stressId,
    setStressId: setStressIdState,
    intensity,
    setIntensity,
    hydrated,
    reset,
  };
}

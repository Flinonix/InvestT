import Constants from 'expo-constants';

/**
 * Зарезервированные ключи в `app.config.js` → `expo.extra` (и дублирующие EXPO_PUBLIC_* при сборке).
 * Логика вызова шлюза пока не подключена — см. `isAdvisorBackendGatewayActive`.
 */
type AdvisorBackendExtra = {
  advisorBackendBaseUrl?: string;
  advisorBackendEnabled?: string;
};

function getExtra(): AdvisorBackendExtra {
  const c = Constants as {
    expoConfig?: { extra?: AdvisorBackendExtra };
    manifest?: { extra?: AdvisorBackendExtra };
  };
  return (c.expoConfig?.extra ?? c.manifest?.extra ?? {}) as AdvisorBackendExtra;
}

function pickStr(...vals: (string | undefined)[]): string | undefined {
  for (const v of vals) {
    if (typeof v === 'string' && v.trim().length > 0) return v.trim();
  }
  return undefined;
}

/** Прямое чтение env на этапе Metro (как у остальных EXPO_PUBLIC_ADVISOR_*). */
const ENV_ADVISOR_BACKEND_URL = process.env.EXPO_PUBLIC_ADVISOR_BACKEND_URL;
const ENV_ADVISOR_BACKEND_ENABLED = process.env.EXPO_PUBLIC_ADVISOR_BACKEND_ENABLED;

/** Базовый URL шлюза, без завершающего слэша, например https://api.yourapp.com */
export function getAdvisorBackendBaseUrl(): string | undefined {
  return pickStr(ENV_ADVISOR_BACKEND_URL, getExtra().advisorBackendBaseUrl);
}

/** Флаг из .env / extra: true если строка 1, true, yes (регистр не важен). */
export function getAdvisorBackendEnabledFlag(): boolean {
  const v = pickStr(ENV_ADVISOR_BACKEND_ENABLED, getExtra().advisorBackendEnabled)?.toLowerCase();
  return v === '1' || v === 'true' || v === 'yes';
}

/**
 * Нужно ли слать чат тренера на ваш бэкенд вместо прокси/OpenAI с клиента.
 *
 * Сейчас всегда `false`. Когда добавите HTTP-вызов в `aiAdvisor.ts`, замените тело функции на что-то вроде:
 * `FEATURE_FLAGS.advisorBackendGateway && getAdvisorBackendEnabledFlag() && !!getAdvisorBackendBaseUrl()`
 */
export function isAdvisorBackendGatewayActive(): boolean {
  return false;
}

import Constants from 'expo-constants';
import { buildGlossaryPromptSection } from '../constants/glossary';
import { ADVISOR_COMPETENCE_BOUNDARY, ADVISOR_PRODUCT_KNOWLEDGE } from '../constants/advisorKnowledge';
import { ADVISOR_SNAPSHOT_GROUNDING, ADVISOR_SYSTEM_PROMPT } from '../constants/advisorPrompt';
import { buildAdvisorCoachAugmentBlock, type AdvisorCoachAugmentInput } from '../utils/advisorCoachAugment';

export type { AdvisorCoachAugmentInput } from '../utils/advisorCoachAugment';

export type AdvisorChatRole = 'system' | 'user' | 'assistant';

export type AdvisorMessage = { role: AdvisorChatRole; content: string };

export type AdvisorPortfolioSnapshot = {
  lines: string[];
};

type AdvisorExtra = {
  advisorOpenAiKey?: string;
  advisorProxyUrl?: string;
  advisorModel?: string;
  advisorStream?: string;
  /** Без слэша в конце, например https://api.openai.com/v1 */
  advisorOpenAiBaseUrl?: string;
  /** Задел под шлюз InvestT; чтение в advisorBackendConfig, не влияет на текущий выбор транспорта. */
  advisorBackendBaseUrl?: string;
  advisorBackendEnabled?: string;
};

/**
 * Expo Babel подставляет EXPO_PUBLIC_* только при **прямом** `process.env.EXPO_PUBLIC_*`.
 * Динамический `process.env[name]` в рантайме остаётся пустым — не используем его.
 */
function getAdvisorExtra(): AdvisorExtra {
  const c = Constants as {
    expoConfig?: { extra?: AdvisorExtra };
    manifest?: { extra?: AdvisorExtra };
  };
  return (c.expoConfig?.extra ?? c.manifest?.extra ?? {}) as AdvisorExtra;
}

function pickStr(...vals: (string | undefined)[]): string | undefined {
  for (const v of vals) {
    if (typeof v === 'string' && v.trim().length > 0) return v.trim();
  }
  return undefined;
}

/** Убирает кавычки и пробелы вокруг ключа из .env */
function sanitizeOpenAiKey(s: string | undefined): string | undefined {
  if (!s) return undefined;
  let t = s.trim();
  if (
    (t.startsWith('"') && t.endsWith('"')) ||
    (t.startsWith("'") && t.endsWith("'"))
  ) {
    t = t.slice(1, -1).trim();
  }
  return t.length > 0 ? t : undefined;
}

/** Лимит символов в system (слишком длинный контекст иногда даёт 5xx на стороне API) */
const MAX_SYSTEM_CHARS = 45_000;

const FALLBACK_OPENAI_MODEL = 'gpt-3.5-turbo';
const CHAT_MAX_TOKENS = 2048;

function clampSystemMessage(
  messages: { role: 'system' | 'user' | 'assistant'; content: string }[]
): { role: 'system' | 'user' | 'assistant'; content: string }[] {
  return messages.map((m, i) => {
    if (m.role !== 'system' || i !== 0) return m;
    if (m.content.length <= MAX_SYSTEM_CHARS) return m;
    return {
      ...m,
      content:
        m.content.slice(0, MAX_SYSTEM_CHARS) +
        '\n\n[…контекст обрезан из‑за ограничения размера запроса.]',
    };
  });
}

function parseOpenAiErrorBody(raw: string, status: number): string {
  try {
    const data = JSON.parse(raw) as {
      error?: { message?: string; code?: string; type?: string };
    };
    const e = data?.error;
    if (e?.message) {
      const bits = [e.message];
      if (e.code) bits.push(`code: ${e.code}`);
      if (e.type) bits.push(`type: ${e.type}`);
      return `${bits.join(' · ')} (HTTP ${status})`;
    }
  } catch {
    /* не JSON */
  }
  const snippet = raw.replace(/\s+/g, ' ').trim().slice(0, 200);
  if (snippet) return `${snippet}${raw.length > 200 ? '…' : ''} (HTTP ${status})`;
  return `HTTP ${status}`;
}

const ENV_ADVISOR_OPENAI_KEY = process.env.EXPO_PUBLIC_ADVISOR_OPENAI_KEY;
const ENV_ADVISOR_PROXY_URL = process.env.EXPO_PUBLIC_ADVISOR_PROXY_URL;
const ENV_ADVISOR_MODEL = process.env.EXPO_PUBLIC_ADVISOR_MODEL;
const ENV_ADVISOR_STREAM = process.env.EXPO_PUBLIC_ADVISOR_STREAM;
const ENV_ADVISOR_OPENAI_BASE_URL = process.env.EXPO_PUBLIC_ADVISOR_OPENAI_BASE_URL;

function getOpenAiChatCompletionsUrl(): string {
  const e = getAdvisorExtra();
  const base = pickStr(ENV_ADVISOR_OPENAI_BASE_URL, e.advisorOpenAiBaseUrl) ?? 'https://api.openai.com/v1';
  return `${base.replace(/\/$/, '')}/chat/completions`;
}

/** Прокси на вашем бэкенде: POST JSON { messages, system } → { content } или OpenAI-ответ. */
export function getAdvisorProxyUrl(): string | undefined {
  const e = getAdvisorExtra();
  return pickStr(ENV_ADVISOR_PROXY_URL, e.advisorProxyUrl);
}

/** Прямой вызов OpenAI из клиента — только для разработки; в продакшене лучше прокси. */
export function getAdvisorOpenaiKey(): string | undefined {
  const e = getAdvisorExtra();
  return sanitizeOpenAiKey(pickStr(ENV_ADVISOR_OPENAI_KEY, e.advisorOpenAiKey));
}

export function getAdvisorModel(): string {
  const e = getAdvisorExtra();
  return pickStr(ENV_ADVISOR_MODEL, e.advisorModel) ?? 'gpt-4o-mini';
}

/** По умолчанию поток включён для OpenAI; `EXPO_PUBLIC_ADVISOR_STREAM=0` — одним блоком. */
export function isAdvisorStreamingEnabled(): boolean {
  const e = getAdvisorExtra();
  const v = pickStr(ENV_ADVISOR_STREAM, e.advisorStream);
  if (v === '0' || v === 'false' || v === 'off') return false;
  return true;
}

export function isAdvisorApiConfigured(): boolean {
  return Boolean(getAdvisorProxyUrl() || getAdvisorOpenaiKey());
}

function buildSystemContent(
  snapshot: AdvisorPortfolioSnapshot | null,
  coachAugment?: AdvisorCoachAugmentInput | null
): string {
  const snap =
    snapshot && snapshot.lines.length > 0
      ? `\n\n--- Демо-портфель и продукты (снимок, обновляется на каждый запрос) ---\n${snapshot.lines.join('\n')}`
      : '\n\n(Снимок портфеля пока пустой — опирайся на общие принципы обучения.)';
  const knowledge = `\n\n${ADVISOR_PRODUCT_KNOWLEDGE}\n\n${buildGlossaryPromptSection()}\n\n${ADVISOR_COMPETENCE_BOUNDARY}`;
  const grounding = `\n\n${ADVISOR_SNAPSHOT_GROUNDING}`;
  const coach =
    coachAugment != null
      ? `\n\n${buildAdvisorCoachAugmentBlock(coachAugment)}`
      : '';
  return ADVISOR_SYSTEM_PROMPT + grounding + knowledge + coach + snap;
}

function toOpenAiMessages(
  system: string,
  history: AdvisorMessage[]
): { role: 'system' | 'user' | 'assistant'; content: string }[] {
  return [
    { role: 'system', content: system },
    ...history
      .filter((m) => m.role !== 'system')
      .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content })),
  ];
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function openAiChatCompletion(
  apiKey: string,
  model: string,
  messages: { role: 'system' | 'user' | 'assistant'; content: string }[]
): Promise<string> {
  const safeMessages = clampSystemMessage(messages);
  const url = getOpenAiChatCompletionsUrl();

  const modelsToTry = [model, ...(model !== FALLBACK_OPENAI_MODEL ? [FALLBACK_OPENAI_MODEL] : [])];

  let lastMessage = 'Ошибка API';

  for (const m of modelsToTry) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          Accept: 'application/json',
          'User-Agent': 'InvestT/1.0 (Expo; React Native)',
        },
        body: JSON.stringify({
          model: m,
          messages: safeMessages,
          temperature: 0.65,
          max_tokens: CHAT_MAX_TOKENS,
        }),
      });

      const raw = await res.text();

      if (res.ok) {
        let data: unknown;
        try {
          data = JSON.parse(raw) as unknown;
        } catch {
          throw new Error('Некорректный ответ API (не JSON)');
        }
        const choices = (data as { choices?: { message?: { content?: string } }[] }).choices;
        const text = choices?.[0]?.message?.content?.trim();
        if (!text) {
          throw new Error('Пустой ответ модели');
        }
        return text;
      }

      lastMessage = parseOpenAiErrorBody(raw, res.status);
      const retryable = res.status === 500 || res.status === 502 || res.status === 503;
      if (retryable && attempt === 0) {
        await sleep(1500);
        continue;
      }
      break;
    }
  }

  throw new Error(
    `${lastMessage}. Если HTTP 500 повторяется: проверьте биллинг на platform.openai.com, попробуйте модель gpt-3.5-turbo в .env или VPN/другую сеть.`
  );
}

async function openAiChatCompletionStream(
  apiKey: string,
  model: string,
  messages: { role: 'system' | 'user' | 'assistant'; content: string }[],
  onDelta: (chunk: string) => void
): Promise<void> {
  const safeMessages = clampSystemMessage(messages);
  const url = getOpenAiChatCompletionsUrl();

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      Accept: 'text/event-stream',
      'User-Agent': 'InvestT/1.0 (Expo; React Native)',
    },
    body: JSON.stringify({
      model,
      messages: safeMessages,
      temperature: 0.65,
      max_tokens: CHAT_MAX_TOKENS,
      stream: true,
    }),
  });

  if (!res.ok) {
    const raw = await res.text();
    throw new Error(parseOpenAiErrorBody(raw, res.status));
  }

  const body = res.body;
  if (!body) {
    const text = await openAiChatCompletion(apiKey, model, messages);
    onDelta(text);
    return;
  }

  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const flushLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) return;
    const payload = trimmed.slice(5).trim();
    if (payload === '[DONE]') return;
    try {
      const json = JSON.parse(payload) as {
        choices?: { delta?: { content?: string } }[];
      };
      const delta = json.choices?.[0]?.delta?.content;
      if (typeof delta === 'string' && delta.length > 0) {
        onDelta(delta);
      }
    } catch {
      /* неполная строка */
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 1);
      flushLine(line);
    }
  }
  if (buffer.trim()) {
    flushLine(buffer);
  }
}

async function proxyChat(
  url: string,
  system: string,
  messages: AdvisorMessage[]
): Promise<string> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      system,
      messages: messages.filter((m) => m.role !== 'system'),
    }),
  });

  const raw = await res.text();
  let data: unknown;
  try {
    data = JSON.parse(raw) as unknown;
  } catch {
    throw new Error(`Ответ прокси не JSON (${res.status})`);
  }

  if (!res.ok) {
    const err = (data as { error?: string; message?: string }).error ?? (data as { message?: string }).message;
    throw new Error(err || `Ошибка прокси (${res.status})`);
  }

  if (typeof (data as { content?: string }).content === 'string') {
    return (data as { content: string }).content.trim();
  }
  if (typeof (data as { reply?: string }).reply === 'string') {
    return (data as { reply: string }).reply.trim();
  }
  const choices = (data as { choices?: { message?: { content?: string } }[] }).choices;
  const text = choices?.[0]?.message?.content?.trim();
  if (text) return text;
  throw new Error('Не удалось разобрать ответ прокси');
}

/**
 * Отправляет историю (без system в messages — system собирается один раз с snapshot).
 */
export async function sendAdvisorReply(
  history: AdvisorMessage[],
  snapshot: AdvisorPortfolioSnapshot | null,
  coachAugment?: AdvisorCoachAugmentInput | null
): Promise<string> {
  const system = buildSystemContent(snapshot, coachAugment);
  const proxy = getAdvisorProxyUrl();
  if (proxy) {
    const withoutSystem = history.filter((m) => m.role !== 'system');
    return proxyChat(proxy, system, withoutSystem);
  }

  const key = getAdvisorOpenaiKey();
  if (!key) {
    throw new Error('Не задан API: укажите EXPO_PUBLIC_ADVISOR_PROXY_URL или EXPO_PUBLIC_ADVISOR_OPENAI_KEY');
  }

  const messages = toOpenAiMessages(system, history);
  return openAiChatCompletion(key, getAdvisorModel(), messages);
}

/**
 * Полный текст system (включая контекст инструмента) + история диалога.
 * Для одноразового разбора инструмента: history = [{ role: 'user', content: INSTRUMENT_ADVISOR_USER_PROMPT }].
 */
export async function sendCustomSystemAdvisorReply(
  fullSystemPrompt: string,
  history: AdvisorMessage[]
): Promise<string> {
  const proxy = getAdvisorProxyUrl();
  if (proxy) {
    const withoutSystem = history.filter((m) => m.role !== 'system');
    return proxyChat(proxy, fullSystemPrompt, withoutSystem);
  }

  const key = getAdvisorOpenaiKey();
  if (!key) {
    throw new Error('Не задан API: укажите EXPO_PUBLIC_ADVISOR_PROXY_URL или EXPO_PUBLIC_ADVISOR_OPENAI_KEY');
  }

  const messages = toOpenAiMessages(fullSystemPrompt, history);
  return openAiChatCompletion(key, getAdvisorModel(), messages);
}

export type AdvisorStreamCallbacks = {
  onDelta: (chunk: string) => void;
  onDone?: () => void;
};

export type AdvisorStreamOptions = {
  /** Подмена снимка для одного запроса (например, блок скоринга продуктов). */
  snapshotOverride?: AdvisorPortfolioSnapshot | null;
  /** Доп. инструкции: стиль диалога, интент, фрагмент журнала и т.д. */
  coachAugment?: AdvisorCoachAugmentInput | null;
};

/**
 * Ответ тренера: поток токенов для OpenAI (если включён стриминг), иначе одним блоком.
 * Прокси всегда отдаёт ответ одним блоком.
 *
 * Будущий собственный бэкенд: соберите тело через `buildAdvisorBackendChatRequestV1`
 * (`utils/advisorBackendPayload.ts`), проверку включения — `isAdvisorBackendGatewayActive`
 * (`services/advisorBackendConfig.ts`, сейчас всегда false до реализации HTTP).
 */
export async function sendAdvisorReplyStream(
  history: AdvisorMessage[],
  snapshot: AdvisorPortfolioSnapshot | null,
  callbacks: AdvisorStreamCallbacks,
  options?: AdvisorStreamOptions
): Promise<void> {
  const effectiveSnapshot =
    options?.snapshotOverride !== undefined ? options.snapshotOverride : snapshot;
  const system = buildSystemContent(effectiveSnapshot, options?.coachAugment);
  const proxy = getAdvisorProxyUrl();
  if (proxy) {
    const withoutSystem = history.filter((m) => m.role !== 'system');
    const text = await proxyChat(proxy, system, withoutSystem);
    callbacks.onDelta(text);
    callbacks.onDone?.();
    return;
  }

  const key = getAdvisorOpenaiKey();
  if (!key) {
    throw new Error('Не задан API: укажите EXPO_PUBLIC_ADVISOR_PROXY_URL или EXPO_PUBLIC_ADVISOR_OPENAI_KEY');
  }

  const messages = toOpenAiMessages(system, history);
  const model = getAdvisorModel();

  if (!isAdvisorStreamingEnabled()) {
    const text = await openAiChatCompletion(key, model, messages);
    callbacks.onDelta(text);
    callbacks.onDone?.();
    return;
  }

  await openAiChatCompletionStream(key, model, messages, callbacks.onDelta);
  callbacks.onDone?.();
}

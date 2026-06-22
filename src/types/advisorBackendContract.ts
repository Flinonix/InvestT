/**
 * Контракт запроса/ответа для будущего шлюза InvestT (ваш бэкенд → LLM, инструменты, RAG).
 * Клиент пока не ходит по этому API — типы и версия зафиксированы заранее, чтобы сервер и приложение согласовали формат.
 *
 * Предполагаемый эндпоинт (на стороне бэкенда): например POST /v1/advisor/chat
 * Тело: JSON `AdvisorBackendChatRequestV1`
 * Успех: JSON `AdvisorBackendChatResponseV1` (или поток — отдельная версия схемы).
 */
export const ADVISOR_BACKEND_SCHEMA_VERSION = '1' as const;

export type AdvisorBackendChatRequestV1 = {
  schemaVersion: typeof ADVISOR_BACKEND_SCHEMA_VERSION;
  /** Полный system (промпт + снимок + коуч-блок), как в aiAdvisor `buildSystemContent`. */
  systemPrompt: string;
  messages: { role: 'user' | 'assistant'; content: string }[];
  clientMeta?: {
    appVersion?: string;
    locale?: string;
    /** Опционально: свой id сессии чата на клиенте (без персональных данных). */
    clientSessionId?: string;
  };
};

export type AdvisorBackendChatResponseV1 = {
  schemaVersion: typeof ADVISOR_BACKEND_SCHEMA_VERSION;
  content: string;
  error?: string;
};

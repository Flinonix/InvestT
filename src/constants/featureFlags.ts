/**
 * Локальные флаги возможностей (без удалённой конфигурации).
 * Отключение тяжёлых блоков на слабых устройствах.
 */
export const FEATURE_FLAGS = {
  /** Панель ИИ в разделе «Аналитика» */
  analyticsAiPanel: true,
  /**
   * ИИ-тренер через собственный бэкенд-шлюз (не прокси OpenAI с клиента).
   * Пока false: задел в `advisorBackendConfig`, `advisorBackendPayload`, `advisorBackendContract`.
   * После реализации вызова в `aiAdvisor.ts` включите и задайте URL в .env.
   */
  advisorBackendGateway: false,
  /** Dry-run режим: без сетевых запросов к ИИ/внешним API */
  aiDryRunMode: true,
  /** Расширенные режимы анализа: deep/stress/rebalance */
  advancedAdvisorModes: true,
  /** Подключение mock внешнего рынка в dry-run */
  externalDataMockMode: true,
  /** Пробовать получать live сигналы из открытых API (с fallback на mock) */
  externalDataLiveSignals: true,
  /** Экран «Здоровье портфеля» и связанный UI */
  portfolioHealth: true,
  /** Оценка реализованного P&L (FIFO) в справках */
  taxFifoEstimate: true,
} as const;

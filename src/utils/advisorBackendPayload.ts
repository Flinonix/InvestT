import type { AdvisorMessage } from '../services/aiAdvisor';
import {
  ADVISOR_BACKEND_SCHEMA_VERSION,
  type AdvisorBackendChatRequestV1,
} from '../types/advisorBackendContract';

/**
 * Собирает тело запроса для будущего бэкенда из уже готового system и истории чата.
 * Используйте в `sendAdvisorReplyStream` / `sendAdvisorReply`, когда реализуете ветку шлюза.
 */
export function buildAdvisorBackendChatRequestV1(
  systemPrompt: string,
  history: AdvisorMessage[],
  clientMeta?: AdvisorBackendChatRequestV1['clientMeta']
): AdvisorBackendChatRequestV1 {
  const messages = history
    .filter((m) => m.role !== 'system')
    .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));
  return {
    schemaVersion: ADVISOR_BACKEND_SCHEMA_VERSION,
    systemPrompt,
    messages,
    ...(clientMeta ? { clientMeta } : {}),
  };
}

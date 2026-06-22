import { describe, expect, it } from 'vitest';
import type { AdvisorMessage } from '../services/aiAdvisor';
import { buildAdvisorBackendChatRequestV1 } from './advisorBackendPayload';

describe('buildAdvisorBackendChatRequestV1', () => {
  it('кладёт system и отфильтрованные сообщения, schema v1', () => {
    const history: AdvisorMessage[] = [
      { role: 'user', content: 'Привет' },
      { role: 'system', content: 'ignored' },
      { role: 'assistant', content: 'Здравствуйте' },
    ];
    const req = buildAdvisorBackendChatRequestV1('SYS', history, { locale: 'ru' });
    expect(req.schemaVersion).toBe('1');
    expect(req.systemPrompt).toBe('SYS');
    expect(req.messages).toEqual([
      { role: 'user', content: 'Привет' },
      { role: 'assistant', content: 'Здравствуйте' },
    ]);
    expect(req.clientMeta?.locale).toBe('ru');
  });
});

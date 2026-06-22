import { describe, expect, it } from 'vitest';
import { matchGlossaryInUserMessage } from './advisorGlossaryMatch';

describe('matchGlossaryInUserMessage', () => {
  it('matches lot in various phrasings', () => {
    for (const q of [
      'что такое лот',
      'расскажи мне что такое лот',
      'расскажи про понятие лот',
      'объясни лот',
    ]) {
      const { focus, listOverview } = matchGlossaryInUserMessage(q);
      expect(listOverview).toBe(false);
      expect(focus.some((e) => e.term === 'Лот')).toBe(true);
    }
  });

  it('detects list overview requests', () => {
    const { focus, listOverview } = matchGlossaryInUserMessage('скинь основные термины из глоссария');
    expect(listOverview).toBe(true);
    expect(focus.length).toBe(0);
  });

  it('matches OFZ by substring', () => {
    const { focus } = matchGlossaryInUserMessage('что за ОФЗ');
    expect(focus.some((e) => e.term === 'OFZ')).toBe(true);
  });
});

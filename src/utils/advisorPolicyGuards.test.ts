import { describe, expect, it } from 'vitest';
import { matchAdvisorPolicyLocalReply } from './advisorPolicyGuards';

describe('matchAdvisorPolicyLocalReply', () => {
  it('blocks guarantee wording', () => {
    const r = matchAdvisorPolicyLocalReply('Дай гарантированную доходность 100% на сбер');
    expect(r).toContain('не даю гарантий');
  });

  it('allows normal compare', () => {
    expect(matchAdvisorPolicyLocalReply('Сравни SBER и GAZP')).toBeNull();
  });
});

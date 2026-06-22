import type { AdvisorIntelPayload } from '../types/advisorIntelUi';

export function flattenAdvisorIntelPayload(p: AdvisorIntelPayload): string {
  const parts: string[] = [];
  for (const s of p.sections) {
    parts.push(`${s.title}\n${s.body}`);
  }
  if (p.newsItems?.length) {
    parts.push(
      'Новости',
      ...p.newsItems.map((n, i) => `${i + 1}. ${n.title}\n${n.metaLine}${n.preview ? `\n${n.preview}` : ''}\n${n.url}`)
    );
  }
  if (p.followUpPrompts?.length) {
    parts.push('Идеи для продолжения', ...p.followUpPrompts.map((q, i) => `${i + 1}. ${q}`));
  }
  return parts.join('\n\n').trim();
}

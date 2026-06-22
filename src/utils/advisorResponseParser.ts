const FENCE = 'investt-tasks';

export type AdvisorSuggestedTask = { title: string };

/**
 * Блок ```investt-tasks ... ``` с JSON: массив строк или объектов { "title": "..." }.
 * Удаляется из текста для отображения пользователю.
 */
export function parseAdvisorSuggestedTasks(raw: string): {
  displayText: string;
  tasks: AdvisorSuggestedTask[];
} {
  const re = new RegExp('```\\s*' + FENCE + '\\s*\\n([\\s\\S]*?)\\n```', 'i');
  const m = raw.match(re);
  if (!m || !m[1]) {
    return { displayText: raw.trimEnd(), tasks: [] };
  }
  const idx = m.index ?? 0;
  const displayText = (raw.slice(0, idx) + raw.slice(idx + m[0].length)).trimEnd();
  const tasks: AdvisorSuggestedTask[] = [];
  try {
    const parsed = JSON.parse(m[1].trim()) as unknown;
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (typeof item === 'string' && item.trim()) {
          tasks.push({ title: item.trim().slice(0, 500) });
        } else if (item && typeof item === 'object' && typeof (item as { title?: string }).title === 'string') {
          const t = (item as { title: string }).title.trim();
          if (t) tasks.push({ title: t.slice(0, 500) });
        }
      }
    }
  } catch {
    // модель могла вернуть невалидный JSON
  }
  return { displayText, tasks };
}

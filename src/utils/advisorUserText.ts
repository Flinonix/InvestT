/** Нормализация текста пользователя для интентов советника (опечатки, пунктуация). */
export function normalizeUserText(text: string): string {
  const normalized = text
    .toLowerCase()
    .replace(/\b(експорт|экспрот|экспотр)\b/g, 'экспорт')
    .replace(/\b(ежидневник|ежденевник)\b/g, 'ежедневник')
    .replace(/\b(стикерр|стиккр)\b/g, 'стикер')
    .replace(/\b(купит|купии|купь)\b/g, 'купи')
    .replace(/\b(продаи|продть|продат)\b/g, 'продай')
    .replace(/\b(времия|врмя)\b/g, 'время')
    .replace(/\bраскажи\b/gi, 'расскажи')
    .replace(/\bрасскажы\b/gi, 'расскажи')
    .replace(/\bинфа\b/g, 'информация')
    .replace(/\bинфу\b/g, 'информацию')
    .replace(/\b(датта|дота)\b/g, 'дата')
    .replace(/[.,!?;:()[\]{}"'`~@#$%^&*_+=<>\\/|-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return normalized;
}

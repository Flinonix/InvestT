import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = '@invest_portfolio_home_layout_v1';

/** Блоки главного экрана портфеля (порядок и видимость). */
export type PortfolioHomeBlockId =
  | 'capital'
  | 'quoteWarning'
  | 'marketPulse'
  | 'weeklyQuest'
  | 'cbrRates'
  | 'limits'
  | 'savings'
  | 'metals'
  | 'crypto'
  | 'positions';

export const PORTFOLIO_HOME_BLOCK_IDS: readonly PortfolioHomeBlockId[] = [
  'capital',
  'quoteWarning',
  'marketPulse',
  'weeklyQuest',
  'cbrRates',
  'limits',
  'savings',
  'metals',
  'crypto',
  'positions',
] as const;

export const PORTFOLIO_HOME_BLOCK_LABEL: Record<PortfolioHomeBlockId, string> = {
  capital: 'Капитал',
  quoteWarning: 'Предупреждение о котировках',
  marketPulse: 'Снимок рынка',
  weeklyQuest: 'Квесты недели',
  cbrRates: 'Курсы ЦБ',
  limits: 'Лимитные заявки',
  savings: 'Накопления',
  metals: 'Драгоценные металлы',
  crypto: 'Криптовалюта',
  positions: 'Позиции',
};

const DEFAULT_ORDER: PortfolioHomeBlockId[] = [...PORTFOLIO_HOME_BLOCK_IDS];

function isBlockId(x: string): x is PortfolioHomeBlockId {
  return (PORTFOLIO_HOME_BLOCK_IDS as readonly string[]).includes(x);
}

/** Убираем дубликаты и неизвестные id. Пустой список допустим (все блоки скрыты). */
export function normalizePortfolioHomeOrder(raw: unknown): PortfolioHomeBlockId[] {
  if (!Array.isArray(raw)) return [...DEFAULT_ORDER];
  const seen = new Set<PortfolioHomeBlockId>();
  const out: PortfolioHomeBlockId[] = [];
  for (const item of raw) {
    if (typeof item !== 'string' || !isBlockId(item)) continue;
    if (seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  /** Пустой порядок (например сохранённый []) ломает экран — откатываем к полному списку по умолчанию. */
  if (out.length === 0) return [...DEFAULT_ORDER];
  return out;
}

export async function loadPortfolioHomeOrder(): Promise<PortfolioHomeBlockId[]> {
  try {
    const s = await AsyncStorage.getItem(STORAGE_KEY);
    if (s == null) return [...DEFAULT_ORDER];
    const parsed = JSON.parse(s) as unknown;
    const n = normalizePortfolioHomeOrder(parsed);
    return n;
  } catch {
    return [...DEFAULT_ORDER];
  }
}

export async function savePortfolioHomeOrder(order: PortfolioHomeBlockId[]): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(normalizePortfolioHomeOrder(order)));
}

/** Блоки, которых нет в текущем порядке — можно снова добавить. */
export function hiddenPortfolioBlocks(order: PortfolioHomeBlockId[]): PortfolioHomeBlockId[] {
  const vis = new Set(order);
  return PORTFOLIO_HOME_BLOCK_IDS.filter((id) => !vis.has(id));
}

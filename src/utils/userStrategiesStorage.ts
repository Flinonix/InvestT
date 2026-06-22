import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Market } from '../types';
import { equalAllocations } from './strategyExecution';
import { holdingKey } from './portfolio';

/** Как на крупных платформах: горизонт и частота сделок. */
export type UserStrategyStyle = 'scalp' | 'swing' | 'defensive';

/** Уровень риска — задаётся пользователем при создании плана. */
export type UserStrategyRiskTier = 'low' | 'moderate' | 'high' | 'very_high';

const KNOWN_MARKETS: Market[] = ['moex', 'crypto', 'global', 'bonds', 'futures', 'funds', 'metals'];

function parseMarket(x: unknown): Market {
  return typeof x === 'string' && KNOWN_MARKETS.includes(x as Market) ? (x as Market) : 'moex';
}

export type StrategyPick = {
  symbol: string;
  label: string;
  market: Market;
};

export type StrategyAllocation = {
  symbol: string;
  label: string;
  market: Market;
  /** Количество бумаг (штук); сумма по строке считается из рынка: цена × количество. */
  quantity: number;
  /** Устаревшее: доли % при старом формате (миграция в количество по ценам). */
  weightPercent?: number;
};

export const DEFAULT_STRATEGY_BUDGET_RUB = 100_000;

export type UserCustomStrategy = {
  id: string;
  title: string;
  /** Правила, тезисы входа/выхода (как описание стратегии в портфеле). */
  body: string;
  style: UserStrategyStyle;
  risk: UserStrategyRiskTier;
  picks: StrategyPick[];
  /**
   * Снимок «оценочной суммы» в ₽ (только рублёвые ноги + для совместимости со старыми данными).
   * Итог по стратегии в интерфейсе считается из количеств и текущих цен.
   */
  totalBudgetRub: number;
  allocations: StrategyAllocation[];
  /** Кто создал стратегию (отображается в карточке). */
  authorName: string;
  /** Ребаланс / дисциплина (опционально), в духе «раз в месяц» или «по стопу». */
  rulesNote?: string;
  /** Если стратегия сохранена как редактируемая копия шаблона из каталога. */
  forkedFromTemplateId?: string;
  createdAt: number;
  updatedAt: number;
};

const STORAGE_KEY = '@invest_app_user_strategies_v1';

export function riskTierLabel(tier: UserStrategyRiskTier): string {
  const m: Record<UserStrategyRiskTier, string> = {
    low: 'Риск: низкий',
    moderate: 'Риск: умеренный',
    high: 'Риск: высокий',
    very_high: 'Риск: очень высокий',
  };
  return m[tier];
}

export function styleLabel(style: UserStrategyStyle): string {
  const m: Record<UserStrategyStyle, string> = {
    scalp: 'Скальп',
    swing: 'Свинг',
    defensive: 'Консервативная',
  };
  return m[style];
}

/** Строка вида «Риск: умеренный» из шаблона каталога → уровень для формы. */
export function riskTierFromTemplateLine(riskLine: string): UserStrategyRiskTier {
  const t = riskLine.toLowerCase();
  if (t.includes('очень высок')) return 'very_high';
  if (t.includes('высок')) return 'high';
  if (t.includes('низк')) return 'low';
  return 'moderate';
}

/** Один тикер из поля ввода (MOEX, латиница). */
export function parseSingleTickerSymbol(raw: string): { symbol: string; label: string } | null {
  const sym = raw.trim().toUpperCase();
  if (!sym) return null;
  if (!/^[A-Z][A-Z0-9]{0,11}$/.test(sym)) return null;
  return { symbol: sym, label: sym };
}

/** Разбор тикеров: запятые, пробелы, переносы строк; латиница и цифры, до 12 символов. */
export function parseTickerInput(raw: string): { symbol: string; label: string }[] {
  const parts = raw
    .split(/[\s,;]+/)
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
  const seen = new Set<string>();
  const out: { symbol: string; label: string }[] = [];
  for (const sym of parts) {
    if (!/^[A-Z][A-Z0-9]{0,11}$/.test(sym)) continue;
    if (seen.has(sym)) continue;
    seen.add(sym);
    out.push({ symbol: sym, label: sym });
  }
  return out;
}

function isRiskTier(x: unknown): x is UserStrategyRiskTier {
  return x === 'low' || x === 'moderate' || x === 'high' || x === 'very_high';
}

function isStyle(x: unknown): x is UserStrategyStyle {
  return x === 'scalp' || x === 'swing' || x === 'defensive';
}

function isPick(x: unknown): x is { symbol: string; label: string; market?: unknown } {
  if (typeof x !== 'object' || x === null) return false;
  const o = x as Record<string, unknown>;
  return typeof o.symbol === 'string' && typeof o.label === 'string';
}

function isAlloc(x: unknown): x is StrategyAllocation {
  if (typeof x !== 'object' || x === null) return false;
  const o = x as Record<string, unknown>;
  const hasQty = typeof o.quantity === 'number' && Number.isFinite(o.quantity);
  const hasW =
    typeof o.weightPercent === 'number' && Number.isFinite(o.weightPercent);
  return (
    typeof o.symbol === 'string' &&
    typeof o.label === 'string' &&
    (hasQty || hasW)
  );
}

function parseOne(raw: unknown): UserCustomStrategy | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.id !== 'string' || typeof o.title !== 'string' || typeof o.body !== 'string') return null;
  if (!isStyle(o.style) || !isRiskTier(o.risk)) return null;
  if (typeof o.createdAt !== 'number') return null;
  const rawPicks = Array.isArray(o.picks) ? o.picks.filter(isPick) : [];
  const picks: StrategyPick[] = rawPicks.map((p) => ({
    symbol: p.symbol,
    label: p.label,
    market: parseMarket(p.market),
  }));
  const updatedAt = typeof o.updatedAt === 'number' ? o.updatedAt : o.createdAt;
  const rulesNote = typeof o.rulesNote === 'string' ? o.rulesNote : undefined;
  const forkedFromTemplateId =
    typeof o.forkedFromTemplateId === 'string' && o.forkedFromTemplateId.length > 0
      ? o.forkedFromTemplateId
      : undefined;
  const totalBudgetRub =
    typeof o.totalBudgetRub === 'number' && Number.isFinite(o.totalBudgetRub) && o.totalBudgetRub > 0
      ? o.totalBudgetRub
      : DEFAULT_STRATEGY_BUDGET_RUB;
  const authorName =
    typeof o.authorName === 'string' && o.authorName.trim().length > 0 ? o.authorName.trim() : 'Вы';

  let allocations: StrategyAllocation[] = Array.isArray(o.allocations) ? o.allocations.filter(isAlloc) : [];
  const eq = equalAllocations(picks.map((p) => ({ symbol: p.symbol, label: p.label })));
  if (allocations.length !== picks.length || allocations.length === 0) {
    allocations = picks.map((p, i) => ({
      symbol: p.symbol,
      label: p.label,
      market: p.market,
      quantity: 1,
      weightPercent: eq[i]?.weightPercent,
    }));
  } else {
    const bySym = new Map(allocations.map((a) => [a.symbol.toUpperCase(), a]));
    allocations = picks.map((p, i) => {
      const a = bySym.get(p.symbol.toUpperCase());
      const m = a ? parseMarket(a.market) : p.market;
      const qty =
        a && typeof a.quantity === 'number' && Number.isFinite(a.quantity) && a.quantity > 0
          ? a.quantity
          : 0;
      const wp = a?.weightPercent ?? eq[i]?.weightPercent ?? 100 / picks.length;
      return {
        symbol: p.symbol,
        label: p.label,
        market: m,
        quantity: qty,
        weightPercent: wp,
      };
    });
  }
  return {
    id: o.id,
    title: o.title.trim(),
    body: o.body,
    style: o.style,
    risk: o.risk,
    picks,
    totalBudgetRub,
    allocations,
    authorName,
    rulesNote,
    forkedFromTemplateId,
    createdAt: o.createdAt,
    updatedAt,
  };
}

/** Миграция старых долей % → количества по текущим ценам (MOEX и др.). */
export function deriveQuantitiesFromLegacyWeights(
  picks: StrategyPick[],
  allocations: StrategyAllocation[],
  totalBudgetRub: number,
  lastPrices: Record<string, number | undefined>
): StrategyAllocation[] {
  const eq = equalAllocations(picks.map((p) => ({ symbol: p.symbol, label: p.label })));
  return picks.map((p, i) => {
    const a = allocations.find((x) => x.symbol.toUpperCase() === p.symbol.toUpperCase());
    const m = a?.market ?? p.market;
    if (a && a.quantity > 0) return { ...a, symbol: p.symbol, label: p.label, market: m };
    const w = a?.weightPercent ?? eq[i]?.weightPercent ?? 100 / picks.length;
    const key = holdingKey(m, p.symbol);
    const px = lastPrices[key];
    if (px && px > 0 && totalBudgetRub > 0) {
      const qty = Math.max(0.0001, Math.round(((totalBudgetRub * w) / 100 / px) * 10000) / 10000);
      return {
        symbol: p.symbol,
        label: p.label,
        market: m,
        quantity: qty,
      };
    }
    return {
      symbol: p.symbol,
      label: p.label,
      market: m,
      quantity: 1,
    };
  });
}

export async function loadUserStrategies(): Promise<UserCustomStrategy[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.map(parseOne).filter((x): x is UserCustomStrategy => x != null && x.title.length > 0);
  } catch {
    return [];
  }
}

export async function saveUserStrategies(list: UserCustomStrategy[]): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(list));
}

export function newCustomStrategyId(): string {
  return `u_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

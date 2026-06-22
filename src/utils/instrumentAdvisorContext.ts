import { MARKET_TAB_LABEL } from '../constants/marketPresets';
import type { Holding, LimitOrder, Market } from '../types';
import type { MoexMarketActivity } from '../services/moex';
import { isRubSettlementMarket } from './marketSettlement';
import { formatMoney, formatPercent, roundMoney } from './format';
import { holdingKey } from './portfolio';

const TREND: Record<'up' | 'down' | 'flat', string> = { up: '▲', down: '▼', flat: '→' };

export type InstrumentAdvisorContextInput = {
  market: Market;
  symbol: string;
  displaySymbol: string;
  name: string;
  descriptionLine: string;
  price: number | null;
  priceDecimals: number;
  source: string;
  quoteStale: boolean;
  /** Изменение % по видимому на графике периоду */
  chartChangePercent: number | null;
  intervalTrend?: 'up' | 'down' | 'flat';
  forecast: {
    dir: string;
    sma20: number;
    predictedNext: number;
    min: number;
    max: number;
  } | null;
  holding: Holding | null;
  dividendsReceivedRub: number;
  limitOrders: LimitOrder[];
  moexActivity: MoexMarketActivity | null;
  inWatchlist: boolean;
  lastPrices: Record<string, number>;
  quoteTrend: Record<string, 'up' | 'down' | 'flat'>;
};

/**
 * Текстовый контекст одного инструмента для ИИ-тренера (вызов только по кнопке).
 */
export function buildInstrumentAdvisorLines(ctx: InstrumentAdvisorContextInput): string[] {
  const {
    market,
    symbol,
    displaySymbol,
    name,
    descriptionLine,
    price,
    priceDecimals,
    source,
    quoteStale,
    chartChangePercent,
    intervalTrend,
    forecast,
    holding,
    dividendsReceivedRub,
    limitOrders,
    moexActivity,
    inWatchlist,
    lastPrices,
    quoteTrend,
  } = ctx;

  const key = holdingKey(market, symbol);
  const portfolioPx = lastPrices[key];
  const tr = quoteTrend[key];
  const ccy = isRubSettlementMarket(market) ? '₽' : '$';

  const lines: string[] = [];
  lines.push('=== Инструмент ===');
  lines.push(`Тикер: ${displaySymbol} (${MARKET_TAB_LABEL[market]}), внутренний ключ: ${key}`);
  lines.push(`Название: ${name || displaySymbol}`);
  lines.push(`Описание/тип: ${descriptionLine}`);
  lines.push(`Текущая котировка в карточке: ${price != null ? `${price.toFixed(priceDecimals)} ${ccy}` : '—'} (источник: ${source}${quoteStale ? ', возможно кэш' : ''})`);
  if (portfolioPx != null && price != null && Math.abs(portfolioPx - price) > 1e-8) {
    lines.push(`Цена в памяти портфеля (lastPrices): ${portfolioPx.toFixed(priceDecimals)} ${ccy}`);
  }
  if (tr) {
    lines.push(`Тренд в интерфейсе портфеля (к выбранному интервалу): ${TREND[tr]}`);
  }
  if (chartChangePercent != null) {
    lines.push(`Изменение по свечам на экране: ${formatPercent(chartChangePercent)}`);
  }
  if (intervalTrend) {
    lines.push(`Интервальный тренд (настройка приложения): ${intervalTrend}`);
  }
  if (forecast) {
    lines.push(
      `Упрощённый «прогноз» по свечам (не рекомендация): направление ${forecast.dir}, SMA(20) ${forecast.sma20.toFixed(priceDecimals)}, диапазон ${forecast.min.toFixed(priceDecimals)}–${forecast.max.toFixed(priceDecimals)}, оценка следующей точки ${forecast.predictedNext.toFixed(priceDecimals)} ${ccy}`
    );
  }
  lines.push(`В избранном: ${inWatchlist ? 'да' : 'нет'}`);

  if (holding && holding.quantity > 0) {
    const px = lastPrices[key] ?? holding.avgCost;
    const mtm = roundMoney(holding.quantity * px, holding.settlement === 'RUB' ? 2 : 4);
    const cost = roundMoney(holding.quantity * holding.avgCost, holding.settlement === 'RUB' ? 2 : 4);
    const pnl = roundMoney(mtm - cost, holding.settlement === 'RUB' ? 2 : 4);
    const pct = cost !== 0 ? roundMoney((pnl / Math.abs(cost)) * 100, 2) : 0;
    lines.push(
      `Позиция в портфеле: ${holding.quantity} шт., средняя ${holding.avgCost}, оценка ${mtm} ${holding.settlement === 'RUB' ? '₽' : '$'}, P&L ${pnl} (${formatPercent(pct)})`
    );
  } else {
    lines.push('Позиция в портфеле: нет открытой.');
  }

  if (dividendsReceivedRub > 0 && (market === 'moex' || market === 'bonds' || market === 'funds')) {
    lines.push(`Начисленные дивиденды (сумма в ₽ по истории): ${formatMoney(dividendsReceivedRub, 'RUB')}`);
  }

  if (limitOrders.length > 0) {
    lines.push(`Лимитные заявки по этому инструменту: ${limitOrders.length}`);
    for (const o of limitOrders.slice(0, 5)) {
      const side = o.side === 'buy' ? 'покупка' : 'продажа';
      lines.push(`  • ${side} ${o.quantity} по лимиту ${o.limitPrice} (${o.settlement})`);
    }
  }

  if (moexActivity && (market === 'moex' || market === 'bonds' || market === 'futures' || market === 'funds' || market === 'metals')) {
    lines.push(
      `Активность MOEX (справочно): сделок ${moexActivity.numTrades}, лотов в стакане ${moexActivity.depthLots}, объём дня ${moexActivity.volumeLotsToday}`
    );
  }

  lines.push('=== Конец контекста инструмента ===');
  return lines;
}

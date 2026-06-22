export type ExternalLiveSignals = {
  source: 'live';
  fearGreed: number | null;
  btcDominance: number | null;
  marketCapUsdT: number | null;
  marketCapChange24hPct: number | null;
  marketVolumeUsdB: number | null;
  btc24hPct: number | null;
  eth24hPct: number | null;
  trendingSymbols: string[];
  updatedAt: string;
};

async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return await Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
  ]);
}

/**
 * Лёгкий live-источник без ключей: CoinGecko Global + Fear&Greed.
 * Может падать/быть недоступным — вызывающий код должен иметь fallback.
 */
export async function fetchExternalLiveSignals(): Promise<ExternalLiveSignals> {
  const [g, f, p, t] = await Promise.all([
    withTimeout(fetch('https://api.coingecko.com/api/v3/global'), 4000),
    withTimeout(fetch('https://api.alternative.me/fng/?limit=1'), 4000),
    withTimeout(
      fetch(
        'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum&vs_currencies=usd&include_24hr_change=true'
      ),
      4000
    ),
    withTimeout(fetch('https://api.coingecko.com/api/v3/search/trending'), 4000),
  ]);

  const gd = (await g.json()) as {
    data?: {
      market_cap_percentage?: { btc?: number };
      total_market_cap?: { usd?: number };
      market_cap_change_percentage_24h_usd?: number;
      total_volume?: { usd?: number };
      updated_at?: number;
    };
  };
  const fd = (await f.json()) as {
    data?: { value?: string; timestamp?: string }[];
  };
  const pd = (await p.json()) as {
    bitcoin?: { usd_24h_change?: number };
    ethereum?: { usd_24h_change?: number };
  };
  const td = (await t.json()) as {
    coins?: Array<{ item?: { symbol?: string } }>;
  };

  const fearGreedRaw = fd.data?.[0]?.value;
  const fearGreed = fearGreedRaw != null ? Number(fearGreedRaw) : null;
  const btcDominance = gd.data?.market_cap_percentage?.btc ?? null;
  const cap = gd.data?.total_market_cap?.usd ?? null;
  const marketCapUsdT = cap != null ? cap / 1_000_000_000_000 : null;
  const capChg = gd.data?.market_cap_change_percentage_24h_usd ?? null;
  const vol = gd.data?.total_volume?.usd ?? null;
  const marketVolumeUsdB = vol != null ? vol / 1_000_000_000 : null;
  const btc24h = pd.bitcoin?.usd_24h_change ?? null;
  const eth24h = pd.ethereum?.usd_24h_change ?? null;
  const trendingSymbols = (td.coins ?? [])
    .map((x) => x.item?.symbol?.toUpperCase())
    .filter((x): x is string => typeof x === 'string' && x.length > 0)
    .slice(0, 6);
  const ts = gd.data?.updated_at ? new Date(gd.data.updated_at * 1000).toISOString() : new Date().toISOString();

  return {
    source: 'live',
    fearGreed: Number.isFinite(fearGreed) ? fearGreed : null,
    btcDominance: Number.isFinite(btcDominance) ? btcDominance : null,
    marketCapUsdT: Number.isFinite(marketCapUsdT) ? marketCapUsdT : null,
    marketCapChange24hPct: Number.isFinite(capChg) ? capChg : null,
    marketVolumeUsdB: Number.isFinite(marketVolumeUsdB) ? marketVolumeUsdB : null,
    btc24hPct: Number.isFinite(btc24h) ? btc24h : null,
    eth24hPct: Number.isFinite(eth24h) ? eth24h : null,
    trendingSymbols,
    updatedAt: ts,
  };
}

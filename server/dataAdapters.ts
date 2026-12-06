import type {
  CftcCotSnapshot,
  DataAttribution,
  EconomicCalendarEvent,
  FundamentalBiasSummary,
  FundamentalsResponse,
  InstrumentGroup,
  MacroFactor,
  MarketSeriesResponse,
  NewsItem,
  OhlcBar,
  SpotQuoteSnapshot,
  Timeframe,
  WatchlistItem,
} from '../src/types/terminal.ts';

export interface InstrumentMeta {
  symbol: string;
  name: string;
  group: InstrumentGroup;
  category: WatchlistItem['category'];
  instrumentKind: WatchlistItem['instrumentKind'];
  currency: string;
  yahooSymbol?: string;
}

export const SUPPORTED_INSTRUMENTS: InstrumentMeta[] = [
  // Primary Gold
  {
    symbol: 'XAUUSD',
    name: 'Spot Gold (XAU/USD OTC)',
    group: 'primary_gold',
    category: 'Gold Spot & Proxies',
    instrumentKind: 'spot',
    currency: 'USD',
    yahooSymbol: 'GC=F',
  },
  // Primary Macro References
  {
    symbol: 'DX-Y.NYB',
    name: 'US Dollar Index (DXY)',
    group: 'primary_macro',
    category: 'Primary Macro',
    instrumentKind: 'index',
    currency: 'USD',
  },
  {
    symbol: '^TNX',
    name: 'US 10-Year Treasury Yield (%)',
    group: 'primary_macro',
    category: 'Primary Macro',
    instrumentKind: 'index',
    currency: '%',
  },
  {
    symbol: '^VIX',
    name: 'CBOE Volatility Index (VIX)',
    group: 'primary_macro',
    category: 'Primary Macro',
    instrumentKind: 'index',
    currency: 'PTS',
  },
  // Secondary Gold & Benchmark References
  {
    symbol: 'GC=F',
    name: 'COMEX Gold Futures (GC=F)',
    group: 'secondary_gold',
    category: 'Gold Spot & Proxies',
    instrumentKind: 'futures',
    currency: 'USD',
  },
  {
    symbol: 'GLD',
    name: 'SPDR Gold Shares ETF (GLD)',
    group: 'secondary_gold',
    category: 'Gold Spot & Proxies',
    instrumentKind: 'etf',
    currency: 'USD',
  },
  {
    symbol: 'SPY',
    name: 'SPDR S&P 500 ETF Trust',
    group: 'secondary_gold',
    category: 'Equities',
    instrumentKind: 'etf',
    currency: 'USD',
  },
  // Optional Secondary Equities & Crypto Watchlist
  {
    symbol: 'TLT',
    name: 'iShares 20+ Year Treasury Bond ETF',
    group: 'optional_other',
    category: 'Equities',
    instrumentKind: 'etf',
    currency: 'USD',
  },
  {
    symbol: 'QQQ',
    name: 'Invesco QQQ Trust (Nasdaq-100)',
    group: 'optional_other',
    category: 'Equities',
    instrumentKind: 'etf',
    currency: 'USD',
  },
  {
    symbol: 'NVDA',
    name: 'NVIDIA Corporation',
    group: 'optional_other',
    category: 'Equities',
    instrumentKind: 'etf',
    currency: 'USD',
  },
  {
    symbol: 'AAPL',
    name: 'Apple Inc.',
    group: 'optional_other',
    category: 'Equities',
    instrumentKind: 'etf',
    currency: 'USD',
  },
  {
    symbol: 'MSFT',
    name: 'Microsoft Corporation',
    group: 'optional_other',
    category: 'Equities',
    instrumentKind: 'etf',
    currency: 'USD',
  },
  {
    symbol: 'BTC-USD',
    name: 'Bitcoin / US Dollar',
    group: 'optional_other',
    category: 'Crypto',
    instrumentKind: 'crypto',
    currency: 'USD',
  },
  {
    symbol: 'ETH-USD',
    name: 'Ethereum / US Dollar',
    group: 'optional_other',
    category: 'Crypto',
    instrumentKind: 'crypto',
    currency: 'USD',
  },
];

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry<unknown>>();

export function getCacheStats() {
  const now = Date.now();
  let active = 0;
  for (const [key, entry] of cache.entries()) {
    if (entry.expiresAt > now) {
      active += 1;
    } else {
      cache.delete(key);
    }
  }
  return { entries: active };
}

function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value as T;
}

function setCached<T>(key: string, value: T, ttlMs: number): void {
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

const YAHOO_HEADERS = {
  'User-Agent': 'Mozilla/5.0',
  Accept: 'application/json',
};

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 9000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function getYahooParams(timeframe: Timeframe): { interval: string; range: string; aggregate4H: boolean } {
  switch (timeframe) {
    case '15m':
      return { interval: '15m', range: '5d', aggregate4H: false };
    case '1H':
      return { interval: '60m', range: '1mo', aggregate4H: false };
    case '4H':
      return { interval: '60m', range: '3mo', aggregate4H: true };
    case '1D':
      return { interval: '1d', range: '2y', aggregate4H: false };
    case '1W':
      return { interval: '1wk', range: '5y', aggregate4H: false };
  }
}

function aggregateBarsTo4H(bars: OhlcBar[]): OhlcBar[] {
  const bucketSeconds = 4 * 3600;
  const buckets = new Map<number, OhlcBar>();
  for (const bar of bars) {
    const bucketTime = Math.floor(bar.time / bucketSeconds) * bucketSeconds;
    const existing = buckets.get(bucketTime);
    if (!existing) {
      buckets.set(bucketTime, { ...bar, time: bucketTime });
    } else {
      existing.high = Math.max(existing.high, bar.high);
      existing.low = Math.min(existing.low, bar.low);
      existing.close = bar.close;
      existing.volume += bar.volume;
    }
  }
  return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
}

function isWeekendGoldClosed(now: Date = new Date()): boolean {
  const day = now.getUTCDay();
  const hour = now.getUTCHours();
  return day === 6 || (day === 5 && hour >= 22) || (day === 0 && hour < 22);
}

function getTimeframeSeconds(timeframe: Timeframe): number {
  switch (timeframe) {
    case '15m':
      return 900;
    case '1H':
      return 3600;
    case '4H':
      return 14400;
    case '1D':
      return 86400;
    case '1W':
      return 7 * 86400;
  }
}

function isLastBarComplete(lastBarTimeSec: number, timeframe: Timeframe, isCrypto: boolean): boolean {
  if (!isCrypto && isWeekendGoldClosed()) return true;
  const nowSec = Math.floor(Date.now() / 1000);
  return nowSec >= lastBarTimeSec + getTimeframeSeconds(timeframe);
}

/**
 * Computes honest data classification: never labels closed-market, daily/weekly, or delayed ticks as live.
 */
function classifyFreshness(
  timeframe: Timeframe,
  obsUnixSec: number,
  delayedByMinutes: number | undefined,
  supportsRealTime: boolean
): DataAttribution['dataType'] {
  if (timeframe === '1D' || timeframe === '1W') return 'historical';
  const ageSec = Math.max(0, Math.floor(Date.now() / 1000) - obsUnixSec);
  if (ageSec > 1800) return 'historical';
  if (!supportsRealTime || (delayedByMinutes ?? 15) > 0 || ageSec > 180) return 'delayed';
  return 'live';
}

function computeDailyPreviousClose(bars: OhlcBar[], timeframe: Timeframe, fallbackPrevClose: number | undefined): number | null {
  if (bars.length === 0) return null;
  if (timeframe === '1D' || timeframe === '1W') {
    return bars.length > 1 ? bars[bars.length - 2].close : bars[0].open;
  }
  const latestDate = new Date(bars[bars.length - 1].time * 1000).toISOString().slice(0, 10);
  for (let i = bars.length - 1; i >= 0; i -= 1) {
    const d = new Date(bars[i].time * 1000).toISOString().slice(0, 10);
    if (d !== latestDate) {
      return bars[i].close;
    }
  }
  return typeof fallbackPrevClose === 'number' && Number.isFinite(fallbackPrevClose)
    ? fallbackPrevClose
    : bars[0].open;
}

function computeLatestSessionRange(bars: OhlcBar[]): { high: number | null; low: number | null; label: string } {
  if (bars.length === 0) return { high: null, low: null, label: 'Unavailable' };
  const latestDate = new Date(bars[bars.length - 1].time * 1000).toISOString().slice(0, 10);
  const sameDay = bars.filter((b) => new Date(b.time * 1000).toISOString().slice(0, 10) === latestDate);
  const target = sameDay.length > 0 ? sameDay : [bars[bars.length - 1]];
  return {
    high: Math.max(...target.map((b) => b.high)),
    low: Math.min(...target.map((b) => b.low)),
    label: `${latestDate} UTC`,
  };
}

interface YahooChartJson {
  chart?: {
    result?: Array<{
      meta?: {
        symbol?: string;
        shortName?: string;
        longName?: string;
        currency?: string;
        exchangeName?: string;
        timezone?: string;
        exchangeTimezoneName?: string;
        regularMarketPrice?: number;
        chartPreviousClose?: number;
        previousClose?: number;
        regularMarketTime?: number;
        exchangeDataDelayedBy?: number;
      };
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          open?: Array<number | null>;
          high?: Array<number | null>;
          low?: Array<number | null>;
          close?: Array<number | null>;
          volume?: Array<number | null>;
        }>;
      };
    }>;
    error?: { code?: string; description?: string } | null;
  };
}

/**
 * Fetches Spot OTC XAU/USD Bid/Ask/Mid from Swissquote Public BBO Quotes, with Gold-API fallback.
 * Never returns COMEX futures (GC=F) or ETF (GLD) disguised as Spot XAU/USD.
 */
export async function fetchSpotGoldQuote(forceRefresh = false): Promise<SpotQuoteSnapshot> {
  const cacheKey = 'spot:xauusd';
  if (!forceRefresh) {
    const cached = getCached<SpotQuoteSnapshot>(cacheKey);
    if (cached) {
      return { ...cached, attribution: { ...cached.attribution, cached: true } };
    }
  }

  const nowIso = new Date().toISOString();

  // 1. Swissquote Public BBO Quote Feed
  try {
    const resp = await fetchWithTimeout(
      'https://forex-data-feed.swissquote.com/public-quotes/bboquotes/instrument/XAU/USD',
      { headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' } },
      7000
    );
    if (resp.ok) {
      const json = (await resp.json()) as Array<{
        ts?: number;
        spreadProfilePrices?: Array<{ spreadProfile?: string; bid?: number; ask?: number }>;
      }>;
      const first = Array.isArray(json) ? json[0] : null;
      const priceRow =
        first?.spreadProfilePrices?.find((p) => p.spreadProfile === 'prime') ?? first?.spreadProfilePrices?.[0];
      if (
        priceRow &&
        typeof priceRow.bid === 'number' &&
        typeof priceRow.ask === 'number' &&
        Number.isFinite(priceRow.bid) &&
        Number.isFinite(priceRow.ask) &&
        priceRow.bid > 0 &&
        priceRow.ask >= priceRow.bid
      ) {
        const mid = (priceRow.bid + priceRow.ask) / 2;
        const spread = priceRow.ask - priceRow.bid;
        const tsMs = typeof first?.ts === 'number' && Number.isFinite(first.ts) ? first.ts : Date.now();
        const obsIso = new Date(tsMs).toISOString();
        const ageSec = Math.max(0, Math.floor((Date.now() - tsMs) / 1000));
        const dataType: DataAttribution['dataType'] = isWeekendGoldClosed()
          ? 'historical'
          : ageSec <= 180
            ? 'live'
            : ageSec <= 1800
              ? 'delayed'
              : 'historical';

        const snap: SpotQuoteSnapshot = {
          symbol: 'XAUUSD',
          name: 'Spot Gold (XAU/USD OTC)',
          bid: priceRow.bid,
          ask: priceRow.ask,
          mid,
          spread,
          currency: 'USD',
          attribution: {
            available: true,
            dataType,
            sourceName: 'Swissquote Public BBO Quote Feed',
            sourceUrl: 'https://forex-data-feed.swissquote.com/public-quotes/bboquotes/instrument/XAU/USD',
            instrumentLabel: 'Spot OTC XAU/USD',
            fetchedAt: nowIso,
            observationTimestamp: obsIso,
            timezone: 'UTC',
            updateFrequency: 'Real-time BBO during active FX hours (snapshot cached 20s)',
            knownLimitations: 'Provides OTC Spot BBO bid/ask snapshot only; does not provide historical OHLC candles.',
            delayNote:
              dataType === 'live'
                ? 'Live OTC spot quote'
                : dataType === 'delayed'
                  ? `Snapshot age ~${Math.round(ageSec / 60)} min`
                  : 'Market closed / last Friday OTC closing quote',
            cached: false,
          },
        };
        setCached(cacheKey, snap, 20_000);
        return snap;
      }
    }
  } catch {
    // Fall through to Gold-API
  }

  // 2. Fallback: Gold-API Spot Price
  try {
    const resp = await fetchWithTimeout('https://api.gold-api.com/price/XAU', {
      headers: { Accept: 'application/json' },
    });
    if (resp.ok) {
      const json = (await resp.json()) as { price?: number; updatedAt?: string };
      if (typeof json.price === 'number' && Number.isFinite(json.price) && json.price > 0) {
        const parsedMs = json.updatedAt ? Date.parse(json.updatedAt) : NaN;
        const obsIso = Number.isFinite(parsedMs) ? new Date(parsedMs).toISOString() : nowIso;
        const ageSec = Math.max(0, Math.floor((Date.now() - Date.parse(obsIso)) / 1000));
        const closed = isWeekendGoldClosed();
        // Gold-API stamps updatedAt with request wall-clock time even on weekends, so never mark weekend prints live
        const dataType: DataAttribution['dataType'] = closed
          ? 'historical'
          : ageSec <= 180
            ? 'live'
            : ageSec <= 1800
              ? 'delayed'
              : 'historical';
        const snap: SpotQuoteSnapshot = {
          symbol: 'XAUUSD',
          name: 'Spot Gold (XAU/USD)',
          bid: null,
          ask: null,
          mid: json.price,
          spread: null,
          currency: 'USD',
          attribution: {
            available: true,
            dataType,
            sourceName: 'Gold-API Public Spot Feed',
            sourceUrl: 'https://api.gold-api.com/price/XAU',
            instrumentLabel: 'Spot XAU/USD',
            fetchedAt: nowIso,
            observationTimestamp: obsIso,
            timezone: 'UTC',
            updateFrequency: 'Periodic spot snapshot (cached 30s)',
            knownLimitations:
              'Single spot mid-price without bid/ask spread or historical OHLC candles; updatedAt reflects server check time during closed markets.',
            delayNote: closed
              ? 'Weekend market closed / last available spot print'
              : dataType === 'live'
                ? 'Active spot price feed'
                : 'Last available spot print',
            cached: false,
          },
        };
        setCached(cacheKey, snap, 30_000);
        return snap;
      }
    }
  } catch {
    // Unavailable
  }

  return {
    symbol: 'XAUUSD',
    name: 'Spot Gold (XAU/USD OTC)',
    bid: null,
    ask: null,
    mid: null,
    spread: null,
    currency: 'USD',
    attribution: {
      available: false,
      dataType: 'unavailable',
      sourceName: 'Swissquote / Gold-API Spot Feed',
      instrumentLabel: 'Spot OTC XAU/USD',
      fetchedAt: nowIso,
      observationTimestamp: null,
      timezone: 'UTC',
      updateFrequency: 'Real-time during FX hours',
      knownLimitations: 'Upstream spot quote providers unreachable; no spot price fabricated.',
      delayNote: 'Unavailable',
      cached: false,
      error: 'Spot Gold quote feeds unreachable.',
    },
  };
}

async function fetchBinanceCryptoFallback(symbol: string, timeframe: Timeframe): Promise<MarketSeriesResponse | null> {
  const pair = symbol === 'BTC-USD' ? 'BTCUSDT' : symbol === 'ETH-USD' ? 'ETHUSDT' : null;
  if (!pair) return null;
  const intervalMap: Record<Timeframe, string> = {
    '15m': '15m',
    '1H': '1h',
    '4H': '4h',
    '1D': '1d',
    '1W': '1w',
  };
  const interval = intervalMap[timeframe];
  const url = `https://api.binance.com/api/v3/klines?symbol=${pair}&interval=${interval}&limit=350`;
  const resp = await fetchWithTimeout(url, { headers: { Accept: 'application/json' } }, 7000);
  if (!resp.ok) return null;
  const raw = (await resp.json()) as Array<[number, string, string, string, string, string]>;
  if (!Array.isArray(raw) || raw.length === 0) return null;

  const bars: OhlcBar[] = raw
    .map((k) => ({
      time: Math.floor(k[0] / 1000),
      open: Number(k[1]),
      high: Number(k[2]),
      low: Number(k[3]),
      close: Number(k[4]),
      volume: Number(k[5]),
    }))
    .filter((b) => Number.isFinite(b.open) && Number.isFinite(b.close));

  if (bars.length === 0) return null;
  const latest = bars[bars.length - 1];
  const prevClose = computeDailyPreviousClose(bars, timeframe, bars[0].open) ?? latest.close;
  const changeAbs = latest.close - prevClose;
  const changePct = prevClose !== 0 ? (changeAbs / prevClose) * 100 : 0;
  const meta = SUPPORTED_INSTRUMENTS.find((i) => i.symbol === symbol);
  const dataType = classifyFreshness(timeframe, latest.time, 0, true);

  return {
    symbol,
    name: meta?.name ?? symbol,
    instrumentKind: 'crypto',
    currency: 'USD',
    exchangeName: 'Binance Spot',
    timeframe,
    bars,
    latestPrice: latest.close,
    previousClose: prevClose,
    changeAbs,
    changePct,
    sessionRange: computeLatestSessionRange(bars),
    lastBarComplete: isLastBarComplete(latest.time, timeframe, true),
    attribution: {
      available: true,
      dataType,
      sourceName: 'Binance Public Market Data API',
      sourceUrl: 'https://api.binance.com',
      instrumentLabel: `${pair} Spot`,
      fetchedAt: new Date().toISOString(),
      observationTimestamp: new Date(latest.time * 1000).toISOString(),
      timezone: 'UTC',
      updateFrequency: `Candle interval ${timeframe} (cached 60–180s)`,
      knownLimitations: 'USDT-quoted crypto exchange price rather than regulated USD bank settlement.',
      delayNote: 'Public spot exchange klines',
      cached: false,
    },
  };
}

export async function fetchMarketBars(symbol: string, timeframe: Timeframe, forceRefresh = false): Promise<MarketSeriesResponse> {
  const cleanSymbol = symbol.trim().toUpperCase();
  const cacheKey = `market:${cleanSymbol}:${timeframe}`;
  const ttlMs = timeframe === '15m' || timeframe === '1H' ? 60_000 : 180_000;

  if (!forceRefresh) {
    const cached = getCached<MarketSeriesResponse>(cacheKey);
    if (cached) {
      return {
        ...cached,
        attribution: { ...cached.attribution, cached: true },
      };
    }
  }

  const instrument = SUPPORTED_INSTRUMENTS.find((i) => i.symbol === cleanSymbol);
  const querySymbol = instrument?.yahooSymbol ?? cleanSymbol;
  const isXauProxy = cleanSymbol === 'XAUUSD';
  const { interval, range, aggregate4H } = getYahooParams(timeframe);
  const pathSuffix = `/v8/finance/chart/${encodeURIComponent(querySymbol)}?interval=${interval}&range=${range}`;
  const yahooHosts = ['https://query2.finance.yahoo.com', 'https://query1.finance.yahoo.com'];
  const nowIso = new Date().toISOString();

  try {
    const [spotQuote, yahooResp] = await Promise.all([
      isXauProxy ? fetchSpotGoldQuote(forceRefresh) : Promise.resolve(null),
      (async () => {
        let resp: Response | null = null;
        let lastStatus = 0;
        for (const host of yahooHosts) {
          const candidate = await fetchWithTimeout(`${host}${pathSuffix}`, { headers: YAHOO_HEADERS });
          if (candidate.ok) {
            resp = candidate;
            break;
          }
          lastStatus = candidate.status;
        }
        if (!resp) {
          throw new Error(`Upstream HTTP ${lastStatus || 503}`);
        }
        return (await resp.json()) as YahooChartJson;
      })(),
    ]);

    const result = yahooResp.chart?.result?.[0];
    if (!result || !result.timestamp || !result.indicators?.quote?.[0]) {
      const apiErr = yahooResp.chart?.error?.description ?? 'Empty chart payload from upstream provider';
      throw new Error(apiErr);
    }

    const timestamps = result.timestamp;
    const quote = result.indicators.quote[0];
    let bars: OhlcBar[] = [];

    for (let i = 0; i < timestamps.length; i += 1) {
      const o = quote.open?.[i];
      const h = quote.high?.[i];
      const l = quote.low?.[i];
      const c = quote.close?.[i];
      const v = quote.volume?.[i] ?? 0;
      if (
        typeof timestamps[i] === 'number' &&
        typeof o === 'number' &&
        typeof h === 'number' &&
        typeof l === 'number' &&
        typeof c === 'number' &&
        Number.isFinite(o) &&
        Number.isFinite(h) &&
        Number.isFinite(l) &&
        Number.isFinite(c) &&
        o > 0 &&
        h > 0 &&
        l > 0 &&
        c > 0 &&
        h >= l
      ) {
        bars.push({
          time: timestamps[i],
          open: o,
          high: h,
          low: l,
          close: c,
          volume: typeof v === 'number' && Number.isFinite(v) ? v : 0,
        });
      }
    }

    const dedup = new Map<number, OhlcBar>();
    for (const b of bars) dedup.set(b.time, b);
    bars = Array.from(dedup.values()).sort((a, b) => a.time - b.time);

    // Strip Yahoo's trailing duplicate summary bar on 1W (< 5 days apart in same week) and synthetic 0-range intraday ticks
    if (timeframe === '1W' && bars.length >= 2) {
      const last = bars[bars.length - 1];
      const prev = bars[bars.length - 2];
      if (last.time - prev.time < 5 * 86400) {
        prev.high = Math.max(prev.high, last.high);
        prev.low = Math.min(prev.low, last.low);
        prev.close = last.close;
        bars.pop();
      }
    } else if ((timeframe === '15m' || timeframe === '1H') && bars.length >= 2) {
      const last = bars[bars.length - 1];
      const prev = bars[bars.length - 2];
      const stepSec = getTimeframeSeconds(timeframe);
      if (
        last.time - prev.time < stepSec &&
        last.volume === 0 &&
        last.open === last.high &&
        last.high === last.low &&
        last.low === last.close &&
        Math.abs(last.close - prev.close) < 1e-4
      ) {
        bars.pop();
      }
    }

    if (aggregate4H) {
      bars = aggregateBarsTo4H(bars);
    }

    if (bars.length === 0) {
      throw new Error('No valid OHLC bars returned');
    }

    const meta = result.meta ?? {};
    const lastBar = bars[bars.length - 1];
    const proxyPrice = typeof meta.regularMarketPrice === 'number' && meta.regularMarketPrice > 0 ? meta.regularMarketPrice : lastBar.close;
    const latestPrice = isXauProxy && spotQuote?.mid !== null && spotQuote?.mid !== undefined ? spotQuote.mid : proxyPrice;

    // Align daily change baseline on intraday charts with the official 1D prior close
    let dailyRefPrev = computeDailyPreviousClose(bars, timeframe, meta.chartPreviousClose ?? meta.previousClose);
    if (timeframe === '15m' || timeframe === '1H' || timeframe === '4H') {
      try {
        const dailySeries = await fetchMarketBars(cleanSymbol, '1D', false);
        if (dailySeries.attribution.available && dailySeries.bars.length >= 2) {
          const lastDailyDate = new Date(dailySeries.bars[dailySeries.bars.length - 1].time * 1000).toISOString().slice(0, 10);
          const lastIntradayDate = new Date(lastBar.time * 1000).toISOString().slice(0, 10);
          dailyRefPrev =
            lastDailyDate === lastIntradayDate
              ? dailySeries.bars[dailySeries.bars.length - 2].close
              : dailySeries.bars[dailySeries.bars.length - 1].close;
        }
      } catch {
        // Keep intraday date-rollover fallback if 1D lookup fails
      }
    }
    const prevClose = dailyRefPrev ?? lastBar.open;
    const changeBasePrice = proxyPrice; // Keep % change apple-to-apple against prior GC=F daily close if XAUUSD OHLC uses GC=F
    const changeAbs = changeBasePrice - prevClose;
    const changePct = prevClose !== 0 ? (changeAbs / prevClose) * 100 : 0;

    const obsUnix = meta.regularMarketTime ?? lastBar.time;
    const delayedBy = typeof meta.exchangeDataDelayedBy === 'number' ? meta.exchangeDataDelayedBy : 15;
    const dataType = isXauProxy && spotQuote?.attribution.available
      ? spotQuote.attribution.dataType
      : classifyFreshness(timeframe, obsUnix, delayedBy, false);

    const obsIso =
      isXauProxy && spotQuote?.attribution.observationTimestamp
        ? spotQuote.attribution.observationTimestamp
        : new Date(obsUnix * 1000).toISOString();

    const tz = meta.exchangeTimezoneName ?? meta.timezone ?? 'America/New_York';
    const lastBarComplete = isLastBarComplete(lastBar.time, timeframe, instrument?.instrumentKind === 'crypto');

    const response: MarketSeriesResponse = {
      symbol: cleanSymbol,
      name: isXauProxy
        ? 'Spot Gold (XAU/USD Quote · GC=F OHLC Proxy)'
        : instrument?.name ?? meta.longName ?? meta.shortName ?? cleanSymbol,
      instrumentKind: instrument?.instrumentKind ?? 'etf',
      currency: meta.currency ?? instrument?.currency ?? 'USD',
      exchangeName: isXauProxy
        ? `${spotQuote?.attribution.sourceName ?? 'Spot OTC'} / ${meta.exchangeName ?? 'COMEX'} Proxy`
        : meta.exchangeName ?? 'Public Exchange Feed',
      timeframe,
      bars,
      latestPrice,
      previousClose: prevClose,
      changeAbs,
      changePct,
      sessionRange: computeLatestSessionRange(bars),
      lastBarComplete,
      attribution: {
        available: true,
        dataType,
        sourceName: isXauProxy
          ? `${spotQuote?.attribution.available ? spotQuote.attribution.sourceName : 'Spot Unavailable'} + Yahoo Finance (${querySymbol}) OHLC`
          : 'Yahoo Finance Chart API',
        sourceUrl: isXauProxy
          ? 'https://forex-data-feed.swissquote.com/public-quotes/bboquotes/instrument/XAU/USD'
          : `https://finance.yahoo.com/quote/${encodeURIComponent(querySymbol)}`,
        instrumentLabel: isXauProxy ? 'XAU/USD Spot Quote + GC=F COMEX Futures OHLC Proxy' : `${cleanSymbol} (${meta.exchangeName ?? 'Public'})`,
        fetchedAt: nowIso,
        observationTimestamp: obsIso,
        timezone: `${tz} (Normalized to UTC)`,
        updateFrequency:
          timeframe === '1D' || timeframe === '1W'
            ? 'Daily / Weekly EOD bars (cached 3m)'
            : `Intraday ${timeframe} bars (cached 60s)`,
        knownLimitations: isXauProxy
          ? 'Spot XAU/USD quote comes from Swissquote OTC BBO; multi-timeframe OHLC candles use COMEX Gold Futures (GC=F) proxy (~10–15 min exchange delay / basis difference vs spot) because free public feeds lack historical spot XAU/USD candles.'
          : delayedBy > 0
            ? `Public exchange data delayed by ~${delayedBy} min; weekend/after-hours reflects last session close.`
            : 'Public market feed; after-hours reflects last regular session close.',
        delayNote:
          dataType === 'historical'
            ? 'Historical or closed-session print'
            : dataType === 'delayed'
              ? `Delayed (~${delayedBy}m exchange / proxy bars)`
              : 'Active OTC quote',
        cached: false,
      },
    };

    setCached(cacheKey, response, ttlMs);
    return response;
  } catch (err) {
    if (cleanSymbol === 'BTC-USD' || cleanSymbol === 'ETH-USD') {
      try {
        const fallback = await fetchBinanceCryptoFallback(cleanSymbol, timeframe);
        if (fallback) {
          setCached(cacheKey, fallback, ttlMs);
          return fallback;
        }
      } catch {
        // Ignore fallback error
      }
    }

    const message = err instanceof Error ? err.message : 'Market data provider unavailable';
    return {
      symbol: cleanSymbol,
      name: instrument?.name ?? cleanSymbol,
      instrumentKind: instrument?.instrumentKind ?? 'etf',
      currency: instrument?.currency ?? 'USD',
      exchangeName: 'Unavailable',
      timeframe,
      bars: [],
      latestPrice: null,
      previousClose: null,
      changeAbs: null,
      changePct: null,
      sessionRange: { high: null, low: null, label: 'Unavailable' },
      attribution: {
        available: false,
        dataType: 'unavailable',
        sourceName: 'Yahoo Finance / Spot Quote Adapter',
        instrumentLabel: cleanSymbol,
        fetchedAt: nowIso,
        observationTimestamp: null,
        timezone: 'UTC',
        updateFrequency: 'On request',
        knownLimitations: 'Upstream market provider unreachable or rate-limited; no prices fabricated.',
        delayNote: 'Unavailable',
        cached: false,
        error: message,
      },
    };
  }
}

export async function fetchWatchlistQuotes(forceRefresh = false): Promise<WatchlistItem[]> {
  const cacheKey = 'watchlist:all';
  if (!forceRefresh) {
    const cached = getCached<WatchlistItem[]>(cacheKey);
    if (cached) {
      return cached.map((item) => ({
        ...item,
        attribution: { ...item.attribution, cached: true },
      }));
    }
  }

  const results: WatchlistItem[] = [];
  const batchSize = 4;
  for (let i = 0; i < SUPPORTED_INSTRUMENTS.length; i += batchSize) {
    const batch = SUPPORTED_INSTRUMENTS.slice(i, i + batchSize);
    const batchItems = await Promise.all(
      batch.map(async (inst): Promise<WatchlistItem> => {
        const series = await fetchMarketBars(inst.symbol, '1D', forceRefresh);
        const tail = series.bars.slice(-24).map((b) => b.close);
        return {
          symbol: inst.symbol,
          name: inst.name,
          group: inst.group,
          category: inst.category,
          instrumentKind: inst.instrumentKind,
          price: series.latestPrice,
          previousClose: series.previousClose,
          changePct: series.changePct,
          sparkline: tail,
          attribution: series.attribution,
        };
      })
    );
    results.push(...batchItems);
  }

  setCached(cacheKey, results, 60_000);
  return results;
}

interface FredObs {
  date: string;
  value: number;
}

async function fetchFredSeries(seriesId: string): Promise<{
  observations: FredObs[];
  sourceName: string;
  sourceUrl: string;
  error?: string;
}> {
  const cacheKey = `fred:${seriesId}`;
  const cached = getCached<{ observations: FredObs[]; sourceName: string; sourceUrl: string }>(cacheKey);
  if (cached) return cached;

  const fredKey = process.env.FRED_API_KEY?.trim();
  const sourceUrl = `https://fred.stlouisfed.org/series/${seriesId}`;

  if (fredKey) {
    try {
      const url = `https://api.stlouisfed.org/fred/series/observations?series_id=${encodeURIComponent(seriesId)}&api_key=${encodeURIComponent(fredKey)}&file_type=json&sort_order=desc&limit=36`;
      const resp = await fetchWithTimeout(url);
      if (resp.ok) {
        const json = (await resp.json()) as { observations?: Array<{ date: string; value: string }> };
        const parsed = (json.observations ?? [])
          .map((o) => ({ date: o.date, value: Number(o.value) }))
          .filter((o) => Number.isFinite(o.value))
          .reverse();
        if (parsed.length > 0) {
          const res = { observations: parsed, sourceName: 'FRED Official JSON API (St. Louis Fed)', sourceUrl };
          setCached(cacheKey, res, 3600_000);
          return res;
        }
      }
    } catch {
      // Fall through to public FRED CSV endpoint
    }
  }

  try {
    const csvUrl = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${encodeURIComponent(seriesId)}`;
    const resp = await fetchWithTimeout(csvUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 QuantResearchTerminal/1.0', Accept: 'text/csv' },
    });
    if (!resp.ok) {
      throw new Error(`FRED HTTP ${resp.status}`);
    }
    const text = await resp.text();
    const lines = text.trim().split(/\r?\n/);
    const observations: FredObs[] = [];
    for (let i = 1; i < lines.length; i += 1) {
      const [date, rawVal] = lines[i].split(',');
      const trimmedVal = (rawVal ?? '').trim();
      const val = Number(trimmedVal);
      if (date && trimmedVal !== '' && trimmedVal !== '.' && Number.isFinite(val)) {
        observations.push({ date, value: val });
      }
    }
    if (observations.length === 0) {
      throw new Error('No numeric observations in FRED CSV');
    }
    const sliced = observations.slice(-60);
    const res = { observations: sliced, sourceName: 'FRED Public Series (Federal Reserve Bank of St. Louis)', sourceUrl };
    setCached(cacheKey, res, 3600_000);
    return res;
  } catch (err) {
    return {
      observations: [],
      sourceName: 'FRED (Federal Reserve Bank of St. Louis)',
      sourceUrl,
      error: err instanceof Error ? err.message : 'FRED endpoint unavailable',
    };
  }
}

function buildUnavailableFactor(
  id: string,
  name: string,
  category: MacroFactor['category'],
  unit: string,
  historicalContext: string,
  goldImpactExplanation: string,
  sourceName: string,
  updateFrequency: string,
  error: string
): MacroFactor {
  return {
    id,
    name,
    category,
    unit,
    latestValue: null,
    latestDisplay: 'Unavailable',
    previousValue: null,
    previousDisplay: 'Unavailable',
    changeDisplay: 'N/A',
    latestDate: null,
    previousDate: null,
    historicalContext,
    goldImpactExplanation,
    goldBiasSignal: 'Neutral',
    attribution: {
      available: false,
      dataType: 'unavailable',
      sourceName,
      instrumentLabel: id,
      fetchedAt: new Date().toISOString(),
      observationTimestamp: null,
      timezone: 'America/New_York',
      updateFrequency,
      knownLimitations: 'Upstream official series unreachable; no value fabricated.',
      delayNote: 'Unavailable',
      cached: false,
      error,
    },
  };
}

function computeYoYSeries(obs: FredObs[]): {
  latest: FredObs;
  previous: FredObs;
  skippedLatestDate?: string;
} | null {
  if (obs.length < 13) return null;
  const byDate = new Map(obs.map((o) => [o.date, o.value]));
  const validYoY: FredObs[] = [];

  for (const cur of obs) {
    const [yStr, mStr, dStr] = cur.date.split('-');
    const year = Number(yStr);
    if (!Number.isFinite(year) || !mStr || !dStr) continue;
    const priorYearDate = `${year - 1}-${mStr}-${dStr}`;
    const baseVal = byDate.get(priorYearDate);
    if (baseVal !== undefined && baseVal !== 0) {
      validYoY.push({
        date: cur.date,
        value: ((cur.value - baseVal) / baseVal) * 100,
      });
    }
  }

  if (validYoY.length < 2) return null;
  const latest = validYoY[validYoY.length - 1];
  const previous = validYoY[validYoY.length - 2];
  const rawLatestDate = obs[obs.length - 1]?.date;
  const skippedLatestDate = rawLatestDate && rawLatestDate !== latest.date ? rawLatestDate : undefined;

  return { latest, previous, skippedLatestDate };
}

/**
 * Fetches official CFTC Disaggregated Futures-Only Commitments of Traders for COMEX Gold (#088691).
 */
async function fetchCftcGoldCot(): Promise<CftcCotSnapshot> {
  const cacheKey = 'cftc:gold';
  const cached = getCached<CftcCotSnapshot>(cacheKey);
  if (cached) return cached;

  const nowIso = new Date().toISOString();
  const url =
    'https://publicreporting.cftc.gov/resource/72hh-3qpy.json?cftc_contract_market_code=088691&$limit=2&$order=report_date_as_yyyy_mm_dd%20DESC';
  try {
    const resp = await fetchWithTimeout(url, { headers: { Accept: 'application/json' } }, 8000);
    if (!resp.ok) throw new Error(`CFTC HTTP ${resp.status}`);
    const rows = (await resp.json()) as Array<Record<string, string>>;
    if (!Array.isArray(rows) || rows.length === 0) throw new Error('No CFTC Gold COT records returned');
    const latest = rows[0];
    const prev = rows[1];

    const oi = Number(latest.open_interest_all);
    const mmLong = Number(latest.m_money_positions_long_all);
    const mmShort = Number(latest.m_money_positions_short_all);
    const mmNet = Number.isFinite(mmLong) && Number.isFinite(mmShort) ? mmLong - mmShort : null;

    const prevMmLong = prev ? Number(prev.m_money_positions_long_all) : NaN;
    const prevMmShort = prev ? Number(prev.m_money_positions_short_all) : NaN;
    const prevMmNet = Number.isFinite(prevMmLong) && Number.isFinite(prevMmShort) ? prevMmLong - prevMmShort : null;

    const prodLong = Number(latest.prod_merc_positions_long ?? latest.prod_merc_positions_long_all);
    const prodShort = Number(latest.prod_merc_positions_short ?? latest.prod_merc_positions_short_all);
    const prodNet = Number.isFinite(prodLong) && Number.isFinite(prodShort) ? prodLong - prodShort : null;

    const reportDate = latest.report_date_as_yyyy_mm_dd?.slice(0, 10) ?? null;

    const snapshot: CftcCotSnapshot = {
      available: true,
      reportDate,
      contractName: latest.market_and_exchange_names ?? 'GOLD - COMMODITY EXCHANGE INC.',
      openInterest: Number.isFinite(oi) ? oi : null,
      managedMoneyLong: Number.isFinite(mmLong) ? mmLong : null,
      managedMoneyShort: Number.isFinite(mmShort) ? mmShort : null,
      managedMoneyNet: mmNet,
      managedMoneyNetChange: mmNet !== null && prevMmNet !== null ? mmNet - prevMmNet : null,
      producerNet: prodNet,
      attribution: {
        available: true,
        dataType: 'historical',
        sourceName: 'CFTC Public Reporting API (Disaggregated COT)',
        sourceUrl: 'https://publicreporting.cftc.gov/resource/72hh-3qpy.json',
        instrumentLabel: 'COMEX Gold Futures (#088691)',
        fetchedAt: nowIso,
        observationTimestamp: reportDate,
        timezone: 'America/New_York',
        updateFrequency: 'Weekly (Fridays 15:30 ET as of Tuesday close)',
        knownLimitations: '3-business-day reporting lag; covers COMEX futures only (excludes OTC LBMA/spot flow).',
        delayNote: 'Weekly Tuesday cutoff released Fridays',
        cached: false,
      },
    };
    setCached(cacheKey, snapshot, 3600_000);
    return snapshot;
  } catch (err) {
    return {
      available: false,
      reportDate: null,
      contractName: 'COMEX Gold Futures (#088691)',
      openInterest: null,
      managedMoneyLong: null,
      managedMoneyShort: null,
      managedMoneyNet: null,
      managedMoneyNetChange: null,
      producerNet: null,
      attribution: {
        available: false,
        dataType: 'unavailable',
        sourceName: 'CFTC Public Reporting API',
        sourceUrl: 'https://publicreporting.cftc.gov',
        instrumentLabel: 'COMEX Gold Futures (#088691)',
        fetchedAt: nowIso,
        observationTimestamp: null,
        timezone: 'America/New_York',
        updateFrequency: 'Weekly',
        knownLimitations: 'CFTC COT feed unreachable; positioning not fabricated.',
        delayNote: 'Unavailable',
        cached: false,
        error: err instanceof Error ? err.message : 'CFTC feed error',
      },
    };
  }
}

function stripCdataAndEntities(raw: string): string {
  return raw
    .replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, '$1')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .trim();
}

async function fetchFedPressReleases(): Promise<NewsItem[]> {
  try {
    const resp = await fetchWithTimeout('https://www.federalreserve.gov/feeds/press_monetary.xml', {
      headers: { 'User-Agent': 'Mozilla/5.0 QuantResearchTerminal/1.0' },
    });
    if (!resp.ok) return [];
    const xml = await resp.text();
    const items: NewsItem[] = [];
    const itemMatches = xml.matchAll(/<item>([\s\S]*?)<\/item>/g);
    let idx = 0;
    for (const m of itemMatches) {
      if (idx >= 5) break;
      const block = m[1];
      const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/);
      const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/);
      const pubDateMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/);
      const cleanTitle = stripCdataAndEntities(titleMatch?.[1] ?? '');
      const cleanLink = stripCdataAndEntities(linkMatch?.[1] ?? '');
      const rawDate = stripCdataAndEntities(pubDateMatch?.[1] ?? '');
      const parsedMs = rawDate ? Date.parse(rawDate) : NaN;
      const cleanDate = Number.isFinite(parsedMs) ? new Date(parsedMs).toISOString() : new Date().toISOString();
      if (cleanTitle && cleanLink) {
        items.push({
          id: `fed-rss-${idx}`,
          title: cleanTitle,
          publisher: 'Board of Governors of the Federal Reserve System',
          publishedAt: cleanDate,
          url: cleanLink,
          category: 'Federal Reserve',
          sourceName: 'Federal Reserve Monetary RSS',
        });
        idx += 1;
      }
    }
    return items;
  } catch {
    return [];
  }
}

async function fetchGoldAndMacroNews(): Promise<NewsItem[]> {
  try {
    const queries = ['GC=F', 'gold', 'TLT'];
    const responses = await Promise.all(
      queries.map(async (q) => {
        try {
          const url = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=0&newsCount=6`;
          const resp = await fetchWithTimeout(url, { headers: YAHOO_HEADERS });
          if (!resp.ok) return [];
          const json = (await resp.json()) as {
            news?: Array<{
              uuid?: string;
              title?: string;
              publisher?: string;
              link?: string;
              providerPublishTime?: number;
            }>;
          };
          return json.news ?? [];
        } catch {
          return [];
        }
      })
    );

    const seen = new Set<string>();
    const combined: NewsItem[] = [];
    let idx = 0;
    for (const batch of responses) {
      for (const n of batch) {
        if (!n.title || !n.link) continue;
        const key = n.uuid ?? n.title;
        if (seen.has(key)) continue;
        seen.add(key);
        const lower = n.title.toLowerCase();
        const category: NewsItem['category'] =
          lower.includes('gold') || lower.includes('bullion') || lower.includes('xau') || lower.includes('central bank')
            ? 'Gold Catalysts'
            : lower.includes('fed') || lower.includes('powell') || lower.includes('fomc') || lower.includes('rate') || lower.includes('yield') || lower.includes('treasury')
              ? 'Federal Reserve'
              : lower.includes('war') || lower.includes('tariff') || lower.includes('sanction') || lower.includes('middle east') || lower.includes('china') || lower.includes('geopolit')
                ? 'Geopolitics'
                : 'Macro & Markets';
        combined.push({
          id: n.uuid ?? `yf-news-${idx}`,
          title: n.title,
          publisher: n.publisher ?? 'Yahoo Finance Feed',
          publishedAt: n.providerPublishTime ? new Date(n.providerPublishTime * 1000).toISOString() : new Date().toISOString(),
          url: n.link,
          category,
          sourceName: 'Yahoo Finance News API',
        });
        idx += 1;
        if (combined.length >= 12) break;
      }
      if (combined.length >= 12) break;
    }
    return combined;
  } catch {
    return [];
  }
}

async function fetchEconomicCalendar(): Promise<{
  events: EconomicCalendarEvent[];
  note: string;
  attribution: DataAttribution;
}> {
  const nowIso = new Date().toISOString();

  // 1. FairEconomy Weekly Public Calendar JSON (includes UTC-offset ISO timestamps, consensus forecasts, previous, actual)
  try {
    const resp = await fetchWithTimeout('https://nfs.faireconomy.media/ff_calendar_thisweek.json', {
      headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
    });
    if (resp.ok) {
      const raw = (await resp.json()) as Array<{
        title?: string;
        country?: string;
        date?: string;
        impact?: string;
        forecast?: string;
        previous?: string;
        actual?: string;
      }>;
      if (Array.isArray(raw) && raw.length > 0) {
        const filtered = raw
          .filter((e) => e.title && e.date && (e.country === 'USD' || e.impact === 'High'))
          .sort((a, b) => Date.parse(a.date ?? '') - Date.parse(b.date ?? ''))
          .slice(0, 24)
          .map((e, idx): EconomicCalendarEvent => {
            const impRaw = (e.impact ?? '').toLowerCase();
            const impact: EconomicCalendarEvent['impact'] =
              impRaw === 'high' ? 'High' : impRaw === 'medium' ? 'Medium' : 'Low';
            const consensusStr = (e.forecast ?? '').trim();
            return {
              id: `cal-${idx}-${e.date}`,
              isoTime: e.date ?? nowIso,
              country: e.country ?? 'USD',
              event: e.title ?? '',
              actual: (e.actual ?? '').trim() || 'Pending',
              consensus: consensusStr || 'N/A',
              previous: (e.previous ?? '').trim() || 'N/A',
              impact,
              source: 'FairEconomy / ForexFactory Weekly Calendar',
              consensusAvailable: Boolean(consensusStr),
            };
          });

        return {
          events: filtered,
          note: 'Current-week USD & high-impact macro release schedule with UTC and local timezone conversion. Consensus figures reflect surveyed estimates published by FairEconomy.',
          attribution: {
            available: true,
            dataType: 'delayed',
            sourceName: 'FairEconomy Weekly Economic Calendar',
            sourceUrl: 'https://nfs.faireconomy.media/ff_calendar_thisweek.json',
            instrumentLabel: 'USD & High-Impact Macro Releases',
            fetchedAt: nowIso,
            observationTimestamp: nowIso,
            timezone: 'ISO-8601 (Converted to UTC & User Local)',
            updateFrequency: 'Hourly / on release window',
            knownLimitations: 'Covers current calendar week only; actual prints may trail official BLS/BEA release wire by several minutes.',
            delayNote: 'Weekly schedule & consensus feed',
            cached: false,
          },
        };
      }
    }
  } catch {
    // Fall through to FRED Official Releases Dates if key is configured
  }

  // 2. Fallback: FRED Official Release Dates (no fabricated consensus)
  const fredKey = process.env.FRED_API_KEY?.trim();
  if (fredKey) {
    try {
      const url = `https://api.stlouisfed.org/fred/releases/dates?api_key=${encodeURIComponent(fredKey)}&file_type=json&limit=20&include_release_dates_with_no_data=true`;
      const resp = await fetchWithTimeout(url);
      if (resp.ok) {
        const json = (await resp.json()) as {
          release_dates?: Array<{ release_id: number; release_name: string; date: string }>;
        };
        const events = (json.release_dates ?? []).slice(0, 15).map((r, idx): EconomicCalendarEvent => ({
          id: `fred-rel-${r.release_id}-${idx}`,
          isoTime: `${r.date}T13:30:00Z`,
          country: 'US',
          event: r.release_name,
          actual: 'Check FRED',
          consensus: 'Not provided by FRED',
          previous: 'N/A',
          impact: 'Medium',
          source: 'FRED Official Release Schedule',
          consensusAvailable: false,
        }));
        return {
          events,
          note: 'Official US release dates via St. Louis Fed FRED API. FRED does not publish private economist consensus forecasts.',
          attribution: {
            available: true,
            dataType: 'historical',
            sourceName: 'FRED Official Release Dates API',
            sourceUrl: 'https://fred.stlouisfed.org/releases',
            instrumentLabel: 'US Official Statistical Releases',
            fetchedAt: nowIso,
            observationTimestamp: nowIso,
            timezone: 'America/New_York / UTC',
            updateFrequency: 'Daily',
            knownLimitations: 'Does not contain consensus forecasts or live surprise actuals.',
            delayNote: 'Official statistical release schedule',
            cached: false,
          },
        };
      }
    } catch {
      // Unavailable
    }
  }

  return {
    events: [],
    note: 'Economic calendar feed currently unavailable; no consensus forecasts or release times fabricated.',
    attribution: {
      available: false,
      dataType: 'unavailable',
      sourceName: 'Economic Calendar Adapter',
      instrumentLabel: 'Macro Release Schedule',
      fetchedAt: nowIso,
      observationTimestamp: null,
      timezone: 'UTC',
      updateFrequency: 'Hourly',
      knownLimitations: 'Calendar endpoints unreachable.',
      delayNote: 'Unavailable',
      cached: false,
      error: 'Unable to fetch economic calendar feed.',
    },
  };
}

function computeFundamentalBias(factors: MacroFactor[], cftc: CftcCotSnapshot, news: NewsItem[]): FundamentalBiasSummary {
  const supporting: string[] = [];
  const conflicting: string[] = [];
  const breakdown: FundamentalBiasSummary['factorBreakdown'] = [];

  let bullWeight = 0;
  let bearWeight = 0;

  for (const f of factors) {
    if (!f.attribution.available) {
      conflicting.push(`${f.name} is currently unavailable, reducing conviction on that channel.`);
      breakdown.push({ factor: f.name, signal: 'Neutral', detail: 'Data unavailable' });
      continue;
    }
    if (f.goldBiasSignal === 'Bullish') {
      bullWeight += f.id === 'tips_real_yield' || f.id === 'dxy' ? 2 : 1;
      supporting.push(`${f.name} (${f.latestDisplay}, ${f.changeDisplay}) leans supportive for Gold.`);
    } else if (f.goldBiasSignal === 'Bearish') {
      bearWeight += f.id === 'tips_real_yield' || f.id === 'dxy' ? 2 : 1;
      conflicting.push(`${f.name} (${f.latestDisplay}, ${f.changeDisplay}) acts as a headwind for Gold.`);
    }
    breakdown.push({
      factor: f.name,
      signal: f.goldBiasSignal,
      detail: `${f.latestDisplay} (${f.changeDisplay} as of ${f.latestDate ?? 'latest'})`,
    });
  }

  if (cftc.available && cftc.managedMoneyNet !== null) {
    const chg = cftc.managedMoneyNetChange ?? 0;
    const signal: 'Bullish' | 'Bearish' | 'Neutral' = chg > 2000 ? 'Bullish' : chg < -2000 ? 'Bearish' : 'Neutral';
    if (signal === 'Bullish') {
      bullWeight += 1;
      supporting.push(
        `CFTC Managed Money Net Long increased by +${chg.toLocaleString()} contracts to ${cftc.managedMoneyNet.toLocaleString()} (as of ${cftc.reportDate}).`
      );
    } else if (signal === 'Bearish') {
      bearWeight += 1;
      conflicting.push(
        `CFTC Managed Money Net Long contracted by ${chg.toLocaleString()} contracts to ${cftc.managedMoneyNet.toLocaleString()} (as of ${cftc.reportDate}).`
      );
    }
    breakdown.push({
      factor: 'CFTC Managed Money Positioning',
      signal,
      detail: `Net ${cftc.managedMoneyNet.toLocaleString()} (${chg >= 0 ? '+' : ''}${chg.toLocaleString()} w/w)`,
    });
  }

  const geoCount = news.filter((n) => n.category === 'Geopolitics').length;
  if (geoCount > 0) {
    supporting.push(`${geoCount} active geopolitical headline(s) present in news flow, which can amplify safe-haven bids.`);
  }

  let bias: FundamentalBiasSummary['bias'] = 'Neutral';
  if (bullWeight >= 3 && bearWeight >= 3) {
    bias = 'Mixed';
  } else if (bullWeight - bearWeight >= 2) {
    bias = 'Bullish';
  } else if (bearWeight - bullWeight >= 2) {
    bias = 'Bearish';
  } else if (bullWeight > 0 && bearWeight > 0) {
    bias = 'Mixed';
  }

  // Ensure both evidence lists remain balanced and transparent
  if (bias === 'Bearish' && supporting.length === 0) {
    supporting.push('No major macro series currently flags a net bullish tailwind.');
  }
  if (bias === 'Bullish' && conflicting.length === 0) {
    conflicting.push('Macro data prints carry reporting lags (monthly CPI/NFP, T+1 Treasury/TIPS) and can reprice rapidly on surprise releases.');
  }

  const rationale =
    bias === 'Bullish'
      ? `Observed real yields, USD direction, and policy-rate pricing lean net supportive (${bullWeight} bullish weight vs ${bearWeight} bearish weight).`
      : bias === 'Bearish'
        ? `Firm USD and/or elevated real and nominal yields outweigh supportive catalysts (${bearWeight} bearish weight vs ${bullWeight} bullish weight).`
        : bias === 'Mixed'
          ? `Macro drivers are cross-cutting (${bullWeight} bullish vs ${bearWeight} bearish weight), with yield/USD pressure competing against inflation, labor, or safe-haven catalysts.`
          : 'Retrieved macro indicators show balanced or muted changes without a clear directional tilt.';

  return {
    bias,
    rationale,
    supportingEvidence: supporting,
    conflictingEvidence: conflicting,
    factorBreakdown: breakdown,
  };
}

export async function fetchFundamentals(forceRefresh = false): Promise<FundamentalsResponse> {
  const cacheKey = 'fundamentals:gold:v2';
  if (!forceRefresh) {
    const cached = getCached<FundamentalsResponse>(cacheKey);
    if (cached) return cached;
  }

  const [
    spotGold,
    futuresGoldSeries,
    gldSeries,
    dxyMarket,
    vixMarket,
    effrRes,
    dfii10Res,
    t10yieRes,
    dgs10Res,
    dgs2Res,
    t10y2yRes,
    cpiRes,
    pceRes,
    ppiRes,
    nfpRes,
    unrateRes,
    cftcCot,
    fedNews,
    yahooNews,
    calendarRes,
  ] = await Promise.all([
    fetchSpotGoldQuote(forceRefresh),
    fetchMarketBars('GC=F', '1D', forceRefresh),
    fetchMarketBars('GLD', '1D', forceRefresh),
    fetchMarketBars('DX-Y.NYB', '1D', forceRefresh),
    fetchMarketBars('^VIX', '1D', forceRefresh),
    fetchFredSeries('EFFR'),
    fetchFredSeries('DFII10'),
    fetchFredSeries('T10YIE'),
    fetchFredSeries('DGS10'),
    fetchFredSeries('DGS2'),
    fetchFredSeries('T10Y2Y'),
    fetchFredSeries('CPIAUCSL'),
    fetchFredSeries('PCEPI'),
    fetchFredSeries('PPIACO'),
    fetchFredSeries('PAYEMS'),
    fetchFredSeries('UNRATE'),
    fetchCftcGoldCot(),
    fetchFedPressReleases(),
    fetchGoldAndMacroNews(),
    fetchEconomicCalendar(),
  ]);

  const nowIso = new Date().toISOString();
  const factors: MacroFactor[] = [];

  // 1. Dollar Strength (DXY)
  if (dxyMarket.attribution.available && dxyMarket.latestPrice !== null) {
    const prev = dxyMarket.previousClose ?? dxyMarket.latestPrice;
    const chgPct = dxyMarket.changePct ?? 0;
    const goldBiasSignal: MacroFactor['goldBiasSignal'] =
      chgPct <= -0.15 ? 'Bullish' : chgPct >= 0.15 ? 'Bearish' : 'Neutral';
    factors.push({
      id: 'dxy',
      name: 'US Dollar Index (DXY)',
      category: 'Dollar & FX',
      unit: 'Index',
      latestValue: dxyMarket.latestPrice,
      latestDisplay: dxyMarket.latestPrice.toFixed(2),
      previousValue: prev,
      previousDisplay: prev.toFixed(2),
      changeDisplay: `${chgPct >= 0 ? '+' : ''}${chgPct.toFixed(2)}%`,
      latestDate: dxyMarket.attribution.observationTimestamp?.slice(0, 10) ?? null,
      previousDate: null,
      historicalContext: 'Trade-weighted ICE US Dollar Index vs EUR, JPY, GBP, CAD, SEK, CHF.',
      goldImpactExplanation: 'Gold is priced in USD globally; USD strength typically suppresses XAU/USD while USD weakness supports it.',
      goldBiasSignal,
      attribution: dxyMarket.attribution,
    });
  } else {
    factors.push(
      buildUnavailableFactor(
        'dxy',
        'US Dollar Index (DXY)',
        'Dollar & FX',
        'Index',
        'Global USD strength benchmark.',
        'Gold exhibits an inverse medium-term relationship with DXY.',
        dxyMarket.attribution.sourceName,
        'Daily / Intraday',
        dxyMarket.attribution.error ?? 'DXY quote unavailable'
      )
    );
  }

  // 2. US 10Y TIPS Real Yield (DFII10) — Key fundamental driver for Gold
  if (dfii10Res.observations.length >= 2) {
    const latest = dfii10Res.observations[dfii10Res.observations.length - 1];
    const prev = dfii10Res.observations[dfii10Res.observations.length - 2];
    const diffBps = (latest.value - prev.value) * 100;
    const goldBiasSignal: MacroFactor['goldBiasSignal'] =
      diffBps <= -3 ? 'Bullish' : diffBps >= 3 || latest.value >= 2.25 ? 'Bearish' : 'Neutral';
    factors.push({
      id: 'tips_real_yield',
      name: 'US 10Y TIPS Real Yield (DFII10)',
      category: 'Real Yields',
      unit: '%',
      latestValue: latest.value,
      latestDisplay: `${latest.value.toFixed(2)}%`,
      previousValue: prev.value,
      previousDisplay: `${prev.value.toFixed(2)}%`,
      changeDisplay: `${diffBps >= 0 ? '+' : ''}${diffBps.toFixed(0)} bps`,
      latestDate: latest.date,
      previousDate: prev.date,
      historicalContext: 'US Treasury 10-Year Inflation-Indexed Security constant maturity yield (FRED DFII10).',
      goldImpactExplanation: 'Primary opportunity-cost driver of Gold: higher positive real yields raise the carry cost of non-yielding bullion.',
      goldBiasSignal,
      attribution: {
        available: true,
        dataType: 'historical',
        sourceName: dfii10Res.sourceName,
        sourceUrl: dfii10Res.sourceUrl,
        instrumentLabel: 'FRED DFII10 (US Treasury H.15)',
        fetchedAt: nowIso,
        observationTimestamp: latest.date,
        timezone: 'America/New_York',
        updateFrequency: 'Daily (T+1 business day)',
        knownLimitations: 'Publishes with 1-business-day lag; does not reflect intraday TIPS repricing.',
        delayNote: 'US Treasury H.15 daily release via FRED',
        cached: false,
      },
    });
  } else {
    factors.push(
      buildUnavailableFactor(
        'tips_real_yield',
        'US 10Y TIPS Real Yield (DFII10)',
        'Real Yields',
        '%',
        '10-Year inflation-adjusted Treasury yield.',
        'Core structural opportunity-cost anchor for Gold.',
        dfii10Res.sourceName,
        'Daily (T+1)',
        dfii10Res.error ?? 'Insufficient DFII10 data'
      )
    );
  }

  // 3. US 10Y Nominal Treasury Yield (DGS10)
  if (dgs10Res.observations.length >= 2) {
    const latest10 = dgs10Res.observations[dgs10Res.observations.length - 1];
    const prev10 = dgs10Res.observations[dgs10Res.observations.length - 2];
    const diffBps = (latest10.value - prev10.value) * 100;
    const spread = t10y2yRes.observations.length > 0 ? t10y2yRes.observations[t10y2yRes.observations.length - 1] : null;
    const goldBiasSignal: MacroFactor['goldBiasSignal'] =
      diffBps <= -4 ? 'Bullish' : diffBps >= 4 ? 'Bearish' : 'Neutral';
    factors.push({
      id: 'dgs10',
      name: 'US 10Y Treasury Yield (DGS10)',
      category: 'Treasury Yields',
      unit: '%',
      latestValue: latest10.value,
      latestDisplay: `${latest10.value.toFixed(2)}%${spread ? ` (2s10s: ${spread.value >= 0 ? '+' : ''}${spread.value.toFixed(2)}%)` : ''}`,
      previousValue: prev10.value,
      previousDisplay: `${prev10.value.toFixed(2)}%`,
      changeDisplay: `${diffBps >= 0 ? '+' : ''}${diffBps.toFixed(1)} bps`,
      latestDate: latest10.date,
      previousDate: prev10.date,
      historicalContext: 'US Treasury 10-Year constant-maturity nominal yield (DGS10) & 2s10s slope (T10Y2Y).',
      goldImpactExplanation: 'Rising nominal yields pressure Gold when driven by higher real rates, though fiscal/inflation risk premia can offset.',
      goldBiasSignal,
      attribution: {
        available: true,
        dataType: 'historical',
        sourceName: dgs10Res.sourceName,
        sourceUrl: dgs10Res.sourceUrl,
        instrumentLabel: 'FRED DGS10 & T10Y2Y',
        fetchedAt: nowIso,
        observationTimestamp: latest10.date,
        timezone: 'America/New_York',
        updateFrequency: 'Daily (T+1 business day)',
        knownLimitations: 'End-of-day H.15 rate; intraday 10Y futures/yield moves appear via ^TNX.',
        delayNote: 'US Treasury H.15 daily release via FRED',
        cached: false,
      },
    });
  } else {
    factors.push(
      buildUnavailableFactor(
        'dgs10',
        'US 10Y Treasury Yield (DGS10)',
        'Treasury Yields',
        '%',
        'Benchmark 10-year US sovereign yield.',
        'Influences real discount rates and USD carry.',
        dgs10Res.sourceName,
        'Daily (T+1)',
        dgs10Res.error ?? 'Insufficient DGS10 data'
      )
    );
  }

  // 4. US 2Y Treasury Yield (DGS2)
  if (dgs2Res.observations.length >= 2) {
    const latest2 = dgs2Res.observations[dgs2Res.observations.length - 1];
    const prev2 = dgs2Res.observations[dgs2Res.observations.length - 2];
    const diffBps = (latest2.value - prev2.value) * 100;
    const goldBiasSignal: MacroFactor['goldBiasSignal'] =
      diffBps <= -4 ? 'Bullish' : diffBps >= 4 ? 'Bearish' : 'Neutral';
    factors.push({
      id: 'dgs2',
      name: 'US 2Y Treasury Yield (DGS2)',
      category: 'Treasury Yields',
      unit: '%',
      latestValue: latest2.value,
      latestDisplay: `${latest2.value.toFixed(2)}%`,
      previousValue: prev2.value,
      previousDisplay: `${prev2.value.toFixed(2)}%`,
      changeDisplay: `${diffBps >= 0 ? '+' : ''}${diffBps.toFixed(1)} bps`,
      latestDate: latest2.date,
      previousDate: prev2.date,
      historicalContext: 'Front-end US 2-Year Treasury yield reflecting near-term FOMC policy path pricing.',
      goldImpactExplanation: '2Y yield directly embeds expected Fed funds over 24 months; falling 2Y yields generally lift Gold.',
      goldBiasSignal,
      attribution: {
        available: true,
        dataType: 'historical',
        sourceName: dgs2Res.sourceName,
        sourceUrl: dgs2Res.sourceUrl,
        instrumentLabel: 'FRED DGS2 (US Treasury H.15)',
        fetchedAt: nowIso,
        observationTimestamp: latest2.date,
        timezone: 'America/New_York',
        updateFrequency: 'Daily (T+1 business day)',
        knownLimitations: 'End-of-day H.15 constant maturity; 1-day lag.',
        delayNote: 'US Treasury H.15 daily release via FRED',
        cached: false,
      },
    });
  } else {
    factors.push(
      buildUnavailableFactor(
        'dgs2',
        'US 2Y Treasury Yield (DGS2)',
        'Treasury Yields',
        '%',
        'Front-end Fed policy sensitive Treasury yield.',
        'Tracks market-implied rate-cut / hike expectations.',
        dgs2Res.sourceName,
        'Daily (T+1)',
        dgs2Res.error ?? 'Insufficient DGS2 data'
      )
    );
  }

  // 5. Federal Reserve Policy & Implied Path (EFFR + 2Y-EFFR spread)
  if (effrRes.observations.length >= 2) {
    const latest = effrRes.observations[effrRes.observations.length - 1];
    const prev = effrRes.observations[effrRes.observations.length - 2];
    const latest2 = dgs2Res.observations.length > 0 ? dgs2Res.observations[dgs2Res.observations.length - 1] : null;
    const spreadVs2Y = latest2 ? latest2.value - latest.value : null;
    const impliedTone =
      spreadVs2Y === null
        ? 'Neutral'
        : spreadVs2Y <= -0.25
          ? 'Pricing Cuts'
          : spreadVs2Y >= 0.25
            ? 'Pricing Hikes'
            : 'Hold / Neutral';
    const goldBiasSignal: MacroFactor['goldBiasSignal'] =
      spreadVs2Y !== null && spreadVs2Y <= -0.25
        ? 'Bullish'
        : spreadVs2Y !== null && spreadVs2Y >= 0.25
          ? 'Bearish'
          : 'Neutral';

    factors.push({
      id: 'fed_policy',
      name: 'Fed Policy Rate (EFFR) & 2Y Implied Path',
      category: 'Monetary Policy',
      unit: '%',
      latestValue: latest.value,
      latestDisplay: `${latest.value.toFixed(2)}%${spreadVs2Y !== null ? ` (${impliedTone})` : ''}`,
      previousValue: prev.value,
      previousDisplay: `${prev.value.toFixed(2)}%`,
      changeDisplay:
        spreadVs2Y !== null ? `2Y-EFFR: ${spreadVs2Y >= 0 ? '+' : ''}${(spreadVs2Y * 100).toFixed(0)} bps` : 'N/A',
      latestDate: latest.date,
      previousDate: prev.date,
      historicalContext: 'Effective Federal Funds Rate (EFFR) paired with 2Y Treasury minus EFFR spread as a policy-path proxy (not CME FedWatch odds).',
      goldImpactExplanation: 'When 2Y yields trade meaningfully below EFFR, markets discount future easing — historically supportive for Gold.',
      goldBiasSignal,
      attribution: {
        available: true,
        dataType: 'historical',
        sourceName: effrRes.sourceName,
        sourceUrl: effrRes.sourceUrl,
        instrumentLabel: 'NY Fed EFFR + Treasury 2Y Spread Proxy',
        fetchedAt: nowIso,
        observationTimestamp: latest.date,
        timezone: 'America/New_York',
        updateFrequency: 'Daily (T+1 business day)',
        knownLimitations: '2Y-EFFR spread is a transparent Treasury proxy; exact CME FedWatch meeting probabilities are not queried from a paid CME feed.',
        delayNote: 'Official NY Fed H.15 daily release',
        cached: false,
      },
    });
  } else {
    factors.push(
      buildUnavailableFactor(
        'fed_policy',
        'Fed Policy Rate (EFFR) & Implied Path',
        'Monetary Policy',
        '%',
        'Benchmark overnight US policy rate.',
        'Anchors short-term real rates and USD funding cost.',
        effrRes.sourceName,
        'Daily (T+1)',
        effrRes.error ?? 'Insufficient EFFR data'
      )
    );
  }

  // 6. Inflation Trend: 10Y Breakeven (T10YIE) + CPI + PCE + PPI
  if (t10yieRes.observations.length >= 2) {
    const latest = t10yieRes.observations[t10yieRes.observations.length - 1];
    const prev = t10yieRes.observations[t10yieRes.observations.length - 2];
    const diffBps = (latest.value - prev.value) * 100;
    factors.push({
      id: 'breakeven_10y',
      name: '10Y Breakeven Inflation Expectation (T10YIE)',
      category: 'Inflation',
      unit: '%',
      latestValue: latest.value,
      latestDisplay: `${latest.value.toFixed(2)}%`,
      previousValue: prev.value,
      previousDisplay: `${prev.value.toFixed(2)}%`,
      changeDisplay: `${diffBps >= 0 ? '+' : ''}${diffBps.toFixed(1)} bps`,
      latestDate: latest.date,
      previousDate: prev.date,
      historicalContext: 'Market-implied 10-year inflation compensation (Nominal 10Y minus 10Y TIPS yield).',
      goldImpactExplanation: 'Rising breakevens with stable nominal yields lower real yields and support Gold inflation hedging.',
      goldBiasSignal: diffBps >= 3 ? 'Bullish' : diffBps <= -3 ? 'Bearish' : 'Neutral',
      attribution: {
        available: true,
        dataType: 'historical',
        sourceName: t10yieRes.sourceName,
        sourceUrl: t10yieRes.sourceUrl,
        instrumentLabel: 'FRED T10YIE',
        fetchedAt: nowIso,
        observationTimestamp: latest.date,
        timezone: 'America/New_York',
        updateFrequency: 'Daily (T+1 business day)',
        knownLimitations: 'Includes inflation risk & liquidity premia in addition to pure CPI expectations.',
        delayNote: 'Daily FRED calculation',
        cached: false,
      },
    });
  }

  const cpiYoy = computeYoYSeries(cpiRes.observations);
  if (cpiYoy) {
    const diff = cpiYoy.latest.value - cpiYoy.previous.value;
    const gapNote = cpiYoy.skippedLatestDate
      ? ` Note: ${cpiYoy.skippedLatestDate} omitted from YoY because year-ago base month is missing in FRED.`
      : '';
    factors.push({
      id: 'cpi',
      name: 'US CPI Inflation (YoY)',
      category: 'Inflation',
      unit: '%',
      latestValue: cpiYoy.latest.value,
      latestDisplay: `${cpiYoy.latest.value.toFixed(2)}%`,
      previousValue: cpiYoy.previous.value,
      previousDisplay: `${cpiYoy.previous.value.toFixed(2)}%`,
      changeDisplay: `${diff >= 0 ? '+' : ''}${diff.toFixed(2)} pp`,
      latestDate: cpiYoy.latest.date,
      previousDate: cpiYoy.previous.date,
      historicalContext: `Year-over-year % change from BLS CPIAUCSL seasonally adjusted index (strict 12-month calendar match).${gapNote}`,
      goldImpactExplanation: 'Elevated CPI supports long-run store-of-value demand, yet upside surprises can trigger hawkish yield spikes.',
      goldBiasSignal: cpiYoy.latest.value >= 2.8 ? 'Bullish' : 'Neutral',
      attribution: {
        available: true,
        dataType: 'historical',
        sourceName: cpiRes.sourceName,
        sourceUrl: cpiRes.sourceUrl,
        instrumentLabel: 'BLS CPIAUCSL via FRED',
        fetchedAt: nowIso,
        observationTimestamp: cpiYoy.latest.date,
        timezone: 'America/New_York',
        updateFrequency: 'Monthly',
        knownLimitations: `Monthly release with ~2-week collection lag; subject to seasonal revisions.${gapNote}`,
        delayNote: 'Monthly BLS release via FRED',
        cached: false,
      },
    });
  } else {
    factors.push(
      buildUnavailableFactor(
        'cpi',
        'US CPI Inflation (YoY)',
        'Inflation',
        '%',
        'Headline consumer inflation rate.',
        'Affects Fed rate expectations and real yields.',
        cpiRes.sourceName,
        'Monthly',
        cpiRes.error ?? 'Insufficient CPI history'
      )
    );
  }

  const pceYoy = computeYoYSeries(pceRes.observations);
  if (pceYoy) {
    const diff = pceYoy.latest.value - pceYoy.previous.value;
    factors.push({
      id: 'pce',
      name: 'US PCE Inflation (YoY · Fed Target)',
      category: 'Inflation',
      unit: '%',
      latestValue: pceYoy.latest.value,
      latestDisplay: `${pceYoy.latest.value.toFixed(2)}%`,
      previousValue: pceYoy.previous.value,
      previousDisplay: `${pceYoy.previous.value.toFixed(2)}%`,
      changeDisplay: `${diff >= 0 ? '+' : ''}${diff.toFixed(2)} pp`,
      latestDate: pceYoy.latest.date,
      previousDate: pceYoy.previous.date,
      historicalContext: 'BEA PCEPI chain-type price index YoY % (Federal Reserve primary 2% target gauge).',
      goldImpactExplanation: 'Cooling PCE gives the FOMC room to ease policy (supportive for Gold via lower real yields).',
      goldBiasSignal: diff <= -0.1 ? 'Bullish' : 'Neutral',
      attribution: {
        available: true,
        dataType: 'historical',
        sourceName: pceRes.sourceName,
        sourceUrl: pceRes.sourceUrl,
        instrumentLabel: 'BEA PCEPI via FRED',
        fetchedAt: nowIso,
        observationTimestamp: pceYoy.latest.date,
        timezone: 'America/New_York',
        updateFrequency: 'Monthly',
        knownLimitations: 'Published late in the following month; subject to BEA revisions.',
        delayNote: 'Monthly BEA release via FRED',
        cached: false,
      },
    });
  }

  const ppiYoy = computeYoYSeries(ppiRes.observations);
  if (ppiYoy) {
    const diff = ppiYoy.latest.value - ppiYoy.previous.value;
    factors.push({
      id: 'ppi',
      name: 'Producer Price Index (PPI YoY)',
      category: 'Inflation',
      unit: '%',
      latestValue: ppiYoy.latest.value,
      latestDisplay: `${ppiYoy.latest.value.toFixed(2)}%`,
      previousValue: ppiYoy.previous.value,
      previousDisplay: `${ppiYoy.previous.value.toFixed(2)}%`,
      changeDisplay: `${diff >= 0 ? '+' : ''}${diff.toFixed(2)} pp`,
      latestDate: ppiYoy.latest.date,
      previousDate: ppiYoy.previous.date,
      historicalContext: 'BLS PPIACO wholesale commodity input price YoY %.',
      goldImpactExplanation: 'Upstream commodity inflation often signals pipeline cost pressures.',
      goldBiasSignal: 'Neutral',
      attribution: {
        available: true,
        dataType: 'historical',
        sourceName: ppiRes.sourceName,
        sourceUrl: ppiRes.sourceUrl,
        instrumentLabel: 'BLS PPIACO via FRED',
        fetchedAt: nowIso,
        observationTimestamp: ppiYoy.latest.date,
        timezone: 'America/New_York',
        updateFrequency: 'Monthly',
        knownLimitations: 'Commodity-weighted PPI fluctuates heavily with energy prices.',
        delayNote: 'Monthly BLS release via FRED',
        cached: false,
      },
    });
  }

  // 7. Labor Market (NFP + Unemployment)
  if (nfpRes.observations.length >= 3) {
    const nfpChanges: Array<{ date: string; prevDate: string; value: number }> = [];
    for (let i = 1; i < nfpRes.observations.length; i += 1) {
      const cur = nfpRes.observations[i];
      const prev = nfpRes.observations[i - 1];
      const [cy, cm] = cur.date.split('-').map(Number);
      const [py, pm] = prev.date.split('-').map(Number);
      const monthGap = (cy - py) * 12 + (cm - pm);
      if (monthGap === 1) {
        nfpChanges.push({ date: cur.date, prevDate: prev.date, value: cur.value - prev.value });
      }
    }
    if (nfpChanges.length >= 2) {
      const latestNfpObj = nfpChanges[nfpChanges.length - 1];
      const prevNfpObj = nfpChanges[nfpChanges.length - 2];
      const latestNfp = latestNfpObj.value;
      const prevNfp = prevNfpObj.value;
      const diff = latestNfp - prevNfp;
      factors.push({
        id: 'nfp',
        name: 'Nonfarm Payrolls (MoM Change)',
        category: 'Labor Market',
        unit: 'K jobs',
        latestValue: latestNfp,
        latestDisplay: `${latestNfp >= 0 ? '+' : ''}${latestNfp.toFixed(0)}K`,
        previousValue: prevNfp,
        previousDisplay: `${prevNfp >= 0 ? '+' : ''}${prevNfp.toFixed(0)}K`,
        changeDisplay: `${diff >= 0 ? '+' : ''}${diff.toFixed(0)}K MoM`,
        latestDate: latestNfpObj.date,
        previousDate: prevNfpObj.date,
        historicalContext: 'Monthly net change in US total nonfarm payrolls (PAYEMS, thousands).',
        goldImpactExplanation: 'Soft payrolls (<100K) typically pull Treasury yields lower and lift Gold on dovish Fed repricing.',
        goldBiasSignal: latestNfp < 100 ? 'Bullish' : latestNfp > 220 ? 'Bearish' : 'Neutral',
        attribution: {
          available: true,
          dataType: 'historical',
          sourceName: nfpRes.sourceName,
          sourceUrl: nfpRes.sourceUrl,
          instrumentLabel: 'BLS PAYEMS via FRED',
          fetchedAt: nowIso,
          observationTimestamp: latestNfpObj.date,
          timezone: 'America/New_York',
          updateFrequency: 'Monthly (First Friday)',
          knownLimitations: 'Subject to multi-month benchmark and seasonal revisions.',
          delayNote: 'Monthly BLS Employment Situation',
          cached: false,
        },
      });
    }
  }

  if (unrateRes.observations.length >= 2) {
    const latest = unrateRes.observations[unrateRes.observations.length - 1];
    const prev = unrateRes.observations[unrateRes.observations.length - 2];
    const diff = latest.value - prev.value;
    factors.push({
      id: 'unemployment',
      name: 'US Unemployment Rate (U-3)',
      category: 'Labor Market',
      unit: '%',
      latestValue: latest.value,
      latestDisplay: `${latest.value.toFixed(1)}%`,
      previousValue: prev.value,
      previousDisplay: `${prev.value.toFixed(1)}%`,
      changeDisplay: `${diff >= 0 ? '+' : ''}${diff.toFixed(1)} pp`,
      latestDate: latest.date,
      previousDate: prev.date,
      historicalContext: 'Civilian labor force unemployment rate (UNRATE) from BLS household survey.',
      goldImpactExplanation: 'Rising unemployment shifts Fed balance of risks toward growth defense, favoring Gold.',
      goldBiasSignal: diff >= 0.2 ? 'Bullish' : 'Neutral',
      attribution: {
        available: true,
        dataType: 'historical',
        sourceName: unrateRes.sourceName,
        sourceUrl: unrateRes.sourceUrl,
        instrumentLabel: 'BLS UNRATE via FRED',
        fetchedAt: nowIso,
        observationTimestamp: latest.date,
        timezone: 'America/New_York',
        updateFrequency: 'Monthly (First Friday)',
        knownLimitations: 'Household survey carries wider sampling variance than establishment payrolls.',
        delayNote: 'Monthly BLS release via FRED',
        cached: false,
      },
    });
  }

  // 8. VIX Volatility
  if (vixMarket.attribution.available && vixMarket.latestPrice !== null) {
    const prev = vixMarket.previousClose ?? vixMarket.latestPrice;
    const chgPct = vixMarket.changePct ?? 0;
    factors.push({
      id: 'vix',
      name: 'CBOE Volatility Index (VIX)',
      category: 'Volatility & Positioning',
      unit: 'PTS',
      latestValue: vixMarket.latestPrice,
      latestDisplay: vixMarket.latestPrice.toFixed(2),
      previousValue: prev,
      previousDisplay: prev.toFixed(2),
      changeDisplay: `${chgPct >= 0 ? '+' : ''}${chgPct.toFixed(2)}%`,
      latestDate: vixMarket.attribution.observationTimestamp?.slice(0, 10) ?? null,
      previousDate: null,
      historicalContext: 'S&P 500 30-day implied equity volatility benchmark.',
      goldImpactExplanation: 'Elevated VIX (>20) signals equity stress, though extreme liquidity shocks can trigger brief Gold margin liquidation before safe-haven flows.',
      goldBiasSignal: vixMarket.latestPrice >= 20 ? 'Bullish' : 'Neutral',
      attribution: vixMarket.attribution,
    });
  }

  const mergedNews = [...fedNews, ...yahooNews].sort(
    (a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
  );

  const fundamentalBias = computeFundamentalBias(factors, cftcCot, mergedNews);
  const basisVsSpot =
    futuresGoldSeries.latestPrice !== null && spotGold.mid !== null
      ? futuresGoldSeries.latestPrice - spotGold.mid
      : null;

  const response: FundamentalsResponse = {
    spotGold,
    futuresGold: {
      symbol: 'GC=F',
      price: futuresGoldSeries.latestPrice,
      previousClose: futuresGoldSeries.previousClose,
      changePct: futuresGoldSeries.changePct,
      basisVsSpot,
      attribution: futuresGoldSeries.attribution,
    },
    gldEtf: {
      symbol: 'GLD',
      price: gldSeries.latestPrice,
      previousClose: gldSeries.previousClose,
      changePct: gldSeries.changePct,
      attribution: gldSeries.attribution,
    },
    factors,
    fundamentalBias,
    cftcCot,
    news: mergedNews,
    economicCalendarNote: calendarRes.note,
    economicEvents: calendarRes.events,
    calendarAttribution: calendarRes.attribution,
    fetchedAt: nowIso,
  };

  setCached(cacheKey, response, 180_000);
  return response;
}

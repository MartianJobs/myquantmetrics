export type Timeframe = '15m' | '1H' | '4H' | '1D' | '1W';

export type DataFreshnessType = 'live' | 'delayed' | 'historical' | 'simulated' | 'unavailable';

export type InstrumentGroup = 'primary_gold' | 'primary_macro' | 'secondary_gold' | 'optional_other';

export interface OhlcBar {
  time: number; // Unix timestamp in seconds (required by lightweight-charts)
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface DataAttribution {
  available: boolean;
  dataType: DataFreshnessType;
  sourceName: string;
  sourceUrl?: string;
  instrumentLabel?: string;
  fetchedAt: string;
  observationTimestamp: string | null;
  timezone: string;
  updateFrequency: string;
  knownLimitations: string;
  delayNote: string;
  cached: boolean;
  error?: string;
}

export interface SpotQuoteSnapshot {
  symbol: 'XAUUSD';
  name: string;
  bid: number | null;
  ask: number | null;
  mid: number | null;
  spread: number | null;
  currency: 'USD';
  attribution: DataAttribution;
}

export interface MarketSeriesResponse {
  symbol: string;
  name: string;
  instrumentKind: 'spot' | 'futures' | 'etf' | 'index' | 'crypto';
  currency: string;
  exchangeName: string;
  timeframe: Timeframe;
  bars: OhlcBar[];
  latestPrice: number | null;
  previousClose: number | null;
  changeAbs: number | null;
  changePct: number | null;
  sessionRange: {
    high: number | null;
    low: number | null;
    label: string;
  };
  lastBarComplete?: boolean;
  attribution: DataAttribution;
}

export interface WatchlistItem {
  symbol: string;
  name: string;
  group: InstrumentGroup;
  category: 'Gold Spot & Proxies' | 'Primary Macro' | 'Equities' | 'Crypto';
  instrumentKind: 'spot' | 'futures' | 'etf' | 'index' | 'crypto';
  price: number | null;
  previousClose: number | null;
  changePct: number | null;
  sparkline: number[];
  attribution: DataAttribution;
}

export interface MacroFactor {
  id: string;
  name: string;
  category:
    | 'Dollar & FX'
    | 'Treasury Yields'
    | 'Real Yields'
    | 'Inflation'
    | 'Monetary Policy'
    | 'Labor Market'
    | 'Volatility & Positioning'
    | 'Gold Benchmarks';
  unit: string;
  latestValue: number | null;
  latestDisplay: string;
  previousValue: number | null;
  previousDisplay: string;
  changeDisplay: string;
  latestDate: string | null;
  previousDate: string | null;
  historicalContext: string;
  goldImpactExplanation: string;
  goldBiasSignal: 'Bullish' | 'Bearish' | 'Neutral';
  attribution: DataAttribution;
}

export interface NewsItem {
  id: string;
  title: string;
  publisher: string;
  publishedAt: string;
  url: string;
  category: 'Federal Reserve' | 'Gold Catalysts' | 'Geopolitics' | 'Macro & Markets';
  sourceName: string;
}

export interface EconomicCalendarEvent {
  id: string;
  isoTime: string;
  country: string;
  event: string;
  actual: string;
  consensus: string;
  previous: string;
  impact: 'High' | 'Medium' | 'Low';
  source: string;
  consensusAvailable: boolean;
}

export interface FundamentalBiasSummary {
  bias: 'Bullish' | 'Bearish' | 'Neutral' | 'Mixed';
  rationale: string;
  supportingEvidence: string[];
  conflictingEvidence: string[];
  factorBreakdown: Array<{
    factor: string;
    signal: 'Bullish' | 'Bearish' | 'Neutral';
    detail: string;
  }>;
}

export interface CftcCotSnapshot {
  available: boolean;
  reportDate: string | null;
  contractName: string;
  openInterest: number | null;
  managedMoneyLong: number | null;
  managedMoneyShort: number | null;
  managedMoneyNet: number | null;
  managedMoneyNetChange: number | null;
  producerNet: number | null;
  attribution: DataAttribution;
}

export interface FundamentalsResponse {
  spotGold: SpotQuoteSnapshot;
  futuresGold: {
    symbol: 'GC=F';
    price: number | null;
    previousClose: number | null;
    changePct: number | null;
    basisVsSpot: number | null;
    attribution: DataAttribution;
  };
  gldEtf: {
    symbol: 'GLD';
    price: number | null;
    previousClose: number | null;
    changePct: number | null;
    attribution: DataAttribution;
  };
  factors: MacroFactor[];
  fundamentalBias: FundamentalBiasSummary;
  cftcCot: CftcCotSnapshot;
  news: NewsItem[];
  economicCalendarNote: string;
  economicEvents: EconomicCalendarEvent[];
  calendarAttribution: DataAttribution;
  fetchedAt: string;
}

export interface ProviderStatus {
  providers: Array<{
    id: string;
    name: string;
    role: string;
    mode: 'Public Free Tier' | 'Env Key Configured' | 'Fallback Public Feed';
    configured: boolean;
    updateFrequency: string;
    knownLimitations: string;
    envVar?: string;
  }>;
  cacheStats: {
    entries: number;
    rateLimitWindowSec: number;
  };
  serverTime: string;
}

export interface TechnicalOverlaysConfig {
  ema20: boolean;
  ema50: boolean;
  ema200: boolean;
  volume: boolean;
  rsi: boolean;
  macd: boolean;
  atr: boolean;
  supportResistance: boolean;
  fibonacci: boolean;
  marketStructure: boolean;
  fairValueGaps: boolean;
  orderBlocks: boolean;
  liquidity: boolean;
  crtRange: boolean;
}

export type DrawingToolType = 'cursor' | 'trendline' | 'horizontal' | 'fib' | 'range' | 'note';

export interface ChartDrawing {
  id: string;
  symbol: string;
  timeframe: Timeframe;
  toolType: Exclude<DrawingToolType, 'cursor'>;
  label: string;
  color: string;
  p1Time: number;
  p1Price: number;
  p2Time: number;
  p2Price: number;
  createdAt: string;
}

export interface TechnicalObservation {
  id: string;
  category: 'Structure' | 'FVG' | 'Order Block' | 'Liquidity' | 'CRT' | 'Momentum' | 'S/R' | 'Session';
  title: string;
  bias: 'Bullish' | 'Bearish' | 'Neutral';
  confirmationStatus: 'Confirmed' | 'Pending' | 'Mitigated' | 'Active';
  ruleDescription: string;
  priceLevel: number;
  time: number;
  explanation: string;
}

export interface SessionRangeSummary {
  sessionName: 'Asian' | 'London' | 'New York';
  utcWindow: string;
  dateLabel: string;
  high: number | null;
  low: number | null;
  range: number | null;
  barCount: number;
  status: 'Active' | 'Completed' | 'Unavailable';
}

export interface AiDailyBriefingReport {
  generatedAt: string;
  modelName: string;
  symbol: string;
  timeframe: Timeframe;
  whatHappened: string;
  majorDriversOfGold: string[];
  currentFundamentalBias: {
    rating: 'Bullish' | 'Bearish' | 'Neutral' | 'Mixed';
    summary: string;
  };
  currentTechnicalBias: {
    rating: 'Bullish' | 'Bearish' | 'Neutral' | 'Mixed';
    summary: string;
  };
  bullishScenarios: Array<{
    title: string;
    thesis: string;
    keyLevels: string;
    invalidation: string;
  }>;
  bearishScenarios: Array<{
    title: string;
    thesis: string;
    keyLevels: string;
    invalidation: string;
  }>;
  eventsThatCouldChangeOutlook: string[];
  conflictingEvidence: string[];
  missingOrDelayedData: string[];
  citedSources: Array<{
    source: string;
    observationTime: string;
    detail: string;
  }>;
  disclaimer: string;
}

export interface WeeklyForecastReport {
  generatedAt: string;
  modelName: string;
  symbol: string;
  timeframe: Timeframe;
  overallOutlookBias: 'Bullish' | 'Bearish' | 'Neutral' | 'Mixed';
  confidenceLevel: 'Low' | 'Moderate' | 'High';
  executiveForecast: string;
  marketOpenExpectations: {
    sessionOutlook: string;
    openingVolatilityNote: string;
    keyLevelsToWatch: string[];
    liquidityAndGapBehavior: string;
  };
  nextWeekTechnicalOutlook: {
    structureSummary: string;
    projectedRangeNote: string;
    supportZones: string[];
    resistanceZones: string[];
  };
  nextWeekFundamentalOutlook: {
    macroSummary: string;
    keyMacroDrivers: string[];
    calendarCatalysts: string[];
  };
  scenarios: {
    bullishCase: {
      trigger: string;
      expectedPath: string;
      invalidation: string;
    };
    bearishCase: {
      trigger: string;
      expectedPath: string;
      invalidation: string;
    };
  };
  risksAndCaveats: string[];
  disclaimer: string;
}


import React, { Component, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Activity,
  Compass,
  Eraser,
  FlaskConical,
  Layers,
  LayoutPanelLeft,
  LineChart,
  Minus,
  MousePointer2,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Ruler,
  Settings,
  SlidersHorizontal,
  Sparkles,
  StickyNote,
  Sun,
  TrendingUp,
} from 'lucide-react';
import type {
  AiDailyBriefingReport,
  ChartDrawing,
  DrawingToolType,
  FundamentalsResponse,
  MarketSeriesResponse,
  ProviderStatus,
  TechnicalOverlaysConfig,
  Timeframe,
  WatchlistItem,
} from './types/terminal';
import { DailyOverviewView, type MtfSummaryRow } from './components/DailyOverviewView';
import { TradingChart } from './components/TradingChart';
import { RightSidebar } from './components/RightSidebar';
import { QuantLabView } from './components/QuantLabView';
import { TechnicalWorkspaceView } from './components/TechnicalWorkspaceView';
import { MarketWatchView, SettingsView } from './components/JournalAndSettingsViews';
import {
  buildTechnicalObservations,
  computeEMA,
  computeRSI,
  computeSessionRanges,
  detectFairValueGaps,
  detectLiquidityLevels,
  detectMarketStructure,
  detectSupportResistance,
  getCurrentMarketSession,
} from './utils/technicalAnalysis';
import {
  deleteUserDrawing,
  fetchUserDrawings,
  loadOrCreateUserWorkspace,
  saveUserDrawing,
  signInWithGoogle,
  signOutFirebase,
  subscribeAuth,
  testFirestoreConnection,
} from './services/firebaseClient';

type NavSection = 'overview' | 'chart' | 'quant' | 'watchlist' | 'settings';
type ChartLayoutMode = 'standard' | 'focus';

const INSTRUMENTS = [
  { symbol: 'XAUUSD', label: 'XAUUSD · Spot Gold (OTC)' },
  { symbol: 'GC=F', label: 'GC=F · COMEX Gold Futures' },
  { symbol: 'GLD', label: 'GLD · SPDR Gold ETF' },
  { symbol: 'DX-Y.NYB', label: 'DXY · US Dollar Index' },
  { symbol: '^TNX', label: 'TNX · US 10Y Treasury Yield' },
  { symbol: '^VIX', label: 'VIX · CBOE Volatility Index' },
  { symbol: 'SPY', label: 'SPY · S&P 500 ETF' },
  { symbol: 'TLT', label: 'TLT · 20Y+ Treasury ETF' },
  { symbol: 'QQQ', label: 'QQQ · Nasdaq-100 ETF' },
  { symbol: 'NVDA', label: 'NVDA · NVIDIA Corp' },
  { symbol: 'AAPL', label: 'AAPL · Apple Inc' },
  { symbol: 'MSFT', label: 'MSFT · Microsoft' },
  { symbol: 'BTC-USD', label: 'BTC-USD · Bitcoin' },
  { symbol: 'ETH-USD', label: 'ETH-USD · Ethereum' },
];

const TIMEFRAMES: Timeframe[] = ['15m', '1H', '4H', '1D', '1W'];
const BRIEFING_MTF: Timeframe[] = ['1D', '4H', '1H', '15m'];

const DEFAULT_OVERLAYS: TechnicalOverlaysConfig = {
  ema20: true,
  ema50: true,
  ema200: false,
  volume: true,
  rsi: true,
  macd: false,
  atr: false,
  supportResistance: true,
  fibonacci: false,
  marketStructure: true,
  fairValueGaps: true,
  orderBlocks: false,
  liquidity: true,
  crtRange: false,
};

const STORAGE_KEYS = {
  drawings: 'quantdesk_drawings_v1',
};

function loadLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function makeClientId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

class TerminalErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0A0E17] text-slate-200 flex items-center justify-center p-6">
          <div className="max-w-lg bg-[#0F1523] border border-red-500/40 rounded-md p-6 space-y-3">
            <h1 className="text-base font-semibold text-red-300">Workspace Recovery Notice</h1>
            <p className="text-xs text-slate-300 font-mono break-all">{this.state.message}</p>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-xs font-medium bg-cyan-500/20 text-cyan-200 border border-cyan-500/40 rounded cursor-pointer"
            >
              Reload MyQuantMetrics
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function QuantDeskApp() {
  const [navSection, setNavSection] = useState<NavSection>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [symbol, setSymbol] = useState('XAUUSD');
  const [timeframe, setTimeframe] = useState<Timeframe>('1H');
  const [layoutMode, setLayoutMode] = useState<ChartLayoutMode>('standard');

  const [overlays, setOverlays] = useState<TechnicalOverlaysConfig>(DEFAULT_OVERLAYS);
  const [indicatorsOpen, setIndicatorsOpen] = useState(false);
  const [activeTool, setActiveTool] = useState<DrawingToolType>('cursor');
  const [chartTab, setChartTab] = useState<'canvas' | 'audit'>('canvas');

  const [rightTab, setRightTab] = useState<'ai' | 'factors' | 'technicals' | 'sources'>('ai');

  // Server data states
  const [marketData, setMarketData] = useState<MarketSeriesResponse | null>(null);
  const [marketLoading, setMarketLoading] = useState(true);
  const [mtfRows, setMtfRows] = useState<MtfSummaryRow[]>([]);
  const [mtfLoading, setMtfLoading] = useState(false);

  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);
  const [watchlistLoading, setWatchlistLoading] = useState(false);
  const [fundamentals, setFundamentals] = useState<FundamentalsResponse | null>(null);
  const [fundamentalsLoading, setFundamentalsLoading] = useState(false);
  const [fundamentalsError, setFundamentalsError] = useState<string | null>(null);
  const [providerStatus, setProviderStatus] = useState<ProviderStatus | null>(null);

  // Gemini AI Daily Briefing states
  const [aiBriefing, setAiBriefing] = useState<AiDailyBriefingReport | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // User workspace persistence (Firebase optional + localStorage fallback)
  const [user, setUser] = useState<User | null>(null);
  const [firestoreConnected, setFirestoreConnected] = useState<boolean | null>(null);
  const [firestoreError, setFirestoreError] = useState<string | null>(null);

  const [drawings, setDrawings] = useState<ChartDrawing[]>(() => loadLocal(STORAGE_KEYS.drawings, []));

  const indicatorsMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (indicatorsMenuRef.current && !indicatorsMenuRef.current.contains(e.target as Node)) {
        setIndicatorsOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  useEffect(() => {
    if (!user) localStorage.setItem(STORAGE_KEYS.drawings, JSON.stringify(drawings));
  }, [drawings, user]);

  // Firebase boot check & Auth listener
  useEffect(() => {
    testFirestoreConnection().then((res) => {
      setFirestoreConnected(res.connected);
      if (res.error) setFirestoreError(res.error);
    });

    const unsub = subscribeAuth(async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        try {
          await loadOrCreateUserWorkspace(nextUser.uid);
          const remoteDrawings = await fetchUserDrawings(nextUser.uid);
          setDrawings(remoteDrawings);
          setFirestoreError(null);
        } catch (err) {
          setFirestoreError(err instanceof Error ? err.message : 'Failed to sync Firestore workspace');
        }
      }
    });
    return () => unsub();
  }, []);

  const fetchMarket = useCallback(
    async (sym: string, tf: Timeframe, refresh = false) => {
      setMarketLoading(true);
      try {
        const resp = await fetch(
          `/api/market?symbol=${encodeURIComponent(sym)}&timeframe=${encodeURIComponent(tf)}${refresh ? '&refresh=1' : ''}`
        );
        const json = (await resp.json()) as MarketSeriesResponse;
        setMarketData(json);
      } catch (err) {
        setMarketData({
          symbol: sym,
          name: sym,
          instrumentKind: sym === 'XAUUSD' ? 'spot' : 'etf',
          currency: 'USD',
          exchangeName: 'Unavailable',
          timeframe: tf,
          bars: [],
          latestPrice: null,
          previousClose: null,
          changeAbs: null,
          changePct: null,
          sessionRange: { high: null, low: null, label: 'Unavailable' },
          attribution: {
            available: false,
            dataType: 'unavailable',
            sourceName: 'MyQuantMetrics Backend Adapter',
            fetchedAt: new Date().toISOString(),
            observationTimestamp: null,
            timezone: 'UTC',
            updateFrequency: 'On request',
            knownLimitations: 'Network request failed; no data fabricated.',
            delayNote: 'Unavailable',
            cached: false,
            error: err instanceof Error ? err.message : 'Network error',
          },
        });
      } finally {
        setMarketLoading(false);
      }
    },
    []
  );

  const fetchMtf = useCallback(async (sym: string, refresh = false) => {
    setMtfLoading(true);
    try {
      const rows = await Promise.all(
        BRIEFING_MTF.map(async (tf): Promise<MtfSummaryRow> => {
          try {
            const resp = await fetch(
              `/api/market?symbol=${encodeURIComponent(sym)}&timeframe=${tf}${refresh ? '&refresh=1' : ''}`
            );
            if (!resp.ok) return { timeframe: tf, data: null };
            return { timeframe: tf, data: (await resp.json()) as MarketSeriesResponse };
          } catch {
            return { timeframe: tf, data: null };
          }
        })
      );
      setMtfRows(rows);
    } finally {
      setMtfLoading(false);
    }
  }, []);

  const fetchWatchlist = useCallback(async (refresh = false) => {
    setWatchlistLoading(true);
    try {
      const resp = await fetch(`/api/watchlist${refresh ? '?refresh=1' : ''}`);
      if (resp.ok) {
        const json = (await resp.json()) as { items: WatchlistItem[] };
        setWatchlist(json.items);
      }
    } catch {
      // Keep previous watchlist snapshot on transient network error
    } finally {
      setWatchlistLoading(false);
    }
  }, []);

  const fetchMacro = useCallback(async (refresh = false) => {
    setFundamentalsLoading(true);
    setFundamentalsError(null);
    try {
      const resp = await fetch(`/api/fundamentals${refresh ? '?refresh=1' : ''}`);
      const json = (await resp.json()) as FundamentalsResponse & { error?: string };
      if (!resp.ok) {
        throw new Error(json.error || `Macro endpoint returned HTTP ${resp.status}`);
      }
      setFundamentals(json);
    } catch (err) {
      setFundamentalsError(err instanceof Error ? err.message : 'Unable to fetch macro fundamentals.');
    } finally {
      setFundamentalsLoading(false);
    }
  }, []);

  const fetchProviders = useCallback(async () => {
    try {
      const resp = await fetch('/api/providers/status');
      if (resp.ok) {
        setProviderStatus((await resp.json()) as ProviderStatus);
      }
    } catch {
      // Ignore transient error
    }
  }, []);

  useEffect(() => {
    fetchMarket(symbol, timeframe);
  }, [symbol, timeframe, fetchMarket]);

  useEffect(() => {
    fetchMtf(symbol);
  }, [symbol, fetchMtf]);

  useEffect(() => {
    fetchWatchlist();
    fetchMacro();
    fetchProviders();
  }, [fetchWatchlist, fetchMacro, fetchProviders]);

  const effectiveBars = useMemo(() => marketData?.bars ?? [], [marketData]);

  const currentEffectivePrice = useMemo(() => {
    if (marketData?.latestPrice !== null && marketData?.latestPrice !== undefined) {
      return marketData.latestPrice;
    }
    if (effectiveBars.length > 0) return effectiveBars[effectiveBars.length - 1].close;
    return null;
  }, [effectiveBars, marketData]);

  // Compute Asian/London/NY session ranges strictly from 15m or 1H intraday bars
  const sessionRanges = useMemo(() => {
    const m15 = mtfRows.find((r) => r.timeframe === '15m')?.data;
    const h1 = mtfRows.find((r) => r.timeframe === '1H')?.data;
    const intradayBars =
      m15?.attribution.available && m15.bars.length > 0
        ? m15.bars
        : h1?.attribution.available && h1.bars.length > 0
          ? h1.bars
          : [];
    return computeSessionRanges(intradayBars);
  }, [mtfRows]);

  const observations = useMemo(
    () => buildTechnicalObservations(effectiveBars, marketData?.lastBarComplete === false),
    [effectiveBars, marketData?.lastBarComplete]
  );

  const runDailyBriefing = useCallback(
    async (focusQuestion?: string) => {
      setAiLoading(true);
      setAiError(null);
      if (navSection === 'chart') {
        setRightTab('ai');
        if (layoutMode === 'focus') setLayoutMode('standard');
      }

      const mtfSummaries = mtfRows.map(({ timeframe: tf, data }) => {
        const bars = data?.bars ?? [];
        if (!data || !data.attribution.available || bars.length < 25) {
          return {
            timeframe: tf,
            structureBias: 'Unavailable',
            emaAlignment: 'Unavailable',
            rsi14: null,
            keySupports: [],
            keyResistances: [],
            unfilledFvgs: [],
            liquidityLevels: [],
          };
        }
        const excludeForming = data.lastBarComplete === false;
        const st = detectMarketStructure(bars, 4, excludeForming);
        const e20 = computeEMA(bars, 20);
        const e50 = computeEMA(bars, 50);
        const rsi = computeRSI(bars, 14);
        const sr = detectSupportResistance(bars);
        const fvgs = detectFairValueGaps(bars, excludeForming).filter((f) => !f.mitigated);
        const liq = detectLiquidityLevels(bars, 4, excludeForming);

        return {
          timeframe: tf,
          structureBias: st.latestStructureBias,
          emaAlignment:
            e20.length && e50.length
              ? e20[e20.length - 1].value > e50[e50.length - 1].value
                ? 'Bullish (EMA20 > EMA50)'
                : 'Bearish (EMA20 < EMA50)'
              : 'Insufficient',
          rsi14: rsi.length ? Number(rsi[rsi.length - 1].value.toFixed(1)) : null,
          keySupports: sr.filter((s) => s.kind === 'Support').slice(0, 2).map((s) => Number(s.price.toFixed(2))),
          keyResistances: sr.filter((s) => s.kind === 'Resistance').slice(0, 2).map((s) => Number(s.price.toFixed(2))),
          unfilledFvgs: fvgs.slice(-3).map((f) => `${f.direction} ${f.bottom.toFixed(2)}–${f.top.toFixed(2)}`),
          liquidityLevels: liq.slice(-3).map((l) => `${l.kind} ${l.price.toFixed(2)} (${l.bias})`),
        };
      });

      const payload = {
        symbol,
        timeframe,
        userFocus: focusQuestion,
        spotAndProxies: {
          spotMid: fundamentals?.spotGold.mid ?? null,
          spotBid: fundamentals?.spotGold.bid ?? null,
          spotAsk: fundamentals?.spotGold.ask ?? null,
          spotSource: fundamentals?.spotGold.attribution.sourceName ?? 'Unavailable',
          spotDataType: fundamentals?.spotGold.attribution.dataType ?? 'unavailable',
          spotTimestamp: fundamentals?.spotGold.attribution.observationTimestamp ?? null,
          futuresPrice: fundamentals?.futuresGold.price ?? null,
          basisVsSpot: fundamentals?.futuresGold.basisVsSpot ?? null,
          gldPrice: fundamentals?.gldEtf.price ?? null,
        },
        marketContext: {
          available: Boolean(marketData?.attribution.available),
          sourceName: marketData?.attribution.sourceName ?? 'Unavailable',
          dataType: marketData?.attribution.dataType ?? 'unavailable',
          observationTimestamp: marketData?.attribution.observationTimestamp ?? null,
          latestPrice: currentEffectivePrice,
          changePct: marketData?.changePct ?? null,
          sessionRangeHigh: marketData?.sessionRange.high ?? null,
          sessionRangeLow: marketData?.sessionRange.low ?? null,
          currentSession: getCurrentMarketSession().label,
          barCount: effectiveBars.length,
          recentOhlcWindow: effectiveBars.slice(-12).map((b) => ({
            time: new Date(b.time * 1000).toISOString().slice(0, 16),
            open: Number(b.open.toFixed(2)),
            high: Number(b.high.toFixed(2)),
            low: Number(b.low.toFixed(2)),
            close: Number(b.close.toFixed(2)),
          })),
        },
        multiTimeframeTechnicals: mtfSummaries,
        sessionRanges: sessionRanges.map((s) => ({
          sessionName: s.sessionName,
          utcWindow: s.utcWindow,
          high: s.high !== null ? Number(s.high.toFixed(2)) : null,
          low: s.low !== null ? Number(s.low.toFixed(2)) : null,
          status: s.status,
        })),
        fundamentalBias: {
          bias: fundamentals?.fundamentalBias.bias ?? 'Unavailable',
          rationale: fundamentals?.fundamentalBias.rationale ?? 'Macro feed still loading',
          supportingEvidence: fundamentals?.fundamentalBias.supportingEvidence ?? [],
          conflictingEvidence: fundamentals?.fundamentalBias.conflictingEvidence ?? [],
        },
        macroFactors: (fundamentals?.factors ?? []).map((f) => ({
          name: f.name,
          latestDisplay: f.latestDisplay,
          previousDisplay: f.previousDisplay,
          changeDisplay: f.changeDisplay,
          latestDate: f.latestDate,
          sourceName: f.attribution.sourceName,
          available: f.attribution.available,
        })),
        cftcCot: {
          available: Boolean(fundamentals?.cftcCot.available),
          reportDate: fundamentals?.cftcCot.reportDate ?? null,
          managedMoneyNet: fundamentals?.cftcCot.managedMoneyNet ?? null,
          managedMoneyNetChange: fundamentals?.cftcCot.managedMoneyNetChange ?? null,
        },
        upcomingEvents: (fundamentals?.economicEvents ?? []).slice(0, 10).map((e) => ({
          isoTime: e.isoTime,
          event: e.event,
          consensus: e.consensus,
          previous: e.previous,
          actual: e.actual,
          impact: e.impact,
          source: e.source,
        })),
        newsHeadlines: (fundamentals?.news ?? []).slice(0, 8).map((n) => ({
          title: n.title,
          publisher: n.publisher,
          publishedAt: n.publishedAt,
          category: n.category,
        })),
      };

      try {
        const resp = await fetch('/api/research', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || `HTTP ${resp.status}`);
        setAiBriefing(data as AiDailyBriefingReport);
      } catch (err) {
        setAiError(err instanceof Error ? err.message : 'Unable to reach Gemini briefing endpoint.');
      } finally {
        setAiLoading(false);
      }
    },
    [
      symbol,
      timeframe,
      navSection,
      layoutMode,
      mtfRows,
      fundamentals,
      marketData,
      currentEffectivePrice,
      effectiveBars,
      sessionRanges,
    ]
  );

  // Global Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveTool('cursor');
        setIndicatorsOpen(false);
      }
      if (e.altKey && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        fetchMarket(symbol, timeframe, true);
        fetchMtf(symbol, true);
        fetchMacro(true);
      }
      if (e.altKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        runDailyBriefing();
      }
      if (e.altKey && ['1', '2', '3', '4', '5'].includes(e.key)) {
        e.preventDefault();
        const map: Record<string, NavSection> = {
          '1': 'overview',
          '2': 'chart',
          '3': 'quant',
          '4': 'watchlist',
          '5': 'settings',
        };
        setNavSection(map[e.key]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [symbol, timeframe, fetchMarket, fetchMtf, fetchMacro, runDailyBriefing]);

  const handleToggleOverlay = (key: keyof TechnicalOverlaysConfig) => {
    setOverlays((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Drawing CRUD
  const symbolDrawings = useMemo(
    () => drawings.filter((d) => d.symbol === symbol && d.timeframe === timeframe),
    [drawings, symbol, timeframe]
  );

  const handleAddDrawing = async (draft: Omit<ChartDrawing, 'id' | 'createdAt'>) => {
    const created: ChartDrawing = {
      ...draft,
      id: makeClientId('drw'),
      createdAt: new Date().toISOString(),
    };
    setDrawings((prev) => [...prev, created]);
    setActiveTool('cursor');
    if (user) {
      try {
        await saveUserDrawing(user.uid, created);
      } catch (err) {
        setFirestoreError(err instanceof Error ? err.message : 'Failed to save drawing');
      }
    }
  };

  const handleDeleteDrawing = async (id: string) => {
    setDrawings((prev) => prev.filter((d) => d.id !== id));
    if (user) {
      try {
        await deleteUserDrawing(user.uid, id);
      } catch (err) {
        setFirestoreError(err instanceof Error ? err.message : 'Failed to delete drawing');
      }
    }
  };

  const handleClearDrawings = async () => {
    const toRemove = symbolDrawings;
    setDrawings((prev) => prev.filter((d) => !(d.symbol === symbol && d.timeframe === timeframe)));
    if (user) {
      for (const d of toRemove) {
        try {
          await deleteUserDrawing(user.uid, d.id);
        } catch {
          // ignore
        }
      }
    }
  };

  const navItems: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: 'Daily Gold Overview', icon: Sun },
    { id: 'chart', label: 'Chart & Technicals', icon: LineChart },
    { id: 'quant', label: 'Quant Lab & Forecast', icon: FlaskConical },
    { id: 'watchlist', label: 'Watchlist & Provenance', icon: Activity },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const showChartControls = navSection === 'chart';

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0A0E17] text-slate-200 overflow-hidden select-none">
      {/* Compact Top Navigation Bar */}
      <header className="h-12 shrink-0 bg-[#0F1523] border-b border-slate-800/90 px-3.5 flex items-center justify-between gap-4 overflow-x-auto">
        <div className="flex items-center gap-3 shrink-0">
          <span className="text-sm font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
            MyQuantMetrics
          </span>
          <div className="h-4 w-px bg-slate-800" />

          <select
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            aria-label="Select Instrument"
            className="bg-[#0A0E17] border border-slate-700/80 rounded px-2.5 py-1 text-xs font-mono font-semibold text-amber-300 focus:outline-none focus:border-amber-400/60 cursor-pointer"
          >
            {INSTRUMENTS.map((inst) => (
              <option key={inst.symbol} value={inst.symbol}>
                {inst.label}
              </option>
            ))}
          </select>

          <div className="hidden lg:flex items-center gap-2 font-mono text-xs tabular-nums">
            <span className="font-semibold text-slate-100">
              {currentEffectivePrice !== null ? `$${currentEffectivePrice.toFixed(2)}` : '—'}
            </span>
            {marketData?.changePct !== null && marketData?.changePct !== undefined && (
              <span className={marketData.changePct >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                {marketData.changePct >= 0 ? '+' : ''}
                {marketData.changePct.toFixed(2)}%
              </span>
            )}
          </div>

          <div className="h-4 w-px bg-slate-800" />

          <div className="flex items-center bg-[#0A0E17] border border-slate-800 rounded p-0.5">
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf}
                onClick={() => setTimeframe(tf)}
                className={`px-2 py-1 text-[11px] font-mono rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  timeframe === tf
                    ? 'bg-cyan-500/20 text-cyan-300 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>
        </div>

        {/* Chart Tools (only displayed inside Chart view) */}
        {showChartControls && (
          <div className="flex items-center gap-2 shrink-0">
            {navSection === 'chart' && (
              <button
                onClick={() => setLayoutMode((m) => (m === 'standard' ? 'focus' : 'standard'))}
                className="px-2.5 py-1 text-[11px] font-medium bg-[#0A0E17] hover:bg-slate-800 text-slate-300 border border-slate-800 rounded flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LayoutPanelLeft className="w-3.5 h-3.5 text-cyan-400" />
                <span>{layoutMode === 'standard' ? 'Expanded' : 'Focus'}</span>
              </button>
            )}

            <div className="relative" ref={indicatorsMenuRef}>
              <button
                onClick={() => setIndicatorsOpen((o) => !o)}
                className={`px-2.5 py-1 text-[11px] font-medium border rounded flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  indicatorsOpen
                    ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-200'
                    : 'bg-[#0A0E17] hover:bg-slate-800 text-slate-300 border-slate-800'
                }`}
              >
                <Layers className="w-3.5 h-3.5 text-cyan-400" />
                <span>Overlays</span>
              </button>

              {indicatorsOpen && (
                <div className="fixed top-12 right-44 z-50 w-72 bg-[#141C2E] border border-slate-700/90 rounded-md shadow-2xl p-3 space-y-2 text-xs">
                  <div className="font-semibold text-slate-200 border-b border-slate-800 pb-1.5 flex items-center justify-between">
                    <span>Overlays & Oscillators</span>
                    <button
                      onClick={() => setOverlays(DEFAULT_OVERLAYS)}
                      className="text-[10px] text-cyan-400 hover:underline cursor-pointer"
                    >
                      Reset
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 max-h-72 overflow-y-auto">
                    {(
                      [
                        ['ema20', 'EMA 20'],
                        ['ema50', 'EMA 50'],
                        ['ema200', 'EMA 200'],
                        ['volume', 'Volume'],
                        ['rsi', 'RSI (14)'],
                        ['macd', 'MACD'],
                        ['atr', 'ATR (14)'],
                        ['supportResistance', 'S / R Pivots'],
                        ['fibonacci', 'Fibonacci'],
                        ['marketStructure', 'BOS / CHoCH'],
                        ['fairValueGaps', 'Fair Value Gaps'],
                        ['orderBlocks', 'Order Blocks'],
                        ['liquidity', 'Liquidity'],
                        ['crtRange', 'CRT Range'],
                      ] as Array<[keyof TechnicalOverlaysConfig, string]>
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        onClick={() => handleToggleOverlay(key)}
                        className={`px-2 py-1.5 rounded text-left text-[11px] border cursor-pointer transition-colors ${
                          overlays[key]
                            ? 'bg-cyan-500/20 border-cyan-500/45 text-cyan-200'
                            : 'bg-[#0A0E17] border-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center bg-[#0A0E17] border border-slate-800 rounded p-0.5 gap-0.5">
              {(
                [
                  { id: 'cursor', icon: MousePointer2, label: 'Crosshair' },
                  { id: 'trendline', icon: TrendingUp, label: 'Trendline' },
                  { id: 'horizontal', icon: Minus, label: 'Horizontal Level' },
                  { id: 'fib', icon: SlidersHorizontal, label: 'Fib Retracement' },
                  { id: 'range', icon: Ruler, label: 'Price Range' },
                  { id: 'note', icon: StickyNote, label: 'Annotation' },
                ] as const
              ).map((tool) => {
                const Icon = tool.icon;
                return (
                  <button
                    key={tool.id}
                    onClick={() => setActiveTool(tool.id)}
                    title={tool.label}
                    className={`p-1.5 rounded transition-colors cursor-pointer ${
                      activeTool === tool.id ? 'bg-cyan-500/25 text-cyan-300' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </button>
                );
              })}
              <button
                onClick={handleClearDrawings}
                title="Clear symbol drawings"
                className="p-1.5 rounded text-slate-400 hover:text-red-400 cursor-pointer"
              >
                <Eraser className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Right: Refresh + AI Daily Briefing CTA */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => {
              fetchMarket(symbol, timeframe, true);
              fetchMtf(symbol, true);
              fetchWatchlist(true);
              fetchMacro(true);
            }}
            className="p-1.5 text-slate-300 hover:text-white bg-[#0A0E17] border border-slate-800 rounded cursor-pointer"
            title="Refresh All Feeds (Alt+R)"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${marketLoading || fundamentalsLoading ? 'animate-spin text-cyan-400' : ''}`} />
          </button>

          <button
            onClick={() => runDailyBriefing()}
            disabled={aiLoading}
            className="px-3 py-1.5 text-xs font-semibold bg-amber-400 hover:bg-amber-300 text-slate-950 rounded flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{aiLoading ? 'Synthesizing...' : 'AI Daily Briefing'}</span>
          </button>
        </div>
      </header>

      {/* Main Body */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Compact Left Navigation Sidebar */}
        <nav
          className={`${
            sidebarCollapsed ? 'w-14' : 'w-56'
          } shrink-0 bg-[#0F1523] border-r border-slate-800/90 flex flex-col justify-between transition-all duration-150`}
        >
          <div className="p-2 space-y-1 overflow-y-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = navSection === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setNavSection(item.id)}
                  title={item.label}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-amber-400/12 text-amber-300 border border-amber-400/30'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/40 border border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}

            {/* Primary Gold & Macro Quick Strip */}
            {!sidebarCollapsed && watchlist.length > 0 && (
              <div className="pt-4 mt-3 border-t border-slate-800/80 space-y-1">
                <div className="px-2 text-[10px] font-semibold text-slate-500">Primary References</div>
                <div className="space-y-0.5">
                  {watchlist
                    .filter((w) => w.group !== 'optional_other')
                    .map((w) => (
                      <button
                        key={w.symbol}
                        onClick={() => {
                          setSymbol(w.symbol);
                          if (navSection !== 'chart') {
                            setNavSection('chart');
                          }
                        }}
                        className={`w-full px-2 py-1.5 rounded flex items-center justify-between text-[11px] cursor-pointer ${
                          w.symbol === symbol ? 'bg-slate-800/80 text-amber-300' : 'text-slate-300 hover:bg-slate-800/40'
                        }`}
                      >
                        <span className="font-mono font-semibold">{w.symbol}</span>
                        <span className="font-mono tabular-nums text-right">
                          {w.price !== null ? w.price.toFixed(2) : '—'}{' '}
                          <span className={w.changePct !== null && w.changePct >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                            {w.changePct !== null ? `${w.changePct >= 0 ? '+' : ''}${w.changePct.toFixed(1)}%` : ''}
                          </span>
                        </span>
                      </button>
                    ))}
                </div>
              </div>
            )}
          </div>

          <div className="p-2 border-t border-slate-800/80 flex items-center justify-between">
            {!sidebarCollapsed && (
              <span className="text-[10px] text-slate-500 px-1 truncate">
                {user ? 'Cloud Sync On' : 'Local Session'}
              </span>
            )}
            <button
              onClick={() => setSidebarCollapsed((c) => !c)}
              className="p-1.5 text-slate-400 hover:text-slate-200 rounded hover:bg-slate-800/50 cursor-pointer ml-auto"
              title={sidebarCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
            >
              {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>
          </div>
        </nav>

        {/* Active Module Viewport */}
        <main className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
          {navSection === 'overview' && (
            <DailyOverviewView
              fundamentals={fundamentals}
              fundamentalsLoading={fundamentalsLoading}
              fundamentalsError={fundamentalsError}
              activeMarket={marketData}
              mtfRows={mtfRows}
              mtfLoading={mtfLoading}
              sessionRanges={sessionRanges}
              aiBriefing={aiBriefing}
              aiLoading={aiLoading}
              aiError={aiError}
              onRefreshAll={() => {
                fetchMarket(symbol, timeframe, true);
                fetchMtf(symbol, true);
                fetchMacro(true);
                fetchWatchlist(true);
              }}
              onRunBriefing={(focus) => runDailyBriefing(focus)}
              onOpenChart={(sym, tf) => {
                setSymbol(sym);
                if (tf) setTimeframe(tf);
                setNavSection('chart');
                setChartTab('canvas');
              }}
            />
          )}

          {navSection === 'chart' && (
            <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
              <div className="shrink-0 bg-[#0B101B] border-b border-slate-800/80 px-4 py-1.5 flex items-center gap-2">
                <button
                  onClick={() => setChartTab('canvas')}
                  className={`px-3 py-1 text-xs font-medium rounded cursor-pointer flex items-center gap-1.5 ${
                    chartTab === 'canvas' ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <LineChart className="w-3.5 h-3.5" />
                  Interactive Chart
                </button>
                <button
                  onClick={() => setChartTab('audit')}
                  className={`px-3 py-1 text-xs font-medium rounded cursor-pointer flex items-center gap-1.5 ${
                    chartTab === 'audit' ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Compass className="w-3.5 h-3.5" />
                  MTF Alignment, Sessions & Detection Rules
                </button>
              </div>

              {chartTab === 'canvas' ? (
                <div className="flex-1 flex flex-col min-h-0 overflow-y-auto p-2.5 gap-3">
                  <div
                    className={
                      layoutMode === 'focus'
                        ? 'w-full flex-1 flex flex-col min-h-[calc(100vh-116px)]'
                        : 'w-full flex flex-col h-[calc(100vh-135px)] min-h-[560px] shrink-0'
                    }
                  >
                    <TradingChart
                      marketData={marketData}
                      loading={marketLoading}
                      overlays={overlays}
                      activeTool={activeTool}
                      drawings={symbolDrawings}
                      onAddDrawing={handleAddDrawing}
                      onDeleteDrawing={handleDeleteDrawing}
                      onRetry={() => fetchMarket(symbol, timeframe, true)}
                    />
                  </div>

                  {layoutMode !== 'focus' && (
                    <div className="w-full shrink-0">
                      <RightSidebar
                        activeTab={rightTab}
                        onTabChange={setRightTab}
                        marketData={marketData}
                        fundamentals={fundamentals}
                        observations={observations}
                        aiReport={aiBriefing}
                        aiLoading={aiLoading}
                        aiError={aiError}
                        onRunAiResearch={runDailyBriefing}
                        providerStatus={providerStatus}
                      />
                    </div>
                  )}
                </div>
              ) : (
                <TechnicalWorkspaceView
                  marketData={marketData}
                  mtfRows={mtfRows}
                  mtfLoading={mtfLoading}
                  onRefreshMtf={() => fetchMtf(symbol, true)}
                  sessionRanges={sessionRanges}
                  overlays={overlays}
                  onToggleOverlay={handleToggleOverlay}
                  onSelectTimeframe={(tf) => {
                    setTimeframe(tf);
                    setChartTab('canvas');
                  }}
                />
              )}
            </div>
          )}

          {navSection === 'quant' && (
            <QuantLabView
              marketData={marketData}
              fundamentals={fundamentals}
              mtfRows={mtfRows}
              sessionRanges={sessionRanges}
            />
          )}

          {navSection === 'watchlist' && (
            <MarketWatchView
              items={watchlist}
              loading={watchlistLoading}
              activeSymbol={symbol}
              fundamentals={fundamentals}
              onSelectSymbol={(sym) => {
                setSymbol(sym);
                setNavSection('chart');
                setChartTab('canvas');
              }}
              onRefresh={() => {
                fetchWatchlist(true);
                fetchMacro(true);
              }}
            />
          )}

          {navSection === 'settings' && (
            <SettingsView
              user={user}
              firestoreConnected={firestoreConnected}
              firestoreError={firestoreError}
              onSignIn={async () => {
                try {
                  await signInWithGoogle();
                } catch (err) {
                  setFirestoreError(err instanceof Error ? err.message : 'Google Sign-In failed');
                }
              }}
              onSignOut={() => signOutFirebase()}
              providerStatus={providerStatus}
              onRefreshProviders={fetchProviders}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <TerminalErrorBoundary>
      <QuantDeskApp />
    </TerminalErrorBoundary>
  );
}

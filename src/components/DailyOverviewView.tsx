import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import type {
  AiDailyBriefingReport,
  FundamentalsResponse,
  MarketSeriesResponse,
  SessionRangeSummary,
  Timeframe,
} from '../types/terminal';
import {
  TECHNICAL_DETECTION_RULES,
  computeATR,
  computeCrtRange,
  computeEMA,
  computeRSI,
  detectFairValueGaps,
  detectLiquidityLevels,
  detectMarketStructure,
  detectOrderBlocks,
  detectSupportResistance,
  getCurrentMarketSession,
} from '../utils/technicalAnalysis';

export interface MtfSummaryRow {
  timeframe: Timeframe;
  data: MarketSeriesResponse | null;
}

interface DailyOverviewViewProps {
  fundamentals: FundamentalsResponse | null;
  fundamentalsLoading: boolean;
  fundamentalsError?: string | null;
  activeMarket: MarketSeriesResponse | null;
  mtfRows: MtfSummaryRow[];
  mtfLoading: boolean;
  sessionRanges: SessionRangeSummary[];
  aiBriefing: AiDailyBriefingReport | null;
  aiLoading: boolean;
  aiError: string | null;
  onRefreshAll: () => void;
  onRunBriefing: (focusQuestion?: string) => void;
  onOpenChart: (symbol: string, timeframe?: Timeframe) => void;
}

function formatDualTime(iso: string | null | undefined): { utc: string; local: string } {
  if (!iso) return { utc: 'Unavailable', local: 'Unavailable' };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { utc: iso, local: iso };
  const utc = `${d.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
  const local = d.toLocaleString(undefined, {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  });
  return { utc, local };
}

function biasTextColor(bias: string): string {
  if (bias === 'Bullish') return 'text-emerald-400';
  if (bias === 'Bearish') return 'text-red-400';
  if (bias === 'Mixed') return 'text-amber-300';
  return 'text-slate-300';
}

function freshnessColor(kind: string): string {
  if (kind === 'live') return 'text-emerald-400';
  if (kind === 'delayed') return 'text-amber-300';
  if (kind === 'historical') return 'text-cyan-300';
  return 'text-red-400';
}

export const DailyOverviewView: React.FC<DailyOverviewViewProps> = ({
  fundamentals,
  fundamentalsLoading,
  fundamentalsError,
  activeMarket,
  mtfRows,
  mtfLoading,
  sessionRanges,
  aiBriefing,
  aiLoading,
  aiError,
  onRefreshAll,
  onRunBriefing,
  onOpenChart,
}) => {
  const [showProvenanceDetails, setShowProvenanceDetails] = useState(false);
  const [showAllFactors, setShowAllFactors] = useState(false);
  const [showAuditRules, setShowAuditRules] = useState(false);
  const [calendarImpactFilter, setCalendarImpactFilter] = useState<'ALL' | 'HIGH_MED'>('ALL');
  const [newsCategory, setNewsCategory] = useState<'All' | 'Gold Catalysts' | 'Federal Reserve' | 'Geopolitics'>('All');
  const [briefingFocus, setBriefingFocus] = useState('');

  const sessionNow = useMemo(() => getCurrentMarketSession(), []);
  const userTz = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local', []);

  const spot = fundamentals?.spotGold;

  const primaryMacroStrip = useMemo(() => {
    const ids = ['dxy', 'tips_real_yield', 'dgs10', 'dgs2', 'fed_policy', 'vix'];
    return ids
      .map((id) => fundamentals?.factors.find((f) => f.id === id))
      .filter((f): f is NonNullable<typeof f> => Boolean(f));
  }, [fundamentals]);

  const mtfAnalysis = useMemo(() => {
    return mtfRows.map(({ timeframe, data }) => {
      const bars = data?.bars ?? [];
      if (!data || !data.attribution.available || bars.length < 25) {
        return {
          timeframe,
          available: false,
          error: data?.attribution.error ?? 'Insufficient bars',
          structureBias: 'Neutral' as const,
          latestSwingLabel: 'Unavailable',
          bosCount: 0,
          chochCount: 0,
          emaTrend: 'Unavailable',
          rsi: null as number | null,
          atr: null as number | null,
          supports: [] as number[],
          resistances: [] as number[],
          fvgs: [] as ReturnType<typeof detectFairValueGaps>,
          obs: [] as ReturnType<typeof detectOrderBlocks>,
          liquidity: [] as ReturnType<typeof detectLiquidityLevels>,
          crtStatus: 'Unavailable',
        };
      }
      const excludeForming = data.lastBarComplete === false;
      const st = detectMarketStructure(bars, 4, excludeForming);
      const sr = detectSupportResistance(bars);
      const fvgs = detectFairValueGaps(bars, excludeForming);
      const obs = detectOrderBlocks(bars, excludeForming);
      const liq = detectLiquidityLevels(bars, 4, excludeForming);
      const crt = computeCrtRange(bars, excludeForming);
      const ema20 = computeEMA(bars, 20);
      const ema50 = computeEMA(bars, 50);
      const rsi = computeRSI(bars, 14);
      const atr = computeATR(bars, 14);

      const e20 = ema20[ema20.length - 1]?.value;
      const e50 = ema50[ema50.length - 1]?.value;
      const latestMarkers = st.markers.slice(-3).map((m) => m.text).join(' · ');

      return {
        timeframe,
        available: true,
        error: null,
        structureBias: st.latestStructureBias,
        latestSwingLabel: latestMarkers || 'Consolidating',
        bosCount: st.bosCount,
        chochCount: st.chochCount,
        emaTrend: e20 !== undefined && e50 !== undefined ? (e20 > e50 ? 'EMA20 > EMA50' : 'EMA20 < EMA50') : 'N/A',
        rsi: rsi[rsi.length - 1]?.value ?? null,
        atr: atr[atr.length - 1]?.value ?? null,
        supports: sr.filter((s) => s.kind === 'Support').slice(0, 2).map((s) => s.price),
        resistances: sr.filter((s) => s.kind === 'Resistance').slice(0, 2).map((s) => s.price),
        fvgs,
        obs,
        liquidity: liq,
        crtStatus: crt?.status ?? 'N/A',
      };
    });
  }, [mtfRows]);

  const calendarEvents = useMemo(() => {
    const list = fundamentals?.economicEvents ?? [];
    if (calendarImpactFilter === 'HIGH_MED') {
      return list.filter((e) => e.impact === 'High' || e.impact === 'Medium');
    }
    return list;
  }, [fundamentals, calendarImpactFilter]);

  const filteredNews = useMemo(() => {
    const list = fundamentals?.news ?? [];
    if (newsCategory === 'All') return list.slice(0, 8);
    return list.filter((n) => n.category === newsCategory).slice(0, 8);
  }, [fundamentals, newsCategory]);

  const displayedFactors = useMemo(() => {
    const all = fundamentals?.factors ?? [];
    return showAllFactors ? all : all.slice(0, 8);
  }, [fundamentals, showAllFactors]);

  return (
    <div className="flex-1 overflow-y-auto bg-[#0A0E17] text-slate-200">
      <div className="max-w-[1440px] mx-auto p-5 space-y-6">
        {fundamentalsError && (
          <div className="p-3 rounded-md bg-red-500/10 border border-red-500/30 text-xs text-red-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Macro feed notice: {fundamentalsError}</span>
          </div>
        )}
        {/* A. MARKET SNAPSHOT */}
        <section className="bg-[#0F1523] border border-slate-800/90 rounded-md p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span className="font-medium text-amber-300">Primary Instrument · XAU/USD</span>
                <span aria-hidden="true">·</span>
                <span>{sessionNow.label} ({sessionNow.utcWindow})</span>
                <span aria-hidden="true">·</span>
                <span className={`font-mono uppercase ${freshnessColor(spot?.attribution.dataType ?? 'unavailable')}`}>
                  {(spot?.attribution.dataType ?? 'unavailable').toUpperCase()}
                </span>
              </div>
              <div className="flex flex-wrap items-baseline gap-4 pt-1">
                <h1 className="text-3xl font-semibold tracking-tight font-mono tabular-nums text-slate-50">
                  {spot?.mid !== null && spot?.mid !== undefined
                    ? `$${spot.mid.toFixed(2)}`
                    : activeMarket?.latestPrice !== null && activeMarket?.latestPrice !== undefined
                      ? `$${activeMarket.latestPrice.toFixed(2)}`
                      : 'Unavailable'}
                </h1>
                {activeMarket?.changePct !== null && activeMarket?.changePct !== undefined && (
                  <span
                    className={`text-sm font-mono tabular-nums font-semibold ${
                      activeMarket.changePct >= 0 ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {activeMarket.changePct >= 0 ? '+' : ''}
                    {activeMarket.changePct.toFixed(2)}% ({activeMarket.changeAbs !== null ? `${activeMarket.changeAbs >= 0 ? '+' : ''}$${activeMarket.changeAbs.toFixed(2)}` : '—'})
                    {activeMarket.symbol === 'XAUUSD' && (
                      <span className="ml-1.5 text-[11px] font-normal text-slate-400">(GC=F proxy 1D chg)</span>
                    )}
                  </span>
                )}
                {spot?.bid !== null && spot?.bid !== undefined && spot?.ask !== null && spot?.ask !== undefined && (
                  <span className="text-xs font-mono tabular-nums text-slate-400">
                    Bid ${spot.bid.toFixed(2)} / Ask ${spot.ask.toFixed(2)} (Spread ${spot.spread?.toFixed(2)})
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => onOpenChart('XAUUSD', '1H')}
                className="px-3.5 py-2 text-xs font-medium bg-[#141C2E] hover:bg-slate-800 text-slate-100 border border-slate-700/80 rounded cursor-pointer whitespace-nowrap shrink-0"
              >
                Open Interactive Chart
              </button>
              <button
                onClick={onRefreshAll}
                disabled={fundamentalsLoading}
                className="px-3.5 py-2 text-xs font-medium bg-[#141C2E] hover:bg-slate-800 text-slate-200 border border-slate-700/80 rounded flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${fundamentalsLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <button
                onClick={() => onRunBriefing(briefingFocus.trim() || undefined)}
                disabled={aiLoading}
                className="px-4 py-2 text-xs font-semibold bg-amber-400 hover:bg-amber-300 text-slate-950 rounded flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {aiLoading ? 'Synthesizing...' : 'Generate AI Daily Briefing'}
              </button>
            </div>
          </div>


          {/* Provenance & Data Audit Bar (Expandable) */}
          <div className="pt-2 border-t border-slate-800/60 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <div>
              <span>Source: {spot?.attribution.sourceName ?? 'Unavailable'}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>OHLC Proxy: COMEX GC=F ({activeMarket?.attribution.dataType.toUpperCase() ?? 'N/A'})</span>
            </div>
            <button
              onClick={() => setShowProvenanceDetails((v) => !v)}
              className="text-cyan-300 hover:underline flex items-center gap-1 cursor-pointer"
            >
              {showProvenanceDetails ? 'Hide Feed Provenance' : 'Inspect Provenance & Limitations'}
              {showProvenanceDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>

          {showProvenanceDetails && (
            <div className="pt-2 border-t border-slate-800/60 grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px] text-slate-300">
              <div>
                <div className="text-slate-400 font-medium">Spot XAU/USD Feed</div>
                <div>Provider: {spot?.attribution.sourceName}</div>
                <div>Update: {spot?.attribution.updateFrequency}</div>
                <div className="text-slate-400 mt-0.5">{spot?.attribution.knownLimitations}</div>
              </div>
              <div>
                <div className="text-slate-400 font-medium">Intraday / Daily Chart OHLC</div>
                <div>Provider: {activeMarket?.attribution.sourceName}</div>
                <div>Timezone: {activeMarket?.attribution.timezone}</div>
                <div className="text-slate-400 mt-0.5">{activeMarket?.attribution.knownLimitations}</div>
              </div>
              <div>
                <div className="text-slate-400 font-medium">Spot vs Futures vs ETF</div>
                <div className="text-slate-400 mt-0.5">
                  Spot XAU/USD is OTC bullion quote; GC=F is COMEX futures carrying cost-of-carry & roll basis; GLD is an equity ETF (~1/10 oz minus fees).
                </div>
              </div>
            </div>
          )}
        </section>

        {/* PRIMARY MACRO REFERENCE STRIP */}
        <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          {primaryMacroStrip.map((f) => (
            <div key={f.id} className="bg-[#0F1523] border border-slate-800/80 rounded-md p-3 space-y-1">
              <div className="flex items-center justify-between gap-1 text-[11px] text-slate-400">
                <span className="truncate">{f.name}</span>
                <span className={`font-medium shrink-0 ${biasTextColor(f.goldBiasSignal)}`}>
                  {f.goldBiasSignal}
                </span>
              </div>
              <div className="text-base font-mono font-semibold tabular-nums text-slate-100 truncate">
                {f.latestDisplay}
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
                <span>{f.changeDisplay}</span>
                <span>{f.latestDate ?? 'N/A'}</span>
              </div>
            </div>
          ))}
        </section>

        {/* D. FUNDAMENTAL BIAS & F. AI DAILY BRIEFING */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Fundamental Bias Card (4 cols) */}
          <section className="xl:col-span-4 bg-[#0F1523] border border-slate-800/80 rounded-md p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-800/80 pb-3">
              <div>
                <div className="text-xs text-slate-400">Fundamental Bias (Gold)</div>
                <h2 className={`text-2xl font-semibold mt-0.5 ${biasTextColor(fundamentals?.fundamentalBias.bias ?? 'Neutral')}`}>
                  {fundamentals?.fundamentalBias.bias ?? 'Loading...'}
                </h2>
              </div>
              {fundamentals?.cftcCot.available && (
                <div className="text-right text-[11px] font-mono tabular-nums text-slate-400">
                  <div>CFTC MM Net</div>
                  <div className="text-slate-200 font-semibold">
                    {fundamentals.cftcCot.managedMoneyNet?.toLocaleString() ?? 'N/A'}
                  </div>
                  <div>{fundamentals.cftcCot.reportDate}</div>
                </div>
              )}
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              {fundamentals?.fundamentalBias.rationale ?? 'Evaluating real yields, DXY, Treasury curve, and CFTC positioning...'}
            </p>

            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-emerald-400">Supporting Evidence</h3>
              <ul className="space-y-1.5 text-xs text-slate-300 list-disc pl-4">
                {(fundamentals?.fundamentalBias.supportingEvidence ?? []).slice(0, 4).map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-800/70">
              <h3 className="text-xs font-semibold text-amber-300">Conflicting Information & Caveats</h3>
              <ul className="space-y-1.5 text-xs text-slate-300 list-disc pl-4">
                {(fundamentals?.fundamentalBias.conflictingEvidence ?? []).slice(0, 4).map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          </section>

          {/* AI Daily Briefing (8 cols) */}
          <section className="xl:col-span-8 bg-[#0F1523] border border-slate-800/80 rounded-md p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
              <div>
                <h2 className="text-base font-semibold text-slate-100">AI Daily Gold Briefing</h2>
                <div className="text-[11px] text-slate-400">
                  {aiBriefing
                    ? `Generated ${formatDualTime(aiBriefing.generatedAt).utc} · ${aiBriefing.modelName}`
                    : 'Grounded 9-point daily synthesis using only retrieved market, technical, macro, and calendar data.'}
                </div>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onRunBriefing(briefingFocus.trim() || undefined);
                }}
                className="flex items-center gap-2 w-full sm:w-auto"
              >
                <input
                  type="text"
                  value={briefingFocus}
                  onChange={(e) => setBriefingFocus(e.target.value)}
                  placeholder="Optional focus (e.g. TIPS vs DXY divergence)..."
                  maxLength={300}
                  className="bg-[#0A0E17] border border-slate-700/80 rounded px-3 py-1.5 text-xs text-slate-200 w-full sm:w-64 focus:outline-none focus:border-amber-400/60"
                />
                <button
                  type="submit"
                  disabled={aiLoading}
                  className="px-3.5 py-1.5 text-xs font-medium bg-amber-400/15 hover:bg-amber-400/25 text-amber-300 border border-amber-400/35 rounded cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  {aiLoading ? 'Running...' : 'Synthesize'}
                </button>
              </form>
            </div>

            {aiError && (
              <div className="p-3 rounded bg-red-500/10 border border-red-500/30 text-xs text-red-300 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{aiError}</span>
              </div>
            )}

            {!aiBriefing && !aiLoading && !aiError && (
              <div className="py-8 text-center space-y-2 text-xs text-slate-400">
                <p>
                  Click <span className="text-amber-300 font-medium">Generate AI Daily Briefing</span> to synthesize all 9 daily questions without fabricated probabilities or ungrounded forecasts.
                </p>
              </div>
            )}

            {aiLoading && (
              <div className="space-y-3 py-4 animate-pulse">
                <div className="h-4 bg-slate-800 rounded w-3/4" />
                <div className="h-4 bg-slate-800 rounded w-full" />
                <div className="h-4 bg-slate-800 rounded w-5/6" />
              </div>
            )}

            {aiBriefing && !aiLoading && (
              <div className="space-y-4 text-xs leading-relaxed">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <h3 className="font-semibold text-cyan-300">1. What Happened in the Market</h3>
                    <p className="text-slate-300">{aiBriefing.whatHappened}</p>
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-semibold text-cyan-300">2. Major Drivers of Gold</h3>
                    <ul className="list-disc pl-4 space-y-1 text-slate-300">
                      {aiBriefing.majorDriversOfGold.map((d, idx) => (
                        <li key={idx}>{d}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-800/70">
                  <div className="space-y-1">
                    <h3 className="font-semibold text-slate-200">
                      3. Fundamental Bias:{' '}
                      <span className={biasTextColor(aiBriefing.currentFundamentalBias.rating)}>
                        {aiBriefing.currentFundamentalBias.rating}
                      </span>
                    </h3>
                    <p className="text-slate-300">{aiBriefing.currentFundamentalBias.summary}</p>
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-semibold text-slate-200">
                      4. Technical Bias:{' '}
                      <span className={biasTextColor(aiBriefing.currentTechnicalBias.rating)}>
                        {aiBriefing.currentTechnicalBias.rating}
                      </span>
                    </h3>
                    <p className="text-slate-300">{aiBriefing.currentTechnicalBias.summary}</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-800/70">
                  <div className="space-y-2">
                    <h3 className="font-semibold text-emerald-400">5. Bullish Scenarios (Conditional)</h3>
                    {aiBriefing.bullishScenarios.map((s, idx) => (
                      <div key={idx} className="p-2.5 rounded bg-[#0A0E17] border border-emerald-500/20 space-y-1">
                        <div className="font-semibold text-slate-100">{s.title}</div>
                        <p className="text-slate-300">{s.thesis}</p>
                        <div className="text-[11px] font-mono text-slate-400">
                          Levels: {s.keyLevels} · Invalidation: {s.invalidation}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="space-y-2">
                    <h3 className="font-semibold text-red-400">6. Bearish Scenarios (Conditional)</h3>
                    {aiBriefing.bearishScenarios.map((s, idx) => (
                      <div key={idx} className="p-2.5 rounded bg-[#0A0E17] border border-red-500/20 space-y-1">
                        <div className="font-semibold text-slate-100">{s.title}</div>
                        <p className="text-slate-300">{s.thesis}</p>
                        <div className="text-[11px] font-mono text-slate-400">
                          Levels: {s.keyLevels} · Invalidation: {s.invalidation}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-slate-800/70">
                  <div className="space-y-1">
                    <h3 className="font-semibold text-cyan-300">7. Events That Could Change Outlook</h3>
                    <ul className="list-disc pl-4 space-y-1 text-slate-300">
                      {aiBriefing.eventsThatCouldChangeOutlook.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-semibold text-amber-300">8. Conflicting Evidence</h3>
                    <ul className="list-disc pl-4 space-y-1 text-slate-300">
                      {aiBriefing.conflictingEvidence.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-semibold text-slate-300">9. Missing or Delayed Data</h3>
                    <ul className="list-disc pl-4 space-y-1 text-slate-400">
                      {aiBriefing.missingOrDelayedData.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-800/60 text-[11px] text-slate-400 flex flex-wrap justify-between gap-2">
                  <span>{aiBriefing.disclaimer}</span>
                  <span className="font-mono">{aiBriefing.citedSources.length} cited sources</span>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* E. TECHNICAL BIAS & SESSION LEVELS */}
        <section className="bg-[#0F1523] border border-slate-800/80 rounded-md p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Technical Bias & Session Structure ({activeMarket?.symbol ?? 'XAUUSD'})
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Multi-timeframe non-repainting structure (L=4 confirmation), S/R, FVGs, liquidity sweeps, and UTC trading session highs/lows.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {mtfLoading && <RefreshCw className="w-3.5 h-3.5 text-cyan-400 animate-spin" />}
              <button
                onClick={() => setShowAuditRules((v) => !v)}
                className="px-3 py-1.5 text-xs font-medium bg-[#0A0E17] hover:bg-slate-800 text-cyan-300 border border-slate-800 rounded cursor-pointer"
              >
                {showAuditRules ? 'Hide Detection Rules' : 'Detection Rules & Confirmation Audit'}
              </button>
            </div>
          </div>

          {/* Asian, London, New York Session Highs/Lows */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {sessionRanges.map((s) => (
              <div key={s.sessionName} className="p-3 rounded bg-[#0A0E17] border border-slate-800/80 space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-200">{s.sessionName} Session</span>
                  <span className="text-[11px] font-mono text-slate-400">{s.utcWindow}</span>
                </div>
                <div className="font-mono tabular-nums text-slate-100">
                  {s.high !== null && s.low !== null
                    ? `H $${s.high.toFixed(2)} · L $${s.low.toFixed(2)}`
                    : 'Unavailable (needs intraday bars)'}
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono tabular-nums">
                  <span>Range: {s.range !== null ? `$${s.range.toFixed(2)}` : 'N/A'}</span>
                  <span>{s.dateLabel} · {s.status}</span>
                </div>
              </div>
            ))}
          </div>

          {/* Multi-Timeframe Table: 1D, 4H, 1H, 15m */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-[11px] text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2 pr-3 font-medium">TF</th>
                  <th className="py-2 pr-3 font-medium">Structure Bias</th>
                  <th className="py-2 pr-3 font-medium">Recent Swing / BOS</th>
                  <th className="py-2 pr-3 font-medium">EMA / RSI(14)</th>
                  <th className="py-2 pr-3 font-medium">Key Support / Resistance</th>
                  <th className="py-2 pr-3 font-medium">Active FVGs & Liquidity</th>
                  <th className="py-2 font-medium text-right">Chart</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 tabular-nums">
                {mtfAnalysis.map((row) => (
                  <tr key={row.timeframe} className="hover:bg-slate-800/25">
                    <td className="py-2.5 pr-3 font-mono font-semibold text-amber-300">{row.timeframe}</td>
                    <td className={`py-2.5 pr-3 font-semibold ${biasTextColor(row.structureBias)}`}>
                      {row.available ? row.structureBias : 'Unavailable'}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-300">
                      {row.available ? `${row.latestSwingLabel} (${row.bosCount} BOS)` : row.error}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-300">
                      {row.available
                        ? `${row.emaTrend} · RSI ${row.rsi !== null ? row.rsi.toFixed(1) : 'N/A'}`
                        : '—'}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-300">
                      {row.available
                        ? `S: ${row.supports.map((v) => v.toFixed(1)).join(', ') || '—'} · R: ${row.resistances.map((v) => v.toFixed(1)).join(', ') || '—'}`
                        : '—'}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-400">
                      {row.available
                        ? `${row.fvgs.filter((f) => !f.mitigated).length} unfilled FVG · ${row.liquidity.length} liq`
                        : '—'}
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        onClick={() => onOpenChart(activeMarket?.symbol ?? 'XAUUSD', row.timeframe)}
                        className="px-2.5 py-1 text-[11px] text-cyan-300 hover:underline cursor-pointer"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {showAuditRules && (
            <div className="pt-3 border-t border-slate-800/80 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-[11px]">
              {TECHNICAL_DETECTION_RULES.map((spec) => (
                <div key={spec.id} className="p-3 rounded bg-[#0A0E17] border border-slate-800 space-y-1">
                  <div className="font-semibold text-slate-200">{spec.name}</div>
                  <div className="text-cyan-300 font-mono text-[10px]">{spec.repaintingProfile}</div>
                  <p className="text-slate-300">{spec.rule}</p>
                  <p className="text-slate-500">Limitation: {spec.caveat}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* B. FUNDAMENTAL OVERVIEW & C. ECONOMIC CALENDAR */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Fundamental Overview (6 cols) */}
          <section className="xl:col-span-6 bg-[#0F1523] border border-slate-800/80 rounded-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
              <div>
                <h2 className="text-base font-semibold text-slate-100">Fundamental Drivers & Catalysts</h2>
                <p className="text-[11px] text-slate-400">
                  Official Federal Reserve, FRED, BLS, BEA, US Treasury, and CFTC data feeds.
                </p>
              </div>
              <button
                onClick={() => setShowAllFactors((v) => !v)}
                className="text-xs text-cyan-300 hover:underline cursor-pointer"
              >
                {showAllFactors ? 'Show Compact' : `Show All (${fundamentals?.factors.length ?? 0})`}
              </button>
            </div>

            <div className="divide-y divide-slate-800/70">
              {displayedFactors.map((f) => (
                <div key={f.id} className="py-2.5 flex items-start justify-between gap-4 text-xs">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-slate-100">{f.name}</span>
                      <span className={`text-[11px] font-medium ${biasTextColor(f.goldBiasSignal)}`}>
                        {f.goldBiasSignal}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">{f.goldImpactExplanation}</p>
                    <div className="text-[10px] text-slate-500 font-mono">
                      {f.attribution.sourceName} · {f.attribution.updateFrequency} · {f.latestDate ?? 'Unavailable'}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <div className={`font-semibold ${f.attribution.available ? 'text-slate-100' : 'text-amber-400'}`}>
                      {f.latestDisplay}
                    </div>
                    <div className="text-[11px] text-slate-400">{f.changeDisplay}</div>
                  </div>
                </div>
              ))}
            </div>

            {/* Geopolitical & Gold-Specific Headlines */}
            <div className="pt-3 border-t border-slate-800/80 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-slate-200">Gold Catalysts, Fed & Geopolitical Headlines</h3>
                <div className="flex items-center gap-1">
                  {(['All', 'Gold Catalysts', 'Federal Reserve', 'Geopolitics'] as const).map((cat) => (
                    <button
                      key={cat}
                      onClick={() => setNewsCategory(cat)}
                      className={`px-2 py-1 text-[11px] rounded cursor-pointer ${
                        newsCategory === cat
                          ? 'bg-cyan-500/20 text-cyan-300'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {cat === 'Gold Catalysts' ? 'Gold' : cat === 'Federal Reserve' ? 'Fed' : cat}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 max-h-56 overflow-y-auto">
                {filteredNews.length === 0 ? (
                  <div className="text-xs text-slate-500 py-3">No matching headlines returned by news adapters.</div>
                ) : (
                  filteredNews.map((n) => (
                    <a
                      key={n.id}
                      href={n.url}
                      target="_blank"
                      rel="noreferrer"
                      className="block p-2 rounded hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2 text-xs text-slate-200">
                        <span>{n.title}</span>
                        <ExternalLink className="w-3 h-3 text-slate-500 shrink-0 mt-0.5" />
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        {n.category} · {n.publisher} · {formatDualTime(n.publishedAt).utc}
                      </div>
                    </a>
                  ))
                )}
              </div>
            </div>
          </section>

          {/* C. Economic Calendar (6 cols) */}
          <section className="xl:col-span-6 bg-[#0F1523] border border-slate-800/80 rounded-md p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
              <div>
                <h2 className="text-base font-semibold text-slate-100">Economic Calendar (UTC & {userTz})</h2>
                <p className="text-[11px] text-slate-400">{fundamentals?.economicCalendarNote}</p>
              </div>
              <div className="flex items-center gap-1 bg-[#0A0E17] p-0.5 rounded border border-slate-800">
                <button
                  onClick={() => setCalendarImpactFilter('ALL')}
                  className={`px-2.5 py-1 text-[11px] rounded cursor-pointer ${
                    calendarImpactFilter === 'ALL' ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400'
                  }`}
                >
                  All
                </button>
                <button
                  onClick={() => setCalendarImpactFilter('HIGH_MED')}
                  className={`px-2.5 py-1 text-[11px] rounded cursor-pointer ${
                    calendarImpactFilter === 'HIGH_MED' ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400'
                  }`}
                >
                  High / Med
                </button>
              </div>
            </div>

            {calendarEvents.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                {fundamentals?.calendarAttribution.available === false
                  ? 'Economic calendar provider unavailable; no event schedules or consensus numbers fabricated.'
                  : 'No events matched the selected impact filter for the current week.'}
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-[11px] text-slate-400 border-b border-slate-800 sticky top-0 bg-[#0F1523]">
                    <tr>
                      <th className="py-2 pr-2 font-medium">Time (UTC / Local)</th>
                      <th className="py-2 pr-2 font-medium">Event</th>
                      <th className="py-2 pr-2 font-medium">Impact</th>
                      <th className="py-2 pr-2 font-medium text-right">Prev</th>
                      <th className="py-2 pr-2 font-medium text-right">Consensus</th>
                      <th className="py-2 font-medium text-right">Actual</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 tabular-nums">
                    {calendarEvents.map((ev) => {
                      const times = formatDualTime(ev.isoTime);
                      return (
                        <tr key={ev.id} className="hover:bg-slate-800/25">
                          <td className="py-2 pr-2 font-mono text-[10px] text-slate-300 whitespace-nowrap">
                            <div>{times.utc}</div>
                            <div className="text-slate-500">{times.local}</div>
                          </td>
                          <td className="py-2 pr-2">
                            <div className="text-slate-100 font-medium">{ev.event}</div>
                            <div className="text-[10px] text-slate-500">
                              {ev.country} · {ev.source}
                            </div>
                          </td>
                          <td
                            className={`py-2 pr-2 text-[11px] font-medium ${
                              ev.impact === 'High'
                                ? 'text-red-400'
                                : ev.impact === 'Medium'
                                  ? 'text-amber-300'
                                  : 'text-slate-400'
                            }`}
                          >
                            {ev.impact}
                          </td>
                          <td className="py-2 pr-2 text-right font-mono text-slate-400">{ev.previous}</td>
                          <td className="py-2 pr-2 text-right font-mono text-slate-300">{ev.consensus}</td>
                          <td className="py-2 text-right font-mono font-semibold text-cyan-300">{ev.actual}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};

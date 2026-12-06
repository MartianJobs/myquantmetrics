import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, CalendarClock, Compass, RefreshCw, Sparkles, TrendingDown, TrendingUp } from 'lucide-react';
import type {
  FundamentalsResponse,
  MarketSeriesResponse,
  SessionRangeSummary,
  Timeframe,
  WeeklyForecastReport,
} from '../types/terminal';
import { runQuantAnalysis } from '../utils/quantEngine';
import {
  computeATR,
  computeCrtRange,
  computeEMA,
  computeRSI,
  detectFairValueGaps,
  detectLiquidityLevels,
  detectMarketStructure,
  detectSupportResistance,
  getCurrentMarketSession,
} from '../utils/technicalAnalysis';

export interface QuantMtfSummaryRow {
  timeframe: Timeframe;
  data: MarketSeriesResponse | null;
}

interface QuantLabViewProps {
  marketData: MarketSeriesResponse | null;
  fundamentals?: FundamentalsResponse | null;
  mtfRows?: QuantMtfSummaryRow[];
  sessionRanges?: SessionRangeSummary[];
  compact?: boolean;
}

export const QuantLabView: React.FC<QuantLabViewProps> = ({
  marketData,
  fundamentals = null,
  mtfRows = [],
  sessionRanges = [],
  compact = false,
}) => {
  const [aiForecast, setAiForecast] = useState<WeeklyForecastReport | null>(null);
  const [aiForecastLoading, setAiForecastLoading] = useState(false);
  const [aiForecastError, setAiForecastError] = useState<string | null>(null);
  const [forecastFocus, setForecastFocus] = useState('');

  const report = useMemo(() => {
    if (!marketData || !marketData.attribution.available) return null;
    return runQuantAnalysis(marketData.bars, marketData.timeframe);
  }, [marketData]);

  const synthesizedOutlook = useMemo(() => {
    if (!marketData || !marketData.attribution.available || !report || marketData.bars.length < 25) {
      return null;
    }
    const bars = marketData.bars;
    const excludeForming = marketData.lastBarComplete === false;
    const structure = detectMarketStructure(bars, 4, excludeForming);
    const sr = detectSupportResistance(bars, 5);
    const fvgs = detectFairValueGaps(bars, excludeForming).filter((f) => !f.mitigated);
    const liquidity = detectLiquidityLevels(bars, 4, excludeForming);
    const crt = computeCrtRange(bars, excludeForming);
    const ema20 = computeEMA(bars, 20);
    const ema50 = computeEMA(bars, 50);
    const rsi14 = computeRSI(bars, 14);
    const atr14Series = computeATR(bars, 14);

    const refPrice =
      marketData.symbol === 'XAUUSD' && fundamentals?.spotGold.mid != null
        ? fundamentals.spotGold.mid
        : marketData.latestPrice ?? bars[bars.length - 1].close;

    const latestE20 = ema20[ema20.length - 1]?.value ?? null;
    const latestE50 = ema50[ema50.length - 1]?.value ?? null;
    const latestRsi = rsi14[rsi14.length - 1]?.value ?? null;
    const latestAtr = atr14Series[atr14Series.length - 1]?.value ?? null;

    const supports = sr
      .filter((s) => s.kind === 'Support' && s.price <= refPrice)
      .sort((a, b) => b.price - a.price)
      .slice(0, 3);
    const resistances = sr
      .filter((s) => s.kind === 'Resistance' && s.price >= refPrice)
      .sort((a, b) => a.price - b.price)
      .slice(0, 3);

    const mtfBreakdown = mtfRows.map(({ timeframe, data }) => {
      if (!data || !data.attribution.available || data.bars.length < 25) {
        return { timeframe, bias: 'Unavailable', emaStack: 'Unavailable', rsi: null as number | null };
      }
      const ex = data.lastBarComplete === false;
      const st = detectMarketStructure(data.bars, 4, ex);
      const e20 = computeEMA(data.bars, 20);
      const e50 = computeEMA(data.bars, 50);
      const r = computeRSI(data.bars, 14);
      const v20 = e20[e20.length - 1]?.value;
      const v50 = e50[e50.length - 1]?.value;
      return {
        timeframe,
        bias: st.latestStructureBias,
        emaStack: v20 != null && v50 != null ? (v20 > v50 ? 'Bullish (EMA20 > EMA50)' : 'Bearish (EMA20 < EMA50)') : 'N/A',
        rsi: r[r.length - 1]?.value ?? null,
      };
    });

    const bullMtf = mtfBreakdown.filter((m) => m.bias === 'Bullish').length;
    const bearMtf = mtfBreakdown.filter((m) => m.bias === 'Bearish').length;
    const techBias: 'Bullish' | 'Bearish' | 'Mixed' | 'Neutral' =
      bullMtf > bearMtf && (latestE20 == null || latestE50 == null || latestE20 >= latestE50)
        ? 'Bullish'
        : bearMtf > bullMtf && (latestE20 == null || latestE50 == null || latestE20 <= latestE50)
          ? 'Bearish'
          : bullMtf > 0 && bearMtf > 0
            ? 'Mixed'
            : structure.latestStructureBias;

    const fundBias = fundamentals?.fundamentalBias.bias ?? 'Unavailable';
    let combinedBias: 'Bullish' | 'Bearish' | 'Mixed' | 'Neutral' = 'Mixed';
    if (techBias === 'Bullish' && fundBias === 'Bullish') combinedBias = 'Bullish';
    else if (techBias === 'Bearish' && fundBias === 'Bearish') combinedBias = 'Bearish';
    else if ((techBias === 'Bullish' && fundBias === 'Neutral') || (techBias === 'Neutral' && fundBias === 'Bullish')) combinedBias = 'Bullish';
    else if ((techBias === 'Bearish' && fundBias === 'Neutral') || (techBias === 'Neutral' && fundBias === 'Bearish')) combinedBias = 'Bearish';
    else if (techBias === 'Neutral' && (fundBias === 'Neutral' || fundBias === 'Unavailable')) combinedBias = 'Neutral';
    else if (fundBias === 'Unavailable') combinedBias = techBias;

    const terminalFan = report.monteCarlo.fan[report.monteCarlo.fan.length - 1];
    const p10Price = refPrice * (1 + report.monteCarlo.p10TerminalPct / 100);
    const p25Price = refPrice * (1 + (terminalFan?.p25 ?? report.monteCarlo.p10TerminalPct / 2) / 100);
    const p50Price = refPrice * (1 + report.monteCarlo.medianTerminalPct / 100);
    const p75Price = refPrice * (1 + (terminalFan?.p75 ?? report.monteCarlo.p90TerminalPct / 2) / 100);
    const p90Price = refPrice * (1 + report.monteCarlo.p90TerminalPct / 100);

    const openAtrBand = latestAtr ?? refPrice * (report.returnDistribution.stdPct / 100);
    const openLowBound = refPrice - openAtrBand * 1.1;
    const openHighBound = refPrice + openAtrBand * 1.1;

    const tipsFactor = fundamentals?.factors.find((f) => f.id === 'tips_real_yield');
    const dxyFactor = fundamentals?.factors.find((f) => f.id === 'dxy');
    const tnxFactor = fundamentals?.factors.find((f) => f.id === 'dgs10');
    const fedFactor = fundamentals?.factors.find((f) => f.id === 'fed_policy');
    const highMedEvents = (fundamentals?.economicEvents ?? []).filter((e) => e.impact === 'High' || e.impact === 'Medium').slice(0, 6);

    const sessionInfo = getCurrentMarketSession();
    const regime = report.regimes.currentRegime;

    const openBehaviorText =
      regime === 'High-Vol Chop' || regime === 'Low-Vol Range'
        ? `Current regime is ${regime} (Efficiency Ratio ${report.regimes.efficiencyRatio.toFixed(2)}, ${report.regimes.annualizedVolPct.toFixed(1)}% annualized vol). At market open, expect liquidity probing around prior session highs/lows and nearby ${liquidity.length > 0 ? `${liquidity[liquidity.length - 1].kind} ($${liquidity[liquidity.length - 1].price.toFixed(2)})` : 'swing liquidity'} before directional acceptance. Initial opening range oscillations typically span ±1.1× ATR ($${openLowBound.toFixed(2)} – $${openHighBound.toFixed(2)}).`
        : `Current regime is ${regime} (Efficiency Ratio ${report.regimes.efficiencyRatio.toFixed(2)}, ${report.regimes.annualizedVolPct.toFixed(1)}% annualized vol). At market open, watch for an early Asia/London retest into ${fvgs.length > 0 ? `the nearest unfilled ${fvgs[fvgs.length - 1].direction} FVG ($${fvgs[fvgs.length - 1].bottom.toFixed(2)}–$${fvgs[fvgs.length - 1].top.toFixed(2)})` : 'the EMA20/EMA50 dynamic zone'} followed by continuation along the ${techBias.toLowerCase()} ${marketData.timeframe} structure if volume expands.`;

    const weeklyTechText = `Across loaded timeframes, ${bullMtf} of ${mtfBreakdown.filter((m) => m.bias !== 'Unavailable').length || 1} intervals show bullish L=4 swing structure (${bearMtf} bearish). On ${marketData.timeframe}, price ($${refPrice.toFixed(2)}) sits ${latestE20 != null ? (refPrice >= latestE20 ? `above EMA20 ($${latestE20.toFixed(2)})` : `below EMA20 ($${latestE20.toFixed(2)})`) : 'near trend baseline'} with RSI(14) at ${latestRsi != null ? latestRsi.toFixed(1) : 'N/A'}. ${supports[0] ? `Immediate structural support sits at $${supports[0].price.toFixed(2)}` : 'No nearby clustered pivot support below current price'}${resistances[0] ? `, while immediate overhead resistance rests at $${resistances[0].price.toFixed(2)}.` : '.'}`;

    const weeklyFundText = fundamentals
      ? `Fundamental bias is rated ${fundBias}: ${fundamentals.fundamentalBias.rationale} Key macro anchors include 10Y TIPS real yield (${tipsFactor?.latestDisplay ?? 'N/A'}, ${tipsFactor?.goldBiasSignal ?? 'Neutral'} for Gold), DXY (${dxyFactor?.latestDisplay ?? 'N/A'}, ${dxyFactor?.changeDisplay ?? 'N/A'}), US 10Y yield (${tnxFactor?.latestDisplay ?? 'N/A'}), and Fed EFFR (${fedFactor?.latestDisplay ?? 'N/A'}).${fundamentals.cftcCot.available && fundamentals.cftcCot.managedMoneyNet != null ? ` CFTC Managed Money net length stands at ${fundamentals.cftcCot.managedMoneyNet.toLocaleString()} contracts (as of ${fundamentals.cftcCot.reportDate}).` : ''}`
      : 'Macro fundamental series are currently loading; fundamental weighting will refine once FRED, DXY, and CFTC feeds complete.';

    return {
      refPrice,
      techBias,
      fundBias,
      combinedBias,
      latestAtr,
      latestRsi,
      latestE20,
      latestE50,
      openLowBound,
      openHighBound,
      p10Price,
      p25Price,
      p50Price,
      p75Price,
      p90Price,
      supports,
      resistances,
      fvgs: fvgs.slice(-4),
      liquidity: liquidity.slice(-4),
      crt,
      sessionInfo,
      mtfBreakdown,
      highMedEvents,
      openBehaviorText,
      weeklyTechText,
      weeklyFundText,
    };
  }, [marketData, report, fundamentals, mtfRows]);

  const handleRunAiForecast = async () => {
    if (!marketData || !marketData.attribution.available || !report || !synthesizedOutlook) return;
    setAiForecastLoading(true);
    setAiForecastError(null);

    const payload = {
      symbol: marketData.symbol,
      timeframe: marketData.timeframe,
      userFocus: forecastFocus.trim() || undefined,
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
        available: Boolean(marketData.attribution.available),
        sourceName: marketData.attribution.sourceName,
        dataType: marketData.attribution.dataType,
        observationTimestamp: marketData.attribution.observationTimestamp,
        latestPrice: synthesizedOutlook.refPrice,
        changePct: marketData.changePct,
        sessionRangeHigh: marketData.sessionRange.high,
        sessionRangeLow: marketData.sessionRange.low,
        currentSession: synthesizedOutlook.sessionInfo.label,
        barCount: marketData.bars.length,
        recentOhlcWindow: marketData.bars.slice(-12).map((b) => ({
          time: new Date(b.time * 1000).toISOString().slice(0, 16),
          open: Number(b.open.toFixed(2)),
          high: Number(b.high.toFixed(2)),
          low: Number(b.low.toFixed(2)),
          close: Number(b.close.toFixed(2)),
        })),
      },
      multiTimeframeTechnicals: mtfRows.map(({ timeframe: tf, data }) => {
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
        const ex = data.lastBarComplete === false;
        const st = detectMarketStructure(bars, 4, ex);
        const e20 = computeEMA(bars, 20);
        const e50 = computeEMA(bars, 50);
        const rsi = computeRSI(bars, 14);
        const srLevels = detectSupportResistance(bars);
        const fvgList = detectFairValueGaps(bars, ex).filter((f) => !f.mitigated);
        const liqList = detectLiquidityLevels(bars, 4, ex);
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
          keySupports: srLevels.filter((s) => s.kind === 'Support').slice(0, 2).map((s) => Number(s.price.toFixed(2))),
          keyResistances: srLevels.filter((s) => s.kind === 'Resistance').slice(0, 2).map((s) => Number(s.price.toFixed(2))),
          unfilledFvgs: fvgList.slice(-3).map((f) => `${f.direction} ${f.bottom.toFixed(2)}–${f.top.toFixed(2)}`),
          liquidityLevels: liqList.slice(-3).map((l) => `${l.kind} ${l.price.toFixed(2)} (${l.bias})`),
        };
      }),
      sessionRanges: sessionRanges.map((s) => ({
        sessionName: s.sessionName,
        utcWindow: s.utcWindow,
        high: s.high !== null ? Number(s.high.toFixed(2)) : null,
        low: s.low !== null ? Number(s.low.toFixed(2)) : null,
        status: s.status,
      })),
      fundamentalBias: {
        bias: fundamentals?.fundamentalBias.bias ?? 'Unavailable',
        rationale: fundamentals?.fundamentalBias.rationale ?? 'Macro feed loading',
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
      quantMetrics: {
        currentRegime: report.regimes.currentRegime,
        annualizedVolPct: Number(report.regimes.annualizedVolPct.toFixed(2)),
        volPercentile: report.regimes.volPercentile,
        efficiencyRatio: Number(report.regimes.efficiencyRatio.toFixed(2)),
        atr14: synthesizedOutlook.latestAtr !== null ? Number(synthesizedOutlook.latestAtr.toFixed(2)) : null,
        monteCarloP10Pct: Number(report.monteCarlo.p10TerminalPct.toFixed(2)),
        monteCarloP50Pct: Number(report.monteCarlo.medianTerminalPct.toFixed(2)),
        monteCarloP90Pct: Number(report.monteCarlo.p90TerminalPct.toFixed(2)),
      },
    };

    try {
      const resp = await fetch('/api/forecast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || `HTTP ${resp.status}`);
      setAiForecast(json as WeeklyForecastReport);
    } catch (err) {
      setAiForecastError(err instanceof Error ? err.message : 'Unable to reach Gemini weekly forecast endpoint.');
    } finally {
      setAiForecastLoading(false);
    }
  };

  if (!marketData || !marketData.attribution.available || !report) {
    return (
      <div className="p-6 text-center text-xs text-slate-400">
        {marketData?.bars.length && marketData.bars.length < 40
          ? `Insufficient historical sample (${marketData.bars.length} bars). At least 40 bars are required for statistical regime & walk-forward estimation.`
          : 'Load a valid market series to run quantitative research.'}
      </div>
    );
  }

  if (compact) {
    return (
      <div className="p-3.5 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/70 pb-2">
          <div className="flex items-center gap-3">
            <span className="font-semibold text-slate-200">{marketData.symbol} Quantitative Summary</span>
            <span className="text-slate-400 font-mono tabular-nums">n = {report.sampleSize} bars ({report.dateRangeLabel})</span>
          </div>
          <span className="text-[11px] text-amber-300/90">
            Exploratory historical analysis · Zero look-ahead · Not a predictive guarantee
          </span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 font-mono tabular-nums">
          <div className="p-2.5 rounded bg-[#0A0E17] border border-slate-800">
            <div className="text-[10px] font-sans text-slate-400">Current Regime</div>
            <div className="text-xs font-semibold text-cyan-300 mt-0.5">{report.regimes.currentRegime}</div>
          </div>
          <div className="p-2.5 rounded bg-[#0A0E17] border border-slate-800">
            <div className="text-[10px] font-sans text-slate-400">Annualized Vol (20-bar)</div>
            <div className="text-xs font-semibold text-slate-100 mt-0.5">
              {report.regimes.annualizedVolPct.toFixed(1)}% (P{report.regimes.volPercentile})
            </div>
          </div>
          <div className="p-2.5 rounded bg-[#0A0E17] border border-slate-800">
            <div className="text-[10px] font-sans text-slate-400">Bar Mean / Std Dev</div>
            <div className="text-xs font-semibold text-slate-100 mt-0.5">
              {report.returnDistribution.meanPct >= 0 ? '+' : ''}{report.returnDistribution.meanPct.toFixed(2)}% / {report.returnDistribution.stdPct.toFixed(2)}%
            </div>
          </div>
          <div className="p-2.5 rounded bg-[#0A0E17] border border-slate-800">
            <div className="text-[10px] font-sans text-slate-400">Bootstrap P50 (30-bar)</div>
            <div className="text-xs font-semibold text-slate-100 mt-0.5">
              {report.monteCarlo.medianTerminalPct >= 0 ? '+' : ''}{report.monteCarlo.medianTerminalPct.toFixed(2)}%
            </div>
          </div>
          <div className="p-2.5 rounded bg-[#0A0E17] border border-slate-800">
            <div className="text-[10px] font-sans text-slate-400">OOS EMA Trend Return</div>
            <div className={`text-xs font-semibold mt-0.5 ${report.walkForward[0].outOfSampleReturnPct >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
              {report.walkForward[0].outOfSampleReturnPct >= 0 ? '+' : ''}{report.walkForward[0].outOfSampleReturnPct.toFixed(2)}%
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-[11px]">
            <thead className="text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-1.5 pr-3 font-medium">Historical Pattern (5-bar Fwd)</th>
                <th className="py-1.5 pr-3 font-medium text-right">Sample (n)</th>
                <th className="py-1.5 pr-3 font-medium text-right">Pos. Rate</th>
                <th className="py-1.5 pr-3 font-medium text-right">95% Wilson CI</th>
                <th className="py-1.5 pr-3 font-medium text-right">Mean Fwd Ret</th>
                <th className="py-1.5 font-medium text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50 font-mono tabular-nums">
              {report.patternStats.map((p) => (
                <tr key={p.pattern}>
                  <td className="py-1.5 pr-3 font-sans text-slate-200">{p.pattern}</td>
                  <td className="py-1.5 pr-3 text-right text-slate-300">{p.sampleSize}</td>
                  <td className="py-1.5 pr-3 text-right text-cyan-300">{p.winRatePct.toFixed(1)}%</td>
                  <td className="py-1.5 pr-3 text-right text-slate-400">
                    [{p.ci95LowPct.toFixed(0)}%–{p.ci95HighPct.toFixed(0)}%]
                  </td>
                  <td className={`py-1.5 pr-3 text-right ${p.mean5BarReturnPct >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                    {p.mean5BarReturnPct >= 0 ? '+' : ''}{p.mean5BarReturnPct.toFixed(2)}%
                  </td>
                  <td className="py-1.5 text-right font-sans text-slate-400">{p.validationStatus}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-5 space-y-6 bg-[#0A0E17]">
      {/* Header & Epistemic Guardrail */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800/80 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            Quantitative Research Lab & Market Forecast · {marketData.symbol} ({marketData.timeframe})
          </h2>
          <p className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
            Sample Size: n = {report.sampleSize} bars · Window: {report.dateRangeLabel} · Source: {marketData.attribution.sourceName}
          </p>
        </div>
        <div className="p-2.5 rounded bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 flex items-center gap-2 max-w-xl">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            Strict causal execution (1-bar lag) avoids look-ahead bias. Forecasts combine quantitative volatility bands, MTF technical structure, and macro fundamentals as conditional scenarios—not guarantees.
          </span>
        </div>
      </div>

      {/* Next-Week & Market-Open Forecast (Technical + Fundamental Synthesis) */}
      {synthesizedOutlook && (
        <section className="bg-[#0F1523] border border-cyan-500/25 rounded-md p-5 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800/80 pb-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Compass className="w-4 h-4 text-cyan-400" />
                <h3 className="text-base font-semibold text-slate-100">
                  Next-Week & Market-Open Forecast ({marketData.symbol})
                </h3>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold border ${
                    synthesizedOutlook.combinedBias === 'Bullish'
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                      : synthesizedOutlook.combinedBias === 'Bearish'
                        ? 'bg-red-500/15 text-red-300 border-red-500/35'
                        : synthesizedOutlook.combinedBias === 'Mixed'
                          ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                          : 'bg-slate-800 text-slate-300 border-slate-700'
                  }`}
                >
                  COMBINED OUTLOOK: {synthesizedOutlook.combinedBias.toUpperCase()}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Synthesizes multi-timeframe structure ({synthesizedOutlook.techBias}), macro fundamentals ({synthesizedOutlook.fundBias}), ATR(14) volatility, session ranges, and bootstrapped dispersion bands.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <input
                type="text"
                value={forecastFocus}
                onChange={(e) => setForecastFocus(e.target.value)}
                placeholder="Optional focus (e.g. CPI impact at NY open)..."
                maxLength={240}
                className="bg-[#0A0E17] border border-slate-700/80 rounded px-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 w-full sm:w-64 focus:outline-none focus:border-amber-400/60"
              />
              <button
                type="button"
                onClick={handleRunAiForecast}
                disabled={aiForecastLoading}
                className="px-3.5 py-1.5 text-xs font-semibold bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 rounded flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                {aiForecastLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span>{aiForecastLoading ? 'Forecasting...' : 'Generate AI Weekly & Open Forecast'}</span>
              </button>
            </div>
          </div>

          {/* Projected Price Envelope Cards (Market Open & Next Week) */}
          <div className="grid grid-cols-2 md:grid-cols-6 gap-3 font-mono tabular-nums">
            <div className="p-3 rounded bg-[#0A0E17] border border-slate-800">
              <div className="text-[10px] font-sans text-slate-400">Reference Price</div>
              <div className="text-sm font-semibold text-slate-100 mt-0.5">${synthesizedOutlook.refPrice.toFixed(2)}</div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                ATR(14): {synthesizedOutlook.latestAtr !== null ? `$${synthesizedOutlook.latestAtr.toFixed(2)}` : 'N/A'}
              </div>
            </div>
            <div className="p-3 rounded bg-[#0A0E17] border border-cyan-500/25">
              <div className="text-[10px] font-sans text-cyan-300">Expected Open Range</div>
              <div className="text-sm font-semibold text-slate-100 mt-0.5">
                ${synthesizedOutlook.openLowBound.toFixed(2)} – ${synthesizedOutlook.openHighBound.toFixed(2)}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">±1.1× ATR initial swing</div>
            </div>
            <div className="p-3 rounded bg-[#0A0E17] border border-red-500/20">
              <div className="text-[10px] font-sans text-red-400">Next-Week Bear Tail (P10)</div>
              <div className="text-sm font-semibold text-red-300 mt-0.5">${synthesizedOutlook.p10Price.toFixed(2)}</div>
              <div className="text-[10px] text-slate-500 mt-0.5">{report.monteCarlo.p10TerminalPct.toFixed(2)}%</div>
            </div>
            <div className="p-3 rounded bg-[#0A0E17] border border-slate-800">
              <div className="text-[10px] font-sans text-amber-300">Lower Quartile (P25)</div>
              <div className="text-sm font-semibold text-slate-200 mt-0.5">${synthesizedOutlook.p25Price.toFixed(2)}</div>
              <div className="text-[10px] text-slate-500 mt-0.5">Downside base zone</div>
            </div>
            <div className="p-3 rounded bg-[#0A0E17] border border-cyan-500/30">
              <div className="text-[10px] font-sans text-cyan-300">Median Path (P50)</div>
              <div className="text-sm font-semibold text-cyan-200 mt-0.5">${synthesizedOutlook.p50Price.toFixed(2)}</div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                {report.monteCarlo.medianTerminalPct >= 0 ? '+' : ''}{report.monteCarlo.medianTerminalPct.toFixed(2)}%
              </div>
            </div>
            <div className="p-3 rounded bg-[#0A0E17] border border-emerald-500/20">
              <div className="text-[10px] font-sans text-emerald-400">Next-Week Bull Tail (P90)</div>
              <div className="text-sm font-semibold text-emerald-300 mt-0.5">${synthesizedOutlook.p90Price.toFixed(2)}</div>
              <div className="text-[10px] text-slate-500 mt-0.5">+{report.monteCarlo.p90TerminalPct.toFixed(2)}%</div>
            </div>
          </div>

          {/* Detailed Expectations: Market Open vs. Next Week Technical & Fundamental Drivers */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs leading-relaxed">
            <div className="p-3.5 rounded bg-[#0A0E17] border border-slate-800/90 space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="font-semibold text-cyan-300">What to Expect at Market Open</h4>
                <span className="text-[10px] font-mono text-slate-400">{synthesizedOutlook.sessionInfo.label}</span>
              </div>
              <p className="text-slate-300">{synthesizedOutlook.openBehaviorText}</p>
              <div className="pt-2 border-t border-slate-800/70 space-y-1 text-[11px] font-mono tabular-nums">
                <div className="text-slate-400 font-sans font-medium">Immediate Open Watch Levels:</div>
                <div className="text-emerald-300">
                  Support: {synthesizedOutlook.supports.map((s) => `$${s.price.toFixed(2)}`).join(' · ') || 'No nearby pivot'}
                </div>
                <div className="text-red-300">
                  Resistance: {synthesizedOutlook.resistances.map((r) => `$${r.price.toFixed(2)}`).join(' · ') || 'No nearby pivot'}
                </div>
                {sessionRanges.filter((s) => s.high !== null && s.low !== null).slice(0, 3).map((s) => (
                  <div key={s.sessionName} className="text-slate-400">
                    {s.sessionName}: ${s.low?.toFixed(2)} – ${s.high?.toFixed(2)}
                  </div>
                ))}
              </div>
            </div>

            <div className="p-3.5 rounded bg-[#0A0E17] border border-slate-800/90 space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="font-semibold text-cyan-300">Next Week Technical Structure</h4>
                <span className="text-[10px] font-mono text-slate-400">MTF: {synthesizedOutlook.techBias}</span>
              </div>
              <p className="text-slate-300">{synthesizedOutlook.weeklyTechText}</p>
              <div className="pt-2 border-t border-slate-800/70 space-y-1 text-[11px]">
                <div className="text-slate-400 font-medium">Unfilled Imbalances & Liquidity Magnets:</div>
                {synthesizedOutlook.fvgs.length > 0 ? (
                  synthesizedOutlook.fvgs.map((f) => (
                    <div key={f.id} className="font-mono text-slate-300">
                      {f.direction} FVG: ${f.bottom.toFixed(2)} – ${f.top.toFixed(2)}
                    </div>
                  ))
                ) : (
                  <div className="text-slate-500">No active unfilled FVGs detected in current window.</div>
                )}
                {synthesizedOutlook.crt && (
                  <div className="font-mono text-purple-300">
                    CRT Eq (50%): ${synthesizedOutlook.crt.mid.toFixed(2)} ({synthesizedOutlook.crt.status})
                  </div>
                )}
              </div>
            </div>

            <div className="p-3.5 rounded bg-[#0A0E17] border border-slate-800/90 space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="font-semibold text-cyan-300">Next Week Fundamental Catalysts</h4>
                <span className="text-[10px] font-mono text-slate-400">Macro: {synthesizedOutlook.fundBias}</span>
              </div>
              <p className="text-slate-300">{synthesizedOutlook.weeklyFundText}</p>
              <div className="pt-2 border-t border-slate-800/70 space-y-1 text-[11px]">
                <div className="flex items-center gap-1 text-slate-400 font-medium">
                  <CalendarClock className="w-3.5 h-3.5 text-amber-300" />
                  <span>Scheduled High/Med Macro Catalysts:</span>
                </div>
                {synthesizedOutlook.highMedEvents.length > 0 ? (
                  synthesizedOutlook.highMedEvents.map((ev) => (
                    <div key={ev.id} className="flex items-center justify-between gap-2 text-slate-300 font-mono text-[10px]">
                      <span className="truncate font-sans">{ev.event}</span>
                      <span className="text-slate-400 shrink-0">
                        {new Date(ev.isoTime).toISOString().slice(5, 16).replace('T', ' ')}Z ({ev.impact})
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="text-slate-500">No upcoming high/medium-impact prints returned for the active calendar window.</div>
                )}
              </div>
            </div>
          </div>

          {/* AI-Generated Deep Weekly & Market-Open Forecast */}
          {aiForecastError && (
            <div className="p-3 rounded bg-red-500/10 border border-red-500/30 text-xs text-red-300 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>AI Forecast Error: {aiForecastError}</span>
            </div>
          )}

          {aiForecastLoading && (
            <div className="p-4 rounded bg-[#0A0E17] border border-slate-800 space-y-2 animate-pulse">
              <div className="h-4 bg-slate-800 rounded w-1/3" />
              <div className="h-3 bg-slate-800 rounded w-full" />
              <div className="h-3 bg-slate-800 rounded w-5/6" />
            </div>
          )}

          {aiForecast && !aiForecastLoading && (
            <div className="p-4 rounded bg-[#0A0E17] border border-amber-400/30 space-y-4 text-xs leading-relaxed">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-300" />
                  <span className="font-semibold text-slate-100">
                    AI Deep Technical + Fundamental Forecast ({aiForecast.symbol})
                  </span>
                  <span className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 font-mono text-[10px]">
                    Bias: {aiForecast.overallOutlookBias} · Confidence: {aiForecast.confidenceLevel}
                  </span>
                </div>
                <span className="text-[10px] font-mono text-slate-400">
                  {aiForecast.modelName} · {new Date(aiForecast.generatedAt).toISOString().slice(0, 16).replace('T', ' ')} UTC
                </span>
              </div>

              <p className="text-slate-200">{aiForecast.executiveForecast}</p>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-2 border-t border-slate-800/70">
                <div className="space-y-1.5">
                  <h5 className="font-semibold text-cyan-300">Market Open Playbook</h5>
                  <p className="text-slate-300">{aiForecast.marketOpenExpectations.sessionOutlook}</p>
                  <p className="text-slate-400 text-[11px]">{aiForecast.marketOpenExpectations.openingVolatilityNote}</p>
                  <p className="text-slate-400 text-[11px]">{aiForecast.marketOpenExpectations.liquidityAndGapBehavior}</p>
                  <div className="pt-1">
                    <div className="text-[10px] font-semibold text-slate-400">Key Open Levels:</div>
                    <ul className="list-disc pl-4 text-[11px] text-slate-300 space-y-0.5">
                      {aiForecast.marketOpenExpectations.keyLevelsToWatch.map((lvl, idx) => (
                        <li key={idx}>{lvl}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <h5 className="font-semibold text-cyan-300">Next Week Technical Roadmap</h5>
                  <p className="text-slate-300">{aiForecast.nextWeekTechnicalOutlook.structureSummary}</p>
                  <p className="text-slate-400 text-[11px]">{aiForecast.nextWeekTechnicalOutlook.projectedRangeNote}</p>
                  <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                    <div>
                      <div className="text-[10px] font-semibold text-emerald-400">Supports</div>
                      <ul className="list-disc pl-4 text-slate-300 space-y-0.5">
                        {aiForecast.nextWeekTechnicalOutlook.supportZones.map((z, idx) => (
                          <li key={idx}>{z}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <div className="text-[10px] font-semibold text-red-400">Resistances</div>
                      <ul className="list-disc pl-4 text-slate-300 space-y-0.5">
                        {aiForecast.nextWeekTechnicalOutlook.resistanceZones.map((z, idx) => (
                          <li key={idx}>{z}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <h5 className="font-semibold text-cyan-300">Next Week Fundamental Outlook</h5>
                  <p className="text-slate-300">{aiForecast.nextWeekFundamentalOutlook.macroSummary}</p>
                  <div className="pt-1">
                    <div className="text-[10px] font-semibold text-slate-400">Key Macro Drivers:</div>
                    <ul className="list-disc pl-4 text-[11px] text-slate-300 space-y-0.5">
                      {aiForecast.nextWeekFundamentalOutlook.keyMacroDrivers.map((d, idx) => (
                        <li key={idx}>{d}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="pt-1">
                    <div className="text-[10px] font-semibold text-amber-300">Calendar Catalysts:</div>
                    <ul className="list-disc pl-4 text-[11px] text-slate-300 space-y-0.5">
                      {aiForecast.nextWeekFundamentalOutlook.calendarCatalysts.map((c, idx) => (
                        <li key={idx}>{c}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-800/70">
                <div className="p-3 rounded bg-[#0F1523] border border-emerald-500/25 space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold text-emerald-400">
                    <TrendingUp className="w-3.5 h-3.5" />
                    <span>Bullish Scenario</span>
                  </div>
                  <div className="text-[11px] text-slate-200">
                    <span className="text-slate-400">Trigger:</span> {aiForecast.scenarios.bullishCase.trigger}
                  </div>
                  <p className="text-[11px] text-slate-300">{aiForecast.scenarios.bullishCase.expectedPath}</p>
                  <div className="text-[10px] font-mono text-slate-400">
                    Invalidation: {aiForecast.scenarios.bullishCase.invalidation}
                  </div>
                </div>

                <div className="p-3 rounded bg-[#0F1523] border border-red-500/25 space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold text-red-400">
                    <TrendingDown className="w-3.5 h-3.5" />
                    <span>Bearish Scenario</span>
                  </div>
                  <div className="text-[11px] text-slate-200">
                    <span className="text-slate-400">Trigger:</span> {aiForecast.scenarios.bearishCase.trigger}
                  </div>
                  <p className="text-[11px] text-slate-300">{aiForecast.scenarios.bearishCase.expectedPath}</p>
                  <div className="text-[10px] font-mono text-slate-400">
                    Invalidation: {aiForecast.scenarios.bearishCase.invalidation}
                  </div>
                </div>
              </div>

              {aiForecast.risksAndCaveats.length > 0 && (
                <div className="pt-2 border-t border-slate-800/70 text-[11px] text-slate-400">
                  <span className="font-semibold text-amber-300">Risks & Caveats:</span>{' '}
                  {aiForecast.risksAndCaveats.join(' · ')}
                </div>
              )}

              <div className="text-[10px] text-slate-500">{aiForecast.disclaimer}</div>
            </div>
          )}
        </section>
      )}

      {/* Regime & Volatility Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 font-mono tabular-nums">
        <div className="bg-[#0F1523] border border-slate-800/80 rounded-md p-4">
          <div className="text-xs font-sans text-slate-400">Active Market Regime</div>
          <div className="text-base font-semibold text-cyan-300 mt-1">{report.regimes.currentRegime}</div>
          <div className="text-[11px] font-sans text-slate-500 mt-1">
            Efficiency Ratio: {report.regimes.efficiencyRatio.toFixed(2)}
          </div>
        </div>
        <div className="bg-[#0F1523] border border-slate-800/80 rounded-md p-4">
          <div className="text-xs font-sans text-slate-400">20-Bar Annualized Volatility</div>
          <div className="text-base font-semibold text-slate-100 mt-1">{report.regimes.annualizedVolPct.toFixed(2)}%</div>
          <div className="text-[11px] font-sans text-slate-500 mt-1">
            Historical Percentile: P{report.regimes.volPercentile}
          </div>
        </div>
        <div className="bg-[#0F1523] border border-slate-800/80 rounded-md p-4">
          <div className="text-xs font-sans text-slate-400">Bar Return Mean / Tail (P5–P95)</div>
          <div className="text-base font-semibold text-slate-100 mt-1">
            {report.returnDistribution.meanPct >= 0 ? '+' : ''}{report.returnDistribution.meanPct.toFixed(3)}%
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            [{report.returnDistribution.p5Pct.toFixed(2)}%, +{report.returnDistribution.p95Pct.toFixed(2)}%]
          </div>
        </div>
        <div className="bg-[#0F1523] border border-slate-800/80 rounded-md p-4">
          <div className="text-xs font-sans text-slate-400">Bootstrap 30-Bar Horizon (Hypothetical)</div>
          <div className="text-base font-semibold text-slate-100 mt-1">
            Median {report.monteCarlo.medianTerminalPct >= 0 ? '+' : ''}{report.monteCarlo.medianTerminalPct.toFixed(2)}%
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            P10: {report.monteCarlo.p10TerminalPct.toFixed(1)}% · P90: +{report.monteCarlo.p90TerminalPct.toFixed(1)}%
          </div>
        </div>
      </div>

      {/* Bootstrap Monte Carlo Fan */}
      <div className="grid grid-cols-1 gap-5">
        <div className="bg-[#0F1523] border border-slate-800/80 rounded-md p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Monte Carlo Bootstrap Fan (Hypothetical Resampling)
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {report.monteCarlo.pathsCount} paths resampled with replacement across {report.monteCarlo.horizonBars} {marketData.timeframe} bars from {report.sampleSize - 1} historical returns.
              </p>
            </div>
            <span className="text-[11px] font-mono text-amber-300 shrink-0">
              {report.monteCarlo.pathsCount} Paths · NOT A FORECAST
            </span>
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={report.monteCarlo.fan}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.08)" />
                <XAxis dataKey="step" tick={{ fill: '#94A3B8', fontSize: 10 }} />
                <YAxis tick={{ fill: '#94A3B8', fontSize: 10 }} tickFormatter={(v: number | string) => `${v}%`} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0A0E17', borderColor: '#334155', fontSize: '11px' }}
                  formatter={(val: unknown) => [`${Number(val).toFixed(2)}%`, '']}
                />
                <Area type="monotone" dataKey="p90" stroke="#22D3EE" strokeOpacity={0.35} fill="#22D3EE" fillOpacity={0.08} name="P90" />
                <Area type="monotone" dataKey="p75" stroke="#38BDF8" strokeOpacity={0.45} fill="#38BDF8" fillOpacity={0.12} name="P75" />
                <Area type="monotone" dataKey="p50" stroke="#22D3EE" strokeWidth={2} fill="transparent" name="Median P50" />
                <Area type="monotone" dataKey="p25" stroke="#F59E0B" strokeOpacity={0.45} fill="#F59E0B" fillOpacity={0.08} name="P25" />
                <Area type="monotone" dataKey="p10" stroke="#EF4444" strokeOpacity={0.45} fill="#EF4444" fillOpacity={0.08} name="P10" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          {(() => {
            const terminal = report.monteCarlo.fan[report.monteCarlo.fan.length - 1];
            const tailSpread = report.monteCarlo.p90TerminalPct - report.monteCarlo.p10TerminalPct;
            return (
              <div className="p-3 rounded bg-[#0A0E17] border border-slate-800/90 space-y-2 text-[11px] leading-relaxed">
                <div className="grid grid-cols-3 gap-2 font-mono tabular-nums pb-2 border-b border-slate-800/70">
                  <div>
                    <div className="text-[10px] font-sans text-slate-400">Downside Tail (P10)</div>
                    <div className="text-red-400 font-semibold">
                      {report.monteCarlo.p10TerminalPct >= 0 ? '+' : ''}
                      {report.monteCarlo.p10TerminalPct.toFixed(2)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans text-slate-400">Median Path (P50)</div>
                    <div className="text-cyan-300 font-semibold">
                      {report.monteCarlo.medianTerminalPct >= 0 ? '+' : ''}
                      {report.monteCarlo.medianTerminalPct.toFixed(2)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans text-slate-400">Upside Tail (P90)</div>
                    <div className="text-emerald-400 font-semibold">
                      {report.monteCarlo.p90TerminalPct >= 0 ? '+' : ''}
                      {report.monteCarlo.p90TerminalPct.toFixed(2)}%
                    </div>
                  </div>
                </div>
                <p className="text-slate-300">
                  <span className="font-semibold text-slate-100">Result Description:</span> Across {report.monteCarlo.pathsCount} bootstrapped {report.monteCarlo.horizonBars}-bar paths, the median cumulative return (P50) is{' '}
                  <span className="font-mono text-cyan-300">
                    {report.monteCarlo.medianTerminalPct >= 0 ? '+' : ''}
                    {report.monteCarlo.medianTerminalPct.toFixed(2)}%
                  </span>
                  {terminal ? (
                    <>
                      , with the central 50% of paths (P25–P75) landing between{' '}
                      <span className="font-mono text-amber-300">
                        {terminal.p25 >= 0 ? '+' : ''}
                        {terminal.p25.toFixed(2)}%
                      </span>{' '}
                      and{' '}
                      <span className="font-mono text-sky-300">
                        {terminal.p75 >= 0 ? '+' : ''}
                        {terminal.p75.toFixed(2)}%
                      </span>
                    </>
                  ) : null}
                  . The P10–P90 envelope spans{' '}
                  <span className="font-mono text-slate-200">{tailSpread.toFixed(2)} percentage points</span>, reflecting historical return dispersion assuming independent bar returns (no volatility clustering or macro regime shifts).
                </p>
              </div>
            );
          })()}
        </div>
      </div>

      {/* Pattern Frequency & Conditional Probability Table */}
      <div className="bg-[#0F1523] border border-slate-800/80 rounded-md p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-100">
            Historical Pattern Frequency & Conditional 5-Bar Outcome Probability
          </h3>
          <span className="text-[11px] text-slate-400">Wilson 95% binomial confidence intervals shown</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-[11px] text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-2 pr-4 font-medium">Condition / Pattern</th>
                <th className="py-2 pr-4 font-medium text-right">Sample (n)</th>
                <th className="py-2 pr-4 font-medium text-right">Positive 5-Bar Rate</th>
                <th className="py-2 pr-4 font-medium text-right">95% Confidence Interval</th>
                <th className="py-2 pr-4 font-medium text-right">Mean 5-Bar Return</th>
                <th className="py-2 font-medium text-right">Validation Caveat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
              {report.patternStats.map((p) => (
                <tr key={p.pattern} className="hover:bg-slate-800/25">
                  <td className="py-2.5 pr-4 font-sans text-slate-200 font-medium">{p.pattern}</td>
                  <td className="py-2.5 pr-4 text-right text-slate-300">{p.sampleSize}</td>
                  <td className="py-2.5 pr-4 text-right text-cyan-300">{p.winRatePct.toFixed(1)}%</td>
                  <td className="py-2.5 pr-4 text-right text-slate-400">
                    [{p.ci95LowPct.toFixed(1)}% – {p.ci95HighPct.toFixed(1)}%]
                  </td>
                  <td className={`py-2.5 pr-4 text-right ${p.mean5BarReturnPct >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                    {p.mean5BarReturnPct >= 0 ? '+' : ''}{p.mean5BarReturnPct.toFixed(2)}%
                  </td>
                  <td className="py-2.5 text-right font-sans text-slate-400">{p.validationStatus}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Walk-Forward Out-of-Sample Validation */}
      <div className="grid grid-cols-1 gap-5">
        <div className="bg-[#0F1523] border border-slate-800/80 rounded-md p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-800/70 pb-2.5">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Walk-Forward & Out-of-Sample Validation (70% / 30% Split)</h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Strict 1-bar causal lag (signal evaluated on bar t-1, executed on bar t) across {report.dateRangeLabel}; excludes spreads, commissions, and slippage.
              </p>
            </div>
            <div className="text-right text-[10px] font-mono tabular-nums text-slate-400 shrink-0">
              <div>
                Analyzed: {new Date().toISOString().slice(0, 19).replace('T', ' ')} UTC
              </div>
              <div className="text-slate-500">
                Data Obs: {marketData.attribution.observationTimestamp ? `${new Date(marketData.attribution.observationTimestamp).toISOString().slice(0, 16).replace('T', ' ')} UTC` : 'Latest Bar'} · Local {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', timeZoneName: 'short' })}
              </div>
            </div>
          </div>
          <div className="space-y-3">
            {report.walkForward.map((wf) => {
              const sharpeRetention =
                wf.inSampleSharpeLike !== 0 ? (wf.outOfSampleSharpeLike / wf.inSampleSharpeLike) * 100 : null;
              return (
                <div key={wf.ruleName} className="p-3 rounded bg-[#0A0E17] border border-slate-800/90 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-200">{wf.ruleName}</span>
                    <span className={`text-[11px] font-mono ${wf.overfitWarning ? 'text-amber-400' : 'text-emerald-400'}`}>
                      {wf.overfitWarning ? 'OOS Degradation Detected' : 'Consistent OOS'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono tabular-nums">
                    <div>
                      <div className="text-slate-500 font-sans">IS Return (n={wf.inSampleBars})</div>
                      <div className={wf.inSampleReturnPct >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                        {wf.inSampleReturnPct >= 0 ? '+' : ''}{wf.inSampleReturnPct.toFixed(2)}%
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 font-sans">OOS Return (n={wf.outOfSampleBars})</div>
                      <div className={wf.outOfSampleReturnPct >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                        {wf.outOfSampleReturnPct >= 0 ? '+' : ''}{wf.outOfSampleReturnPct.toFixed(2)}%
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 font-sans">IS / OOS Sharpe-like</div>
                      <div className="text-slate-200">
                        {wf.inSampleSharpeLike.toFixed(2)} / {wf.outOfSampleSharpeLike.toFixed(2)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 font-sans">OOS Max DD</div>
                      <div className="text-red-400">-{wf.outOfSampleMaxDrawdownPct.toFixed(2)}%</div>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-300 leading-relaxed pt-1.5 border-t border-slate-800/60">
                    <span className="font-semibold text-slate-200">Result Explanation:</span>{' '}
                    {wf.overfitWarning
                      ? `In the unseen ${wf.outOfSampleBars}-bar out-of-sample window, this rule returned ${wf.outOfSampleReturnPct >= 0 ? '+' : ''}${wf.outOfSampleReturnPct.toFixed(2)}% (Sharpe-like ${wf.outOfSampleSharpeLike.toFixed(2)}) versus ${wf.inSampleReturnPct >= 0 ? '+' : ''}${wf.inSampleReturnPct.toFixed(2)}% (Sharpe-like ${wf.inSampleSharpeLike.toFixed(2)}) in-sample, with a -${wf.outOfSampleMaxDrawdownPct.toFixed(2)}% max drawdown. Out-of-sample degradation indicates sensitivity to recent market regime shifts rather than durable edge.`
                      : `Across the unseen ${wf.outOfSampleBars}-bar out-of-sample window, this rule held positive consistency at ${wf.outOfSampleReturnPct >= 0 ? '+' : ''}${wf.outOfSampleReturnPct.toFixed(2)}% (Sharpe-like ${wf.outOfSampleSharpeLike.toFixed(2)}${sharpeRetention !== null ? `, ~${sharpeRetention.toFixed(0)}% of in-sample risk-adjusted pace` : ''}) with a -${wf.outOfSampleMaxDrawdownPct.toFixed(2)}% max drawdown, suggesting stability within the tested sample.`}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

      </div>
    </div>
  );
};

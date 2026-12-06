import React, { useMemo } from 'react';
import { RefreshCw } from 'lucide-react';
import type {
  MarketSeriesResponse,
  SessionRangeSummary,
  TechnicalOverlaysConfig,
  Timeframe,
} from '../types/terminal';
import {
  TECHNICAL_DETECTION_RULES,
  computeATR,
  computeCrtRange,
  computeEMA,
  computeFibonacciLevels,
  computeMACD,
  computeRSI,
  detectFairValueGaps,
  detectLiquidityLevels,
  detectMarketStructure,
  detectOrderBlocks,
  detectSupportResistance,
} from '../utils/technicalAnalysis';
import type { MtfSummaryRow } from './DailyOverviewView';

interface TechnicalWorkspaceViewProps {
  marketData: MarketSeriesResponse | null;
  mtfRows: MtfSummaryRow[];
  mtfLoading: boolean;
  onRefreshMtf: () => void;
  sessionRanges: SessionRangeSummary[];
  overlays: TechnicalOverlaysConfig;
  onToggleOverlay: (key: keyof TechnicalOverlaysConfig) => void;
  onSelectTimeframe: (tf: Timeframe) => void;
}

const OVERLAY_DEFINITIONS: Array<{
  key: keyof TechnicalOverlaysConfig;
  label: string;
  desc: string;
}> = [
  { key: 'ema20', label: 'EMA 20', desc: 'Short-term exponential trend baseline' },
  { key: 'ema50', label: 'EMA 50', desc: 'Intermediate swing trend baseline' },
  { key: 'ema200', label: 'EMA 200', desc: 'Long-term institutional trend filter' },
  { key: 'volume', label: 'Volume Histogram', desc: 'Bar-by-bar participation & volume spikes' },
  { key: 'rsi', label: 'RSI (14)', desc: 'Wilder momentum oscillator (70/30 bounds)' },
  { key: 'macd', label: 'MACD (12, 26, 9)', desc: 'Trend-following momentum convergence/divergence' },
  { key: 'atr', label: 'ATR (14)', desc: 'True range volatility expansion measure' },
  { key: 'supportResistance', label: 'Support & Resistance', desc: 'Clustered pivot touch zones' },
  { key: 'fibonacci', label: 'Fibonacci Retracement', desc: 'Trailing 90-bar swing retracement ratios' },
  { key: 'marketStructure', label: 'Market Structure', desc: 'Non-repainting L=4 HH/HL/LH/LL & BOS/CHoCH' },
  { key: 'fairValueGaps', label: 'Fair Value Gaps (FVG)', desc: '3-candle ATR-filtered price imbalances' },
  { key: 'orderBlocks', label: 'Order Blocks (OB)', desc: 'Opposing candle before >=1.25 ATR impulse' },
  { key: 'liquidity', label: 'Liquidity Concepts', desc: 'Confirmed EQH, EQL & wick sweeps' },
  { key: 'crtRange', label: 'CRT Range', desc: 'Reference range high, 50% equilibrium & low' },
];

export const TechnicalWorkspaceView: React.FC<TechnicalWorkspaceViewProps> = ({
  marketData,
  mtfRows,
  mtfLoading,
  onRefreshMtf,
  sessionRanges,
  overlays,
  onToggleOverlay,
  onSelectTimeframe,
}) => {
  const symbol = marketData?.symbol ?? 'XAUUSD';
  const bars = marketData?.bars ?? [];

  const excludeForming = marketData?.lastBarComplete === false;

  const computed = useMemo(() => {
    return {
      sr: detectSupportResistance(bars),
      fib: computeFibonacciLevels(bars),
      fvgs: detectFairValueGaps(bars, excludeForming),
      obs: detectOrderBlocks(bars, excludeForming),
      liq: detectLiquidityLevels(bars, 4, excludeForming),
      crt: computeCrtRange(bars, excludeForming),
      structure: detectMarketStructure(bars, 4, excludeForming),
    };
  }, [bars, excludeForming]);

  return (
    <div className="flex-1 overflow-y-auto p-5 space-y-6 bg-[#0A0E17]">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            Technical Structure, Session Ranges & Detection Audit · {symbol} ({marketData?.timeframe ?? '1H'})
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            All overlays and structural levels use explicit, deterministic, non-repainting rules where feasible and are not predictive guarantees.
          </p>
        </div>
        <button
          onClick={onRefreshMtf}
          disabled={mtfLoading}
          className="px-3 py-1.5 text-xs font-medium bg-[#141C2E] hover:bg-slate-800 text-slate-200 border border-slate-700/80 rounded flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${mtfLoading ? 'animate-spin' : ''}`} />
          Sync Multi-Timeframe
        </button>
      </div>

      {/* Session Highs / Lows */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {sessionRanges.map((s) => (
          <div key={s.sessionName} className="bg-[#0F1523] border border-slate-800/80 rounded-md p-3.5 space-y-1 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-100">{s.sessionName} Session Range</span>
              <span className="text-[11px] font-mono text-slate-400">{s.utcWindow}</span>
            </div>
            <div className="font-mono tabular-nums text-cyan-300 font-semibold">
              {s.high !== null && s.low !== null ? `High $${s.high.toFixed(2)} · Low $${s.low.toFixed(2)}` : 'Unavailable'}
            </div>
            <div className="text-[11px] font-mono text-slate-400">
              {s.dateLabel} · {s.status} · Width {s.range !== null ? `$${s.range.toFixed(2)}` : 'N/A'}
            </div>
          </div>
        ))}
      </div>

      {/* Multi-Timeframe Comparison Table */}
      <div className="bg-[#0F1523] border border-slate-800/80 rounded-md p-4 space-y-3">
        <h3 className="text-sm font-semibold text-slate-100">Multi-Timeframe Structure & Indicator Alignment</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-[11px] text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-2 pr-4 font-medium">Timeframe</th>
                <th className="py-2 pr-4 font-medium text-right">Last Close</th>
                <th className="py-2 pr-4 font-medium text-right">EMA 20 vs 50</th>
                <th className="py-2 pr-4 font-medium text-right">RSI (14)</th>
                <th className="py-2 pr-4 font-medium text-right">MACD Hist</th>
                <th className="py-2 pr-4 font-medium text-right">ATR (14)</th>
                <th className="py-2 pr-4 font-medium text-right">Structure (L=4)</th>
                <th className="py-2 font-medium text-right">CRT Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
              {mtfRows.map(({ timeframe: tf, data: s }) => {
                if (!s || !s.attribution.available || s.bars.length < 25) {
                  return (
                    <tr key={tf}>
                      <td className="py-2.5 pr-4 font-semibold text-slate-200">{tf}</td>
                      <td colSpan={7} className="py-2.5 text-slate-500 font-sans">
                        {mtfLoading ? 'Loading timeframe...' : s?.attribution.error || 'Unavailable'}
                      </td>
                    </tr>
                  );
                }
                const e20 = computeEMA(s.bars, 20);
                const e50 = computeEMA(s.bars, 50);
                const rsi = computeRSI(s.bars, 14);
                const macd = computeMACD(s.bars);
                const atr = computeATR(s.bars, 14);
                const mtfExcludeForming = s.lastBarComplete === false;
                const st = detectMarketStructure(s.bars, 4, mtfExcludeForming);
                const crt = computeCrtRange(s.bars, mtfExcludeForming);

                const lastE20 = e20[e20.length - 1]?.value;
                const lastE50 = e50[e50.length - 1]?.value;
                const emaBull = lastE20 !== undefined && lastE50 !== undefined ? lastE20 > lastE50 : null;
                const lastRsi = rsi[rsi.length - 1]?.value ?? null;
                const lastMacd = macd[macd.length - 1]?.histogram ?? null;
                const lastAtr = atr[atr.length - 1]?.value ?? null;

                return (
                  <tr key={tf} onClick={() => onSelectTimeframe(tf)} className="hover:bg-slate-800/30 cursor-pointer">
                    <td className="py-2.5 pr-4 font-semibold text-cyan-300">{tf}</td>
                    <td className="py-2.5 pr-4 text-right text-slate-200">
                      {s.latestPrice !== null ? s.latestPrice.toFixed(2) : 'N/A'}
                    </td>
                    <td className={`py-2.5 pr-4 text-right ${emaBull === null ? 'text-slate-500' : emaBull ? 'text-emerald-400' : 'text-red-400'}`}>
                      {emaBull === null ? 'Insufficient' : emaBull ? 'Bullish Stack' : 'Bearish Stack'}
                    </td>
                    <td className={`py-2.5 pr-4 text-right ${lastRsi !== null && lastRsi >= 70 ? 'text-red-400' : lastRsi !== null && lastRsi <= 30 ? 'text-emerald-400' : 'text-slate-300'}`}>
                      {lastRsi !== null ? lastRsi.toFixed(1) : 'N/A'}
                    </td>
                    <td className={`py-2.5 pr-4 text-right ${lastMacd !== null && lastMacd >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                      {lastMacd !== null ? lastMacd.toFixed(3) : 'N/A'}
                    </td>
                    <td className="py-2.5 pr-4 text-right text-purple-300">
                      {lastAtr !== null ? lastAtr.toFixed(2) : 'N/A'}
                    </td>
                    <td className={`py-2.5 pr-4 text-right ${st.latestStructureBias === 'Bullish' ? 'text-emerald-400' : st.latestStructureBias === 'Bearish' ? 'text-red-400' : 'text-slate-400'}`}>
                      {st.latestStructureBias} ({st.bosCount} BOS)
                    </td>
                    <td className="py-2.5 text-right font-sans text-slate-300">
                      {crt ? crt.status : 'Insufficient bars'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Structural Levels Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
        <div className="bg-[#0F1523] border border-slate-800/80 rounded-md p-4 space-y-2">
          <h4 className="text-sm font-semibold text-slate-100">Fibonacci Retracement (90-Bar Window)</h4>
          {computed.fib ? (
            <div className="space-y-1.5 font-mono tabular-nums">
              <div className="text-[11px] font-sans text-slate-400 mb-2">
                {computed.fib.ruleDescription} ({computed.fib.swingLow.toFixed(2)} – {computed.fib.swingHigh.toFixed(2)})
              </div>
              {computed.fib.levels.map((lvl) => (
                <div key={lvl.label} className="flex justify-between py-1 border-b border-slate-800/50">
                  <span className="text-slate-400">{lvl.label}</span>
                  <span className="text-cyan-300">{lvl.price.toFixed(2)}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-slate-500">Insufficient bars for swing Fibonacci calculation.</p>
          )}
        </div>

        <div className="bg-[#0F1523] border border-slate-800/80 rounded-md p-4 space-y-2">
          <h4 className="text-sm font-semibold text-slate-100">Support, Resistance & CRT Range</h4>
          {computed.crt && (
            <div className="p-2.5 rounded bg-[#0A0E17] border border-purple-500/30 space-y-1 font-mono tabular-nums mb-2">
              <div className="text-[11px] font-sans font-semibold text-purple-300">
                {computed.crt.status} · {computed.crt.confirmationStatus}
              </div>
              <div className="text-[11px] text-slate-300">
                High {computed.crt.high.toFixed(2)} · Mid {computed.crt.mid.toFixed(2)} · Low {computed.crt.low.toFixed(2)}
              </div>
            </div>
          )}
          <div className="space-y-1.5 font-mono tabular-nums">
            {computed.sr.map((lvl, idx) => (
              <div key={idx} className="flex justify-between py-1 border-b border-slate-800/50">
                <span className={lvl.kind === 'Resistance' ? 'text-red-400' : 'text-emerald-400'}>
                  {lvl.kind} ({lvl.touches} touches)
                </span>
                <span className="text-slate-200">{lvl.price.toFixed(2)}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[#0F1523] border border-slate-800/80 rounded-md p-4 space-y-2">
          <h4 className="text-sm font-semibold text-slate-100">FVGs, Order Blocks & Liquidity (Status)</h4>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {computed.fvgs.map((f) => (
              <div key={f.id} className="p-2 rounded bg-[#0A0E17] border border-slate-800 font-mono tabular-nums text-[11px]">
                <span className={f.direction === 'Bullish' ? 'text-emerald-400' : 'text-red-400'}>
                  {f.direction} FVG
                </span>{' '}
                · {f.bottom.toFixed(2)}–{f.top.toFixed(2)} · {f.confirmationStatus}
              </div>
            ))}
            {computed.obs.map((ob) => (
              <div key={ob.id} className="p-2 rounded bg-[#0A0E17] border border-slate-800 font-mono tabular-nums text-[11px]">
                <span className={ob.direction === 'Bullish' ? 'text-cyan-300' : 'text-amber-300'}>
                  {ob.direction} OB
                </span>{' '}
                · {ob.bottom.toFixed(2)}–{ob.top.toFixed(2)} · {ob.confirmationStatus}
              </div>
            ))}
            {computed.liq.map((l) => (
              <div key={l.id} className="p-2 rounded bg-[#0A0E17] border border-slate-800 font-mono tabular-nums text-[11px]">
                <span className="text-amber-300">{l.kind}</span> · {l.price.toFixed(2)} ({l.bias} · {l.confirmationStatus})
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Explicit Detection Rules Audit */}
      <div className="bg-[#0F1523] border border-slate-800/80 rounded-md p-4 space-y-3">
        <h3 className="text-sm font-semibold text-slate-100">Deterministic Detection Rules & Non-Repainting Audit</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {TECHNICAL_DETECTION_RULES.map((spec) => (
            <div key={spec.id} className="p-3 rounded bg-[#0A0E17] border border-slate-800 space-y-1">
              <div className="font-semibold text-slate-200">{spec.name}</div>
              <div className="text-[11px] font-mono text-cyan-300">{spec.repaintingProfile}</div>
              <p className="text-[11px] text-slate-300">{spec.rule}</p>
              <p className="text-[11px] text-slate-500">Caveat: {spec.caveat}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Overlay Controls Grid */}
      <div className="bg-[#0F1523] border border-slate-800/80 rounded-md p-4 space-y-3">
        <h3 className="text-sm font-semibold text-slate-100">Chart Overlay & Panel Toggles</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-2.5">
          {OVERLAY_DEFINITIONS.map((item) => {
            const active = overlays[item.key];
            return (
              <button
                key={item.key}
                onClick={() => onToggleOverlay(item.key)}
                className={`text-left p-2.5 rounded border transition-colors cursor-pointer ${
                  active
                    ? 'bg-cyan-500/12 border-cyan-500/45 text-slate-100'
                    : 'bg-[#0A0E17] border-slate-800/80 text-slate-400 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium">{item.label}</span>
                  <span className={`text-[10px] font-mono ${active ? 'text-cyan-300' : 'text-slate-500'}`}>
                    {active ? 'ON' : 'OFF'}
                  </span>
                </div>
                <p className="text-[10px] text-slate-500 mt-1">{item.desc}</p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

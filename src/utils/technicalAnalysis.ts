import type { OhlcBar, SessionRangeSummary, TechnicalObservation } from '../types/terminal';

export interface IndicatorPoint {
  time: number;
  value: number;
}

export interface MacdPoint {
  time: number;
  macd: number;
  signal: number;
  histogram: number;
}

export interface SupportResistanceLevel {
  price: number;
  touches: number;
  kind: 'Support' | 'Resistance';
}

export interface FibLevel {
  ratio: number;
  label: string;
  price: number;
}

export interface FairValueGap {
  id: string;
  direction: 'Bullish' | 'Bearish';
  startTime: number;
  endTime: number;
  top: number;
  bottom: number;
  mitigated: boolean;
  confirmationStatus: 'Unfilled' | 'Mitigated';
  ruleDescription: string;
}

export interface OrderBlock {
  id: string;
  direction: 'Bullish' | 'Bearish';
  time: number;
  top: number;
  bottom: number;
  mitigated: boolean;
  confirmationStatus: 'Active' | 'Mitigated';
  ruleDescription: string;
}

export interface LiquidityLevel {
  id: string;
  kind: 'EQH' | 'EQL' | 'Sweep';
  price: number;
  time: number;
  bias: 'Bullish' | 'Bearish';
  confirmationStatus: 'Confirmed' | 'Active';
  ruleDescription: string;
}

export interface CrtRange {
  high: number;
  mid: number;
  low: number;
  startTime: number;
  endTime: number;
  status: string;
  confirmationStatus: 'Confirmed' | 'Active';
  ruleDescription: string;
}

export interface StructureMarker {
  time: number;
  position: 'aboveBar' | 'belowBar';
  color: string;
  shape: 'arrowUp' | 'arrowDown' | 'circle';
  text: string;
}

export interface TechnicalRuleSpec {
  id: string;
  name: string;
  repaintingProfile: string;
  rule: string;
  caveat: string;
}

export const TECHNICAL_DETECTION_RULES: TechnicalRuleSpec[] = [
  {
    id: 'bos_choch',
    name: 'Market Structure (HH/HL/LH/LL, BOS/CHoCH)',
    repaintingProfile: 'Non-repainting after L=4 right-hand bars close',
    rule: 'A swing high/low at bar p is registered only once bar p+4 closes with strictly lower highs (or higher lows) across [p-4..p+4]. BOS/CHoCH fires strictly on a subsequent bar close breaking a previously confirmed swing.',
    caveat: 'Lags absolute turning points by 4 bars; choppy ranges produce alternating CHoCH signals.',
  },
  {
    id: 'fvg',
    name: 'Fair Value Gap (FVG)',
    repaintingProfile: 'Non-repainting upon 3rd candle close; mitigation updates dynamically',
    rule: '3-candle imbalance where bar[i].low > bar[i-2].high (bullish) or bar[i].high < bar[i-2].low (bearish) with gap width >= max(0.25 * ATR14, 0.04% of price). Marked Mitigated once a later bar trades fully across the gap origin.',
    caveat: 'Small intraday gaps in illiquid rollover hours have low structural significance.',
  },
  {
    id: 'order_blocks',
    name: 'Order Blocks (OB)',
    repaintingProfile: 'Non-repainting upon displacement candle close',
    rule: 'Last opposing candle (bar[i-1]) immediately prior to an impulse candle (bar[i]) whose body >= 1.25 * ATR(14) and whose close exceeds bar[i-1] extreme. Marked Mitigated if price later closes completely through the block.',
    caveat: 'Not all displacement candles represent institutional resting orders; news spikes create wide OBs.',
  },
  {
    id: 'eqh_eql_sweeps',
    name: 'EQH / EQL & Liquidity Sweeps',
    repaintingProfile: 'Non-repainting after swing confirmation lag (L=4)',
    rule: 'EQH/EQL pairs two confirmed swings within <= 0.35 * ATR(14) (or 0.18%). Liquidity Sweep triggers on a closed bar piercing a confirmed prior swing extreme by wick and closing back inside.',
    caveat: 'Stop runs during major CPI/NFP/FOMC releases can continue through levels instead of reversing.',
  },
  {
    id: 'crt',
    name: 'Candle Range Theory (CRT)',
    repaintingProfile: 'Deterministic fixed prior reference block',
    rule: 'Uses the prior completed reference window (bar[-25..-9] completed prior to the latest 8-bar execution window) to define CRT High, 50% Equilibrium, and CRT Low, classifying latest close as Inside, Sweep Rejection, or Accepted Expansion.',
    caveat: 'Classification depends on the chosen lookback window and timeframe.',
  },
  {
    id: 'fibonacci',
    name: 'Fibonacci Retracements',
    repaintingProfile: 'Window-anchored (updates if a new 90-bar high/low prints)',
    rule: 'Anchors 0%–100% ratios (23.6%, 38.2%, 50.0%, 61.8%, 78.6%) between the absolute lowest low and highest high in the trailing 90 closed bars; orientation follows chronological swing order.',
    caveat: 'If price breaks the trailing 90-bar extreme, anchors shift to the new high/low.',
  },
];

export function computeEMA(bars: OhlcBar[], period: number): IndicatorPoint[] {
  if (bars.length < period) return [];
  const k = 2 / (period + 1);
  let sum = 0;
  for (let i = 0; i < period; i += 1) {
    sum += bars[i].close;
  }
  let ema = sum / period;
  const result: IndicatorPoint[] = [{ time: bars[period - 1].time, value: ema }];
  for (let i = period; i < bars.length; i += 1) {
    ema = bars[i].close * k + ema * (1 - k);
    result.push({ time: bars[i].time, value: ema });
  }
  return result;
}

export function computeRSI(bars: OhlcBar[], period = 14): IndicatorPoint[] {
  if (bars.length <= period) return [];
  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i += 1) {
    const diff = bars[i].close - bars[i - 1].close;
    if (diff >= 0) gains += diff;
    else losses += Math.abs(diff);
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;
  const result: IndicatorPoint[] = [];

  const firstRs = avgLoss === 0 ? 100 : avgGain / avgLoss;
  result.push({
    time: bars[period].time,
    value: avgLoss === 0 ? 100 : 100 - 100 / (1 + firstRs),
  });

  for (let i = period + 1; i < bars.length; i += 1) {
    const diff = bars[i].close - bars[i - 1].close;
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
    result.push({
      time: bars[i].time,
      value: avgLoss === 0 ? 100 : 100 - 100 / (1 + rs),
    });
  }
  return result;
}

export function computeMACD(bars: OhlcBar[], fast = 12, slow = 26, signalPeriod = 9): MacdPoint[] {
  const emaFast = computeEMA(bars, fast);
  const emaSlow = computeEMA(bars, slow);
  if (emaFast.length === 0 || emaSlow.length === 0) return [];

  const fastMap = new Map(emaFast.map((p) => [p.time, p.value]));
  const macdSeries: IndicatorPoint[] = [];
  for (const s of emaSlow) {
    const f = fastMap.get(s.time);
    if (f !== undefined) {
      macdSeries.push({ time: s.time, value: f - s.value });
    }
  }
  if (macdSeries.length < signalPeriod) return [];

  const k = 2 / (signalPeriod + 1);
  let sum = 0;
  for (let i = 0; i < signalPeriod; i += 1) sum += macdSeries[i].value;
  let sig = sum / signalPeriod;

  const out: MacdPoint[] = [
    {
      time: macdSeries[signalPeriod - 1].time,
      macd: macdSeries[signalPeriod - 1].value,
      signal: sig,
      histogram: macdSeries[signalPeriod - 1].value - sig,
    },
  ];

  for (let i = signalPeriod; i < macdSeries.length; i += 1) {
    const m = macdSeries[i].value;
    sig = m * k + sig * (1 - k);
    out.push({
      time: macdSeries[i].time,
      macd: m,
      signal: sig,
      histogram: m - sig,
    });
  }
  return out;
}

export function computeATR(bars: OhlcBar[], period = 14): IndicatorPoint[] {
  if (bars.length <= period) return [];
  const trs: number[] = [];
  for (let i = 1; i < bars.length; i += 1) {
    const cur = bars[i];
    const prev = bars[i - 1];
    const tr = Math.max(
      cur.high - cur.low,
      Math.abs(cur.high - prev.close),
      Math.abs(cur.low - prev.close)
    );
    trs.push(tr);
  }
  let atr = trs.slice(0, period).reduce((a, b) => a + b, 0) / period;
  const out: IndicatorPoint[] = [{ time: bars[period].time, value: atr }];
  for (let i = period; i < trs.length; i += 1) {
    atr = (atr * (period - 1) + trs[i]) / period;
    out.push({ time: bars[i + 1].time, value: atr });
  }
  return out;
}

export function detectSupportResistance(bars: OhlcBar[], span = 5): SupportResistanceLevel[] {
  if (bars.length < span * 2 + 5) return [];
  const pivots: number[] = [];
  for (let i = span; i < bars.length - span; i += 1) {
    let isHigh = true;
    let isLow = true;
    for (let j = i - span; j <= i + span; j += 1) {
      if (j === i) continue;
      if (bars[j].high >= bars[i].high) isHigh = false;
      if (bars[j].low <= bars[i].low) isLow = false;
    }
    if (isHigh) pivots.push(bars[i].high);
    if (isLow) pivots.push(bars[i].low);
  }
  if (pivots.length === 0) return [];

  const latestClose = bars[bars.length - 1].close;
  const atr = computeATR(bars, 14);
  const latestAtr = atr.length > 0 ? atr[atr.length - 1].value : latestClose * 0.004;
  const tolerance = Math.max(latestClose * 0.0035, latestAtr * 0.65);
  const clusters: Array<{ sum: number; count: number }> = [];

  for (const p of pivots) {
    const match = clusters.find((c) => Math.abs(c.sum / c.count - p) <= tolerance);
    if (match) {
      match.sum += p;
      match.count += 1;
    } else {
      clusters.push({ sum: p, count: 1 });
    }
  }

  return clusters
    .map((c) => {
      const price = c.sum / c.count;
      return {
        price,
        touches: c.count,
        kind: (price >= latestClose ? 'Resistance' : 'Support') as 'Support' | 'Resistance',
      };
    })
    .sort((a, b) => b.touches - a.touches)
    .slice(0, 6);
}

export function computeFibonacciLevels(bars: OhlcBar[], windowSize = 90): {
  swingHigh: number;
  swingLow: number;
  swingHighTime: number;
  swingLowTime: number;
  direction: 'Uptrend' | 'Downtrend';
  levels: FibLevel[];
  ruleDescription: string;
} | null {
  if (bars.length < 15) return null;
  const slice = bars.slice(-windowSize);
  let high = -Infinity;
  let low = Infinity;
  let highIdx = 0;
  let lowIdx = 0;

  for (let i = 0; i < slice.length; i += 1) {
    if (slice[i].high > high) {
      high = slice[i].high;
      highIdx = i;
    }
    if (slice[i].low < low) {
      low = slice[i].low;
      lowIdx = i;
    }
  }
  const range = high - low;
  if (range <= 0) return null;

  const direction = lowIdx < highIdx ? 'Uptrend' : 'Downtrend';
  const ratios = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
  const levels = ratios.map((r) => {
    const price = direction === 'Uptrend' ? high - range * r : low + range * r;
    return {
      ratio: r,
      label: `${(r * 100).toFixed(1)}%`,
      price,
    };
  });

  return {
    swingHigh: high,
    swingLow: low,
    swingHighTime: slice[highIdx].time,
    swingLowTime: slice[lowIdx].time,
    direction,
    levels,
    ruleDescription: `Anchored to trailing ${slice.length}-bar absolute High/Low (${direction} sequence).`,
  };
}

function getClosedBars(bars: OhlcBar[], excludeFormingLastBar: boolean): OhlcBar[] {
  if (!excludeFormingLastBar || bars.length <= 1) return bars;
  return bars.slice(0, -1);
}

/**
 * Strictly non-repainting Market Structure detector:
 * A pivot at index p is ONLY confirmed at index i = p + span once all `span` right-hand bars have closed.
 * BOS/CHoCH checks are strictly evaluated on bars closing AFTER a pivot's confirmation bar.
 */
export function detectMarketStructure(barsInput: OhlcBar[], span = 4, excludeFormingLastBar = false): {
  markers: StructureMarker[];
  latestStructureBias: 'Bullish' | 'Bearish' | 'Neutral';
  bosCount: number;
  chochCount: number;
  lastSwingHigh: number | null;
  lastSwingLow: number | null;
  confirmationLagBars: number;
  ruleDescription: string;
} {
  const bars = getClosedBars(barsInput, excludeFormingLastBar);
  if (bars.length < span * 2 + 4) {
    return {
      markers: [],
      latestStructureBias: 'Neutral',
      bosCount: 0,
      chochCount: 0,
      lastSwingHigh: null,
      lastSwingLow: null,
      confirmationLagBars: span,
      ruleDescription: `Requires at least ${span * 2 + 4} bars.`,
    };
  }

  const markers: StructureMarker[] = [];
  let confirmedSwingHigh: number | null = null;
  let confirmedSwingLow: number | null = null;
  let activeBreakHigh: number | null = null;
  let activeBreakLow: number | null = null;
  let lastTrend: 'Bullish' | 'Bearish' | 'Neutral' = 'Neutral';
  let bosCount = 0;
  let chochCount = 0;

  for (let i = span * 2; i < bars.length; i += 1) {
    const p = i - span; // Pivot candidate confirmed at bar i (non-repainting)
    let isSwingHigh = true;
    let isSwingLow = true;
    for (let j = p - span; j <= p + span; j += 1) {
      if (j === p) continue;
      if (bars[j].high >= bars[p].high) isSwingHigh = false;
      if (bars[j].low <= bars[p].low) isSwingLow = false;
    }

    if (isSwingHigh) {
      const label = confirmedSwingHigh === null ? 'SH' : bars[p].high > confirmedSwingHigh ? 'HH' : 'LH';
      markers.push({
        time: bars[p].time,
        position: 'aboveBar',
        color: label === 'HH' ? '#22D3EE' : '#F59E0B',
        shape: 'arrowDown',
        text: label,
      });
      confirmedSwingHigh = bars[p].high;
      activeBreakHigh = bars[p].high;
    }

    if (isSwingLow) {
      const label = confirmedSwingLow === null ? 'SL' : bars[p].low > confirmedSwingLow ? 'HL' : 'LL';
      markers.push({
        time: bars[p].time,
        position: 'belowBar',
        color: label === 'HL' ? '#10B981' : '#EF4444',
        shape: 'arrowUp',
        text: label,
      });
      confirmedSwingLow = bars[p].low;
      activeBreakLow = bars[p].low;
    }

    // Evaluate Break of Structure / CHoCH strictly on closed bar i against previously confirmed swings
    if (activeBreakHigh !== null && bars[i].close > activeBreakHigh) {
      const isChoch = lastTrend === 'Bearish';
      markers.push({
        time: bars[i].time,
        position: 'aboveBar',
        color: '#10B981',
        shape: 'circle',
        text: isChoch ? 'CHoCH+' : 'BOS+',
      });
      lastTrend = 'Bullish';
      bosCount += 1;
      if (isChoch) chochCount += 1;
      activeBreakHigh = null; // Consume level until next confirmed swing high
    } else if (activeBreakLow !== null && bars[i].close < activeBreakLow) {
      const isChoch = lastTrend === 'Bullish';
      markers.push({
        time: bars[i].time,
        position: 'belowBar',
        color: '#EF4444',
        shape: 'circle',
        text: isChoch ? 'CHoCH-' : 'BOS-',
      });
      lastTrend = 'Bearish';
      bosCount += 1;
      if (isChoch) chochCount += 1;
      activeBreakLow = null;
    }
  }

  return {
    markers: markers.slice(-28),
    latestStructureBias: lastTrend,
    bosCount,
    chochCount,
    lastSwingHigh: confirmedSwingHigh,
    lastSwingLow: confirmedSwingLow,
    confirmationLagBars: span,
    ruleDescription: `Causal L=${span} swing confirmation; BOS/CHoCH fires strictly on post-confirmation closes.`,
  };
}

export function detectFairValueGaps(barsInput: OhlcBar[], excludeFormingLastBar = false): FairValueGap[] {
  const bars = getClosedBars(barsInput, excludeFormingLastBar);
  if (bars.length < 18) return [];
  const fvgs: FairValueGap[] = [];
  const atrSeries = computeATR(bars, 14);
  const atrMap = new Map(atrSeries.map((a) => [a.time, a.value]));
  const lastTime = bars[bars.length - 1].time;

  for (let i = 2; i < bars.length; i += 1) {
    const c0 = bars[i - 2];
    const c2 = bars[i];
    const atr = atrMap.get(c2.time) ?? c2.close * 0.002;

    // Bullish FVG: candle 2 low > candle 0 high
    if (c2.low > c0.high) {
      const gapWidth = c2.low - c0.high;
      const minThreshold = Math.max(c0.high * 0.0004, atr * 0.25);
      if (gapWidth >= minThreshold) {
        let mitigated = false;
        for (let k = i + 1; k < bars.length; k += 1) {
          if (bars[k].low <= c0.high) {
            mitigated = true;
            break;
          }
        }
        fvgs.push({
          id: `fvg-bull-${c2.time}`,
          direction: 'Bullish',
          startTime: c0.time,
          endTime: lastTime,
          top: c2.low,
          bottom: c0.high,
          mitigated,
          confirmationStatus: mitigated ? 'Mitigated' : 'Unfilled',
          ruleDescription: '3-candle imbalance (bar[i].low > bar[i-2].high, width >= max(0.25*ATR14, 0.04%)).',
        });
      }
    }

    // Bearish FVG: candle 2 high < candle 0 low
    if (c2.high < c0.low) {
      const gapWidth = c0.low - c2.high;
      const minThreshold = Math.max(c0.low * 0.0004, atr * 0.25);
      if (gapWidth >= minThreshold) {
        let mitigated = false;
        for (let k = i + 1; k < bars.length; k += 1) {
          if (bars[k].high >= c0.low) {
            mitigated = true;
            break;
          }
        }
        fvgs.push({
          id: `fvg-bear-${c2.time}`,
          direction: 'Bearish',
          startTime: c0.time,
          endTime: lastTime,
          top: c0.low,
          bottom: c2.high,
          mitigated,
          confirmationStatus: mitigated ? 'Mitigated' : 'Unfilled',
          ruleDescription: '3-candle imbalance (bar[i].high < bar[i-2].low, width >= max(0.25*ATR14, 0.04%)).',
        });
      }
    }
  }

  const unmitigated = fvgs.filter((f) => !f.mitigated).slice(-5);
  return unmitigated.length > 0 ? unmitigated : fvgs.slice(-4);
}

export function detectOrderBlocks(barsInput: OhlcBar[], excludeFormingLastBar = false): OrderBlock[] {
  const bars = getClosedBars(barsInput, excludeFormingLastBar);
  const atrSeries = computeATR(bars, 14);
  if (atrSeries.length === 0 || bars.length < 20) return [];
  const atrMap = new Map(atrSeries.map((a) => [a.time, a.value]));
  const blocks: OrderBlock[] = [];

  for (let i = 16; i < bars.length; i += 1) {
    const atr = atrMap.get(bars[i].time) ?? 0;
    if (atr <= 0) continue;
    const prev = bars[i - 1];
    const imp = bars[i];
    const body = Math.abs(imp.close - imp.open);

    // Bullish OB: bearish candle followed by >= 1.25 ATR bullish displacement closing above prior high
    if (prev.close < prev.open && imp.close > imp.open && body >= atr * 1.25 && imp.close > prev.high) {
      let mitigated = false;
      for (let k = i + 1; k < bars.length; k += 1) {
        if (bars[k].close < prev.low) {
          mitigated = true;
          break;
        }
      }
      blocks.push({
        id: `ob-bull-${prev.time}`,
        direction: 'Bullish',
        time: prev.time,
        top: prev.high,
        bottom: prev.low,
        mitigated,
        confirmationStatus: mitigated ? 'Mitigated' : 'Active',
        ruleDescription: 'Bearish candle before >= 1.25*ATR14 bullish close above prev high.',
      });
    }

    // Bearish OB: bullish candle followed by >= 1.25 ATR bearish displacement closing below prior low
    if (prev.close > prev.open && imp.close < imp.open && body >= atr * 1.25 && imp.close < prev.low) {
      let mitigated = false;
      for (let k = i + 1; k < bars.length; k += 1) {
        if (bars[k].close > prev.high) {
          mitigated = true;
          break;
        }
      }
      blocks.push({
        id: `ob-bear-${prev.time}`,
        direction: 'Bearish',
        time: prev.time,
        top: prev.high,
        bottom: prev.low,
        mitigated,
        confirmationStatus: mitigated ? 'Mitigated' : 'Active',
        ruleDescription: 'Bullish candle before >= 1.25*ATR14 bearish close below prev low.',
      });
    }
  }

  const active = blocks.filter((b) => !b.mitigated).slice(-4);
  return active.length > 0 ? active : blocks.slice(-3);
}

export function detectLiquidityLevels(barsInput: OhlcBar[], span = 4, excludeFormingLastBar = false): LiquidityLevel[] {
  const bars = getClosedBars(barsInput, excludeFormingLastBar);
  if (bars.length < span * 2 + 10) return [];
  const atrSeries = computeATR(bars, 14);
  const latestAtr = atrSeries.length > 0 ? atrSeries[atrSeries.length - 1].value : bars[bars.length - 1].close * 0.002;

  const swingHighs: Array<{ price: number; time: number; confirmIdx: number }> = [];
  const swingLows: Array<{ price: number; time: number; confirmIdx: number }> = [];

  for (let i = span * 2; i < bars.length; i += 1) {
    const p = i - span;
    let isHigh = true;
    let isLow = true;
    for (let j = p - span; j <= p + span; j += 1) {
      if (j === p) continue;
      if (bars[j].high >= bars[p].high) isHigh = false;
      if (bars[j].low <= bars[p].low) isLow = false;
    }
    if (isHigh) swingHighs.push({ price: bars[p].high, time: bars[p].time, confirmIdx: i });
    if (isLow) swingLows.push({ price: bars[p].low, time: bars[p].time, confirmIdx: i });
  }

  const levels: LiquidityLevel[] = [];

  for (let i = 1; i < swingHighs.length; i += 1) {
    const a = swingHighs[i - 1];
    const b = swingHighs[i];
    const tol = Math.max(a.price * 0.0015, latestAtr * 0.35);
    if (Math.abs(a.price - b.price) <= tol) {
      levels.push({
        id: `eqh-${b.time}`,
        kind: 'EQH',
        price: (a.price + b.price) / 2,
        time: b.time,
        bias: 'Bearish',
        confirmationStatus: 'Confirmed',
        ruleDescription: 'Two confirmed swing highs within <= max(0.15%, 0.35*ATR14).',
      });
    }
  }

  for (let i = 1; i < swingLows.length; i += 1) {
    const a = swingLows[i - 1];
    const b = swingLows[i];
    const tol = Math.max(a.price * 0.0015, latestAtr * 0.35);
    if (Math.abs(a.price - b.price) <= tol) {
      levels.push({
        id: `eql-${b.time}`,
        kind: 'EQL',
        price: (a.price + b.price) / 2,
        time: b.time,
        bias: 'Bullish',
        confirmationStatus: 'Confirmed',
        ruleDescription: 'Two confirmed swing lows within <= max(0.15%, 0.35*ATR14).',
      });
    }
  }

  // Causal sweep check: only inspect bars strictly after a swing's confirmation index
  const recentHigh = swingHighs.length > 0 ? swingHighs[swingHighs.length - 1] : null;
  const recentLow = swingLows.length > 0 ? swingLows[swingLows.length - 1] : null;

  if (recentHigh) {
    for (let k = Math.max(recentHigh.confirmIdx + 1, bars.length - 12); k < bars.length; k += 1) {
      const bar = bars[k];
      if (bar.high > recentHigh.price && bar.close < recentHigh.price) {
        levels.push({
          id: `sweep-high-${bar.time}`,
          kind: 'Sweep',
          price: bar.high,
          time: bar.time,
          bias: 'Bearish',
          confirmationStatus: 'Confirmed',
          ruleDescription: 'Closed bar wicked above confirmed swing high and closed back below.',
        });
        break;
      }
    }
  }

  if (recentLow) {
    for (let k = Math.max(recentLow.confirmIdx + 1, bars.length - 12); k < bars.length; k += 1) {
      const bar = bars[k];
      if (bar.low < recentLow.price && bar.close > recentLow.price) {
        levels.push({
          id: `sweep-low-${bar.time}`,
          kind: 'Sweep',
          price: bar.low,
          time: bar.time,
          bias: 'Bullish',
          confirmationStatus: 'Confirmed',
          ruleDescription: 'Closed bar wicked below confirmed swing low and closed back above.',
        });
        break;
      }
    }
  }

  return levels.slice(-6);
}

export function computeCrtRange(barsInput: OhlcBar[], excludeFormingLastBar = false): CrtRange | null {
  const bars = getClosedBars(barsInput, excludeFormingLastBar);
  if (bars.length < 25) return null;
  const refWindow = bars.slice(-24, -8);
  if (refWindow.length === 0) return null;
  const high = Math.max(...refWindow.map((b) => b.high));
  const low = Math.min(...refWindow.map((b) => b.low));
  const mid = (high + low) / 2;
  const latest = bars[bars.length - 1];

  let status = 'Inside CRT Reference Range';
  let confirmationStatus: 'Confirmed' | 'Active' = 'Active';
  if (latest.close > high) {
    status = 'Accepted Above CRT High (Expansion)';
    confirmationStatus = 'Confirmed';
  } else if (latest.close < low) {
    status = 'Accepted Below CRT Low (Expansion)';
    confirmationStatus = 'Confirmed';
  } else if (latest.high > high && latest.close <= high) {
    status = 'CRT High Sweep & Rejection';
    confirmationStatus = 'Confirmed';
  } else if (latest.low < low && latest.close >= low) {
    status = 'CRT Low Sweep & Rejection';
    confirmationStatus = 'Confirmed';
  }

  return {
    high,
    mid,
    low,
    startTime: refWindow[0].time,
    endTime: latest.time,
    status,
    confirmationStatus,
    ruleDescription: 'Fixed 16-bar reference range [-24..-8) vs latest closed execution bar.',
  };
}

export function getCurrentMarketSession(now: Date = new Date()): {
  label: string;
  utcWindow: string;
  isWeekendClosed: boolean;
} {
  const day = now.getUTCDay();
  const hour = now.getUTCHours();

  // Standard OTC FX / COMEX weekend closure: Fri 22:00 UTC through Sun 22:00 UTC
  if (day === 6 || (day === 5 && hour >= 22) || (day === 0 && hour < 22)) {
    return {
      label: 'Weekend Market Closed (Last Friday Close)',
      utcWindow: 'Reopens Sun 22:00 UTC',
      isWeekendClosed: true,
    };
  }
  if (hour >= 0 && hour < 8) {
    return { label: 'Asian Session', utcWindow: '00:00–08:00 UTC', isWeekendClosed: false };
  }
  if (hour >= 8 && hour < 13) {
    return { label: 'London Session', utcWindow: '08:00–13:00 UTC', isWeekendClosed: false };
  }
  if (hour >= 13 && hour < 16) {
    return { label: 'London / New York Overlap', utcWindow: '13:00–16:00 UTC', isWeekendClosed: false };
  }
  if (hour >= 16 && hour < 21) {
    return { label: 'New York Session', utcWindow: '13:00–21:00 UTC', isWeekendClosed: false };
  }
  return { label: 'NY Close / Early Asia Rollover', utcWindow: '21:00–00:00 UTC', isWeekendClosed: false };
}

/**
 * Deterministic UTC Session Highs / Lows (Asian 00:00-08:00 UTC, London 08:00-13:00 UTC, NY 13:00-21:00 UTC)
 * computed strictly from actual retrieved intraday bars (15m or 1H).
 */
export function computeSessionRanges(bars: OhlcBar[]): SessionRangeSummary[] {
  if (bars.length === 0) {
    return [
      { sessionName: 'Asian', utcWindow: '00:00–08:00 UTC', dateLabel: 'Unavailable', high: null, low: null, range: null, barCount: 0, status: 'Unavailable' },
      { sessionName: 'London', utcWindow: '08:00–13:00 UTC', dateLabel: 'Unavailable', high: null, low: null, range: null, barCount: 0, status: 'Unavailable' },
      { sessionName: 'New York', utcWindow: '13:00–21:00 UTC', dateLabel: 'Unavailable', high: null, low: null, range: null, barCount: 0, status: 'Unavailable' },
    ];
  }

  // Group bars by UTC trading date and take the latest available session for each window
  const specs: Array<{ name: 'Asian' | 'London' | 'New York'; startH: number; endH: number; label: string }> = [
    { name: 'Asian', startH: 0, endH: 8, label: '00:00–08:00 UTC' },
    { name: 'London', startH: 8, endH: 13, label: '08:00–13:00 UTC' },
    { name: 'New York', startH: 13, endH: 21, label: '13:00–21:00 UTC' },
  ];

  const nowDateStr = new Date().toISOString().slice(0, 10);
  const nowHour = new Date().getUTCHours();

  return specs.map((spec) => {
    const byDate = new Map<string, OhlcBar[]>();
    for (const b of bars) {
      const d = new Date(b.time * 1000);
      const h = d.getUTCHours();
      if (h >= spec.startH && h < spec.endH) {
        const key = d.toISOString().slice(0, 10);
        const list = byDate.get(key) ?? [];
        list.push(b);
        byDate.set(key, list);
      }
    }
    const dates = Array.from(byDate.keys()).sort();
    const latestDate = dates[dates.length - 1];
    if (!latestDate) {
      return {
        sessionName: spec.name,
        utcWindow: spec.label,
        dateLabel: 'No intraday bars',
        high: null,
        low: null,
        range: null,
        barCount: 0,
        status: 'Unavailable',
      };
    }
    const sessionBars = byDate.get(latestDate) ?? [];
    const high = Math.max(...sessionBars.map((b) => b.high));
    const low = Math.min(...sessionBars.map((b) => b.low));
    const isActive = latestDate === nowDateStr && nowHour >= spec.startH && nowHour < spec.endH;
    return {
      sessionName: spec.name,
      utcWindow: spec.label,
      dateLabel: latestDate,
      high,
      low,
      range: high - low,
      barCount: sessionBars.length,
      status: isActive ? 'Active' : 'Completed',
    };
  });
}

export function buildTechnicalObservations(bars: OhlcBar[], excludeFormingLastBar = false): TechnicalObservation[] {
  if (bars.length < 30) return [];
  const observations: TechnicalObservation[] = [];
  const latest = bars[bars.length - 1];

  const ema20 = computeEMA(bars, 20);
  const ema50 = computeEMA(bars, 50);
  const rsi = computeRSI(bars, 14);
  const structure = detectMarketStructure(bars, 4, excludeFormingLastBar);
  const fvgs = detectFairValueGaps(bars, excludeFormingLastBar);
  const obs = detectOrderBlocks(bars, excludeFormingLastBar);
  const liq = detectLiquidityLevels(bars, 4, excludeFormingLastBar);
  const crt = computeCrtRange(bars, excludeFormingLastBar);

  if (ema20.length > 0 && ema50.length > 0) {
    const e20 = ema20[ema20.length - 1].value;
    const e50 = ema50[ema50.length - 1].value;
    observations.push({
      id: 'obs-ema-stack',
      category: 'Momentum',
      title: e20 > e50 ? 'EMA 20 > EMA 50 Bullish Alignment' : 'EMA 20 < EMA 50 Bearish Alignment',
      bias: e20 > e50 ? 'Bullish' : 'Bearish',
      confirmationStatus: 'Confirmed',
      ruleDescription: 'EMA(20) vs EMA(50) close comparison.',
      priceLevel: e20,
      time: latest.time,
      explanation: `EMA20 (${e20.toFixed(2)}) sits ${e20 > e50 ? 'above' : 'below'} EMA50 (${e50.toFixed(2)}). Moving averages lag turns and whipsaw in ranges.`,
    });
  }

  if (rsi.length > 0) {
    const r = rsi[rsi.length - 1].value;
    if (r >= 70 || r <= 30) {
      observations.push({
        id: 'obs-rsi-extreme',
        category: 'Momentum',
        title: r >= 70 ? `RSI(14) Overbought (${r.toFixed(1)})` : `RSI(14) Oversold (${r.toFixed(1)})`,
        bias: r >= 70 ? 'Bearish' : 'Bullish',
        confirmationStatus: 'Active',
        ruleDescription: 'Wilder RSI(14) >= 70 or <= 30 threshold.',
        priceLevel: latest.close,
        time: latest.time,
        explanation: `RSI at ${r.toFixed(1)} indicates stretched momentum; strong trends can remain overbought/oversold for extended runs.`,
      });
    }
  }

  if (structure.latestStructureBias !== 'Neutral') {
    observations.push({
      id: 'obs-structure',
      category: 'Structure',
      title: `Confirmed ${structure.latestStructureBias} Market Structure`,
      bias: structure.latestStructureBias,
      confirmationStatus: 'Confirmed',
      ruleDescription: structure.ruleDescription,
      priceLevel: latest.close,
      time: latest.time,
      explanation: `Detected ${structure.bosCount} structural breaks (${structure.chochCount} CHoCH) using causal L=${structure.confirmationLagBars}-bar swing confirmation.`,
    });
  }

  for (const f of fvgs.slice(-2)) {
    observations.push({
      id: f.id,
      category: 'FVG',
      title: `${f.direction} Fair Value Gap (${f.confirmationStatus})`,
      bias: f.direction,
      confirmationStatus: f.mitigated ? 'Mitigated' : 'Confirmed',
      ruleDescription: f.ruleDescription,
      priceLevel: (f.top + f.bottom) / 2,
      time: f.startTime,
      explanation: `3-candle imbalance zone between ${f.bottom.toFixed(2)} and ${f.top.toFixed(2)}.`,
    });
  }

  for (const ob of obs.slice(-2)) {
    observations.push({
      id: ob.id,
      category: 'Order Block',
      title: `${ob.direction} Order Block (${ob.confirmationStatus})`,
      bias: ob.direction,
      confirmationStatus: ob.mitigated ? 'Mitigated' : 'Active',
      ruleDescription: ob.ruleDescription,
      priceLevel: (ob.top + ob.bottom) / 2,
      time: ob.time,
      explanation: `Opposing candle (${ob.bottom.toFixed(2)}–${ob.top.toFixed(2)}) prior to >=1.25 ATR displacement.`,
    });
  }

  for (const l of liq.slice(-2)) {
    observations.push({
      id: l.id,
      category: 'Liquidity',
      title: `${l.kind === 'Sweep' ? 'Liquidity Sweep' : `Equal ${l.kind === 'EQH' ? 'Highs' : 'Lows'}`}`,
      bias: l.bias,
      confirmationStatus: l.confirmationStatus,
      ruleDescription: l.ruleDescription,
      priceLevel: l.price,
      time: l.time,
      explanation: `Resting liquidity cluster or confirmed wick sweep near ${l.price.toFixed(2)}.`,
    });
  }

  if (crt) {
    observations.push({
      id: 'obs-crt',
      category: 'CRT',
      title: `CRT Range: ${crt.status}`,
      bias: latest.close > crt.mid ? 'Bullish' : 'Bearish',
      confirmationStatus: crt.confirmationStatus,
      ruleDescription: crt.ruleDescription,
      priceLevel: crt.mid,
      time: crt.endTime,
      explanation: `Reference CRT High ${crt.high.toFixed(2)} · 50% Mid ${crt.mid.toFixed(2)} · Low ${crt.low.toFixed(2)}.`,
    });
  }

  return observations;
}

import type { OhlcBar } from '../types/terminal';
import { computeEMA, computeRSI } from './technicalAnalysis';

export interface PatternFrequencyStat {
  pattern: string;
  sampleSize: number;
  winRatePct: number;
  mean5BarReturnPct: number;
  ci95LowPct: number;
  ci95HighPct: number;
  validationStatus: 'Exploratory (Low n)' | 'Moderate Sample' | 'Out-of-Sample Checked';
}

export interface RegimeMetrics {
  currentRegime: 'Low-Vol Trending' | 'High-Vol Trending' | 'Low-Vol Range' | 'High-Vol Chop';
  annualizedVolPct: number;
  volPercentile: number;
  efficiencyRatio: number;
  regimeCounts: Array<{ regime: string; bars: number; pct: number }>;
}

export interface OutcomeBin {
  bucket: string;
  count: number;
  midpointPct: number;
}

export interface MonteCarloFanPoint {
  step: number;
  p10: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
}

export interface WalkForwardResult {
  ruleName: string;
  inSampleBars: number;
  outOfSampleBars: number;
  inSampleReturnPct: number;
  outOfSampleReturnPct: number;
  inSampleSharpeLike: number;
  outOfSampleSharpeLike: number;
  outOfSampleMaxDrawdownPct: number;
  overfitWarning: boolean;
}

export interface QuantLabReport {
  sampleSize: number;
  dateRangeLabel: string;
  patternStats: PatternFrequencyStat[];
  regimes: RegimeMetrics;
  returnDistribution: {
    meanPct: number;
    stdPct: number;
    p5Pct: number;
    p95Pct: number;
    bins: OutcomeBin[];
  };
  monteCarlo: {
    pathsCount: number;
    horizonBars: number;
    fan: MonteCarloFanPoint[];
    medianTerminalPct: number;
    p10TerminalPct: number;
    p90TerminalPct: number;
  };
  walkForward: WalkForwardResult[];
}

function wilsonCI(wins: number, n: number): [number, number] {
  if (n === 0) return [0, 0];
  const z = 1.96;
  const p = wins / n;
  const denom = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return [Math.max(0, (center - half) * 100), Math.min(100, (center + half) * 100)];
}

export function runQuantAnalysis(bars: OhlcBar[], timeframe: string): QuantLabReport | null {
  if (bars.length < 40) return null;

  const logReturns: number[] = [];
  const pctReturns: number[] = [];
  for (let i = 1; i < bars.length; i += 1) {
    const r = (bars[i].close - bars[i - 1].close) / bars[i - 1].close;
    pctReturns.push(r * 100);
    logReturns.push(Math.log(bars[i].close / bars[i - 1].close));
  }

  const periodsPerYear =
    timeframe === '15m' ? 252 * 26 : timeframe === '1H' ? 252 * 7 : timeframe === '4H' ? 252 * 2 : timeframe === '1W' ? 52 : 252;

  // Rolling 20-bar annualized volatility
  const rollingVols: number[] = [];
  for (let i = 20; i <= logReturns.length; i += 1) {
    const win = logReturns.slice(i - 20, i);
    const mean = win.reduce((a, b) => a + b, 0) / win.length;
    const variance = win.reduce((a, b) => a + (b - mean) ** 2, 0) / (win.length - 1);
    rollingVols.push(Math.sqrt(variance) * Math.sqrt(periodsPerYear) * 100);
  }
  const currentVol = rollingVols[rollingVols.length - 1] ?? 0;
  const sortedVols = [...rollingVols].sort((a, b) => a - b);
  const rankIdx = sortedVols.findIndex((v) => v >= currentVol);
  const volPercentile = sortedVols.length > 0 ? Math.round(((rankIdx === -1 ? sortedVols.length : rankIdx) / sortedVols.length) * 100) : 50;

  // Efficiency Ratio (Kaufman) over last 20 bars
  const tail20 = bars.slice(-21);
  const netMove = Math.abs(tail20[tail20.length - 1].close - tail20[0].close);
  let sumPath = 0;
  for (let i = 1; i < tail20.length; i += 1) {
    sumPath += Math.abs(tail20[i].close - tail20[i - 1].close);
  }
  const efficiencyRatio = sumPath > 0 ? netMove / sumPath : 0;

  // Regime classification across history
  const medianVol = sortedVols[Math.floor(sortedVols.length / 2)] ?? currentVol;
  const regimeMap: Record<string, number> = {
    'Low-Vol Trending': 0,
    'High-Vol Trending': 0,
    'Low-Vol Range': 0,
    'High-Vol Chop': 0,
  };

  for (let i = 20; i < bars.length; i += 1) {
    const win = bars.slice(i - 20, i + 1);
    const net = Math.abs(win[win.length - 1].close - win[0].close);
    let path = 0;
    for (let k = 1; k < win.length; k += 1) path += Math.abs(win[k].close - win[k - 1].close);
    const er = path > 0 ? net / path : 0;
    const v = rollingVols[i - 20] ?? currentVol;
    const highVol = v >= medianVol;
    const trending = er >= 0.32;
    const label = trending
      ? highVol
        ? 'High-Vol Trending'
        : 'Low-Vol Trending'
      : highVol
        ? 'High-Vol Chop'
        : 'Low-Vol Range';
    regimeMap[label] += 1;
  }

  const totalRegimeBars = Object.values(regimeMap).reduce((a, b) => a + b, 0) || 1;
  const currentRegime: RegimeMetrics['currentRegime'] =
    efficiencyRatio >= 0.32
      ? currentVol >= medianVol
        ? 'High-Vol Trending'
        : 'Low-Vol Trending'
      : currentVol >= medianVol
        ? 'High-Vol Chop'
        : 'Low-Vol Range';

  // Causal Pattern Frequency & Conditional Probability (strictly forward 5-bar return)
  const rsiSeries = computeRSI(bars, 14);
  const rsiMap = new Map(rsiSeries.map((r) => [r.time, r.value]));
  const ema20 = computeEMA(bars, 20);
  const ema50 = computeEMA(bars, 50);
  const e20Map = new Map(ema20.map((e) => [e.time, e.value]));
  const e50Map = new Map(ema50.map((e) => [e.time, e.value]));

  const buckets: Record<string, number[]> = {
    'RSI(14) < 35 Oversold': [],
    'RSI(14) > 65 Overbought': [],
    'EMA20 Cross Above EMA50': [],
    'Bullish FVG Formation': [],
    'Bearish FVG Formation': [],
  };

  for (let i = 51; i < bars.length - 5; i += 1) {
    const t = bars[i].time;
    const prevT = bars[i - 1].time;
    const fwd5 = ((bars[i + 5].close - bars[i].close) / bars[i].close) * 100;

    const r = rsiMap.get(t);
    if (r !== undefined) {
      if (r < 35) buckets['RSI(14) < 35 Oversold'].push(fwd5);
      if (r > 65) buckets['RSI(14) > 65 Overbought'].push(fwd5);
    }

    const e20 = e20Map.get(t);
    const e50 = e50Map.get(t);
    const pe20 = e20Map.get(prevT);
    const pe50 = e50Map.get(prevT);
    if (e20 !== undefined && e50 !== undefined && pe20 !== undefined && pe50 !== undefined) {
      if (e20 > e50 && pe20 <= pe50) {
        buckets['EMA20 Cross Above EMA50'].push(fwd5);
      }
    }

    if (bars[i].low > bars[i - 2].high) {
      buckets['Bullish FVG Formation'].push(fwd5);
    }
    if (bars[i].high < bars[i - 2].low) {
      buckets['Bearish FVG Formation'].push(fwd5);
    }
  }

  const patternStats: PatternFrequencyStat[] = Object.entries(buckets).map(([pattern, returns]) => {
    const n = returns.length;
    const wins = returns.filter((r) => r > 0).length;
    const mean = n > 0 ? returns.reduce((a, b) => a + b, 0) / n : 0;
    const [ciLow, ciHigh] = wilsonCI(wins, n);
    return {
      pattern,
      sampleSize: n,
      winRatePct: n > 0 ? (wins / n) * 100 : 0,
      mean5BarReturnPct: mean,
      ci95LowPct: ciLow,
      ci95HighPct: ciHigh,
      validationStatus: n < 15 ? 'Exploratory (Low n)' : 'Moderate Sample',
    };
  });

  // Outcome Distribution Histogram
  const sortedR = [...pctReturns].sort((a, b) => a - b);
  const meanPct = pctReturns.reduce((a, b) => a + b, 0) / pctReturns.length;
  const stdPct = Math.sqrt(pctReturns.reduce((a, b) => a + (b - meanPct) ** 2, 0) / (pctReturns.length - 1));
  const p5Pct = sortedR[Math.floor(sortedR.length * 0.05)] ?? 0;
  const p95Pct = sortedR[Math.floor(sortedR.length * 0.95)] ?? 0;

  const minEdge = Math.max(-8, Math.floor(p5Pct * 1.5));
  const maxEdge = Math.min(8, Math.ceil(p95Pct * 1.5));
  const binCount = 12;
  const stepSize = Math.max(0.25, (maxEdge - minEdge) / binCount);
  const bins: OutcomeBin[] = Array.from({ length: binCount }, (_, idx) => {
    const low = minEdge + idx * stepSize;
    const high = low + stepSize;
    const count = pctReturns.filter((r) => (idx === 0 ? r <= high : idx === binCount - 1 ? r > low : r > low && r <= high)).length;
    return {
      bucket: `${low.toFixed(1)}%`,
      count,
      midpointPct: (low + high) / 2,
    };
  });

  // Deterministic seeded Monte Carlo Bootstrap (200 paths x 30 bars)
  const pathsCount = 200;
  const horizonBars = 30;
  let seed = bars[bars.length - 1].time % 100000;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const paths: number[][] = [];
  for (let p = 0; p < pathsCount; p += 1) {
    const path = [100];
    let val = 100;
    for (let s = 1; s <= horizonBars; s += 1) {
      const idx = Math.floor(rand() * logReturns.length);
      val *= Math.exp(logReturns[idx]);
      path.push(val);
    }
    paths.push(path);
  }

  const fan: MonteCarloFanPoint[] = [];
  for (let s = 0; s <= horizonBars; s += 1) {
    const vals = paths.map((p) => p[s] - 100).sort((a, b) => a - b);
    fan.push({
      step: s,
      p10: vals[Math.floor(pathsCount * 0.1)],
      p25: vals[Math.floor(pathsCount * 0.25)],
      p50: vals[Math.floor(pathsCount * 0.5)],
      p75: vals[Math.floor(pathsCount * 0.75)],
      p90: vals[Math.floor(pathsCount * 0.9)],
    });
  }
  const finalFan = fan[fan.length - 1];

  // Walk-Forward Analysis (70% In-Sample / 30% Out-of-Sample, 1-bar causal lag)
  const splitIdx = Math.floor(bars.length * 0.7);
  function evalStrategy(sliceStart: number, sliceEnd: number, mode: 'trend' | 'meanrev') {
    let eq = 1;
    let peak = 1;
    let maxDd = 0;
    const stratReturns: number[] = [];

    for (let i = Math.max(52, sliceStart); i < sliceEnd; i += 1) {
      const sigTime = bars[i - 1].time; // strictly prior bar (zero look-ahead)
      const e20 = e20Map.get(sigTime);
      const e50 = e50Map.get(sigTime);
      const r = rsiMap.get(sigTime);
      let pos = 0;
      if (mode === 'trend' && e20 !== undefined && e50 !== undefined) {
        pos = e20 > e50 ? 1 : 0;
      } else if (mode === 'meanrev' && r !== undefined) {
        pos = r < 40 ? 1 : r > 65 ? 0 : 0.5;
      }
      const barRet = ((bars[i].close - bars[i - 1].close) / bars[i - 1].close) * pos;
      stratReturns.push(barRet);
      eq *= 1 + barRet;
      if (eq > peak) peak = eq;
      const dd = ((peak - eq) / peak) * 100;
      if (dd > maxDd) maxDd = dd;
    }

    const m = stratReturns.length > 0 ? stratReturns.reduce((a, b) => a + b, 0) / stratReturns.length : 0;
    const sd =
      stratReturns.length > 1
        ? Math.sqrt(stratReturns.reduce((a, b) => a + (b - m) ** 2, 0) / (stratReturns.length - 1))
        : 0;
    const sharpeLike = sd > 0 ? (m / sd) * Math.sqrt(periodsPerYear) : 0;
    return {
      retPct: (eq - 1) * 100,
      sharpeLike,
      maxDd,
      bars: stratReturns.length,
    };
  }

  const trendIS = evalStrategy(52, splitIdx, 'trend');
  const trendOOS = evalStrategy(splitIdx, bars.length, 'trend');
  const mrIS = evalStrategy(52, splitIdx, 'meanrev');
  const mrOOS = evalStrategy(splitIdx, bars.length, 'meanrev');

  const walkForward: WalkForwardResult[] = [
    {
      ruleName: 'Causal EMA(20) > EMA(50) Trend Filter',
      inSampleBars: trendIS.bars,
      outOfSampleBars: trendOOS.bars,
      inSampleReturnPct: trendIS.retPct,
      outOfSampleReturnPct: trendOOS.retPct,
      inSampleSharpeLike: trendIS.sharpeLike,
      outOfSampleSharpeLike: trendOOS.sharpeLike,
      outOfSampleMaxDrawdownPct: trendOOS.maxDd,
      overfitWarning: trendOOS.sharpeLike < trendIS.sharpeLike * 0.5 || trendOOS.retPct < 0,
    },
    {
      ruleName: 'Causal RSI(14) Pullback Exposure',
      inSampleBars: mrIS.bars,
      outOfSampleBars: mrOOS.bars,
      inSampleReturnPct: mrIS.retPct,
      outOfSampleReturnPct: mrOOS.retPct,
      inSampleSharpeLike: mrIS.sharpeLike,
      outOfSampleSharpeLike: mrOOS.sharpeLike,
      outOfSampleMaxDrawdownPct: mrOOS.maxDd,
      overfitWarning: mrOOS.sharpeLike < mrIS.sharpeLike * 0.5 || mrOOS.retPct < 0,
    },
  ];

  return {
    sampleSize: bars.length,
    dateRangeLabel: `${new Date(bars[0].time * 1000).toISOString().slice(0, 10)} to ${new Date(bars[bars.length - 1].time * 1000).toISOString().slice(0, 10)}`,
    patternStats,
    regimes: {
      currentRegime,
      annualizedVolPct: currentVol,
      volPercentile,
      efficiencyRatio,
      regimeCounts: Object.entries(regimeMap).map(([regime, count]) => ({
        regime,
        bars: count,
        pct: (count / totalRegimeBars) * 100,
      })),
    },
    returnDistribution: {
      meanPct,
      stdPct,
      p5Pct,
      p95Pct,
      bins,
    },
    monteCarlo: {
      pathsCount,
      horizonBars,
      fan,
      medianTerminalPct: finalFan.p50,
      p10TerminalPct: finalFan.p10,
      p90TerminalPct: finalFan.p90,
    },
    walkForward,
  };
}

export function computePearsonCorrelation(seriesA: OhlcBar[], seriesB: OhlcBar[]): { r: number | null; sampleSize: number } {
  const mapA = new Map<string, number>();
  for (let i = 1; i < seriesA.length; i += 1) {
    const day = new Date(seriesA[i].time * 1000).toISOString().slice(0, 10);
    mapA.set(day, (seriesA[i].close - seriesA[i - 1].close) / seriesA[i - 1].close);
  }
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 1; i < seriesB.length; i += 1) {
    const day = new Date(seriesB[i].time * 1000).toISOString().slice(0, 10);
    const rx = mapA.get(day);
    if (rx !== undefined) {
      xs.push(rx);
      ys.push((seriesB[i].close - seriesB[i - 1].close) / seriesB[i - 1].close);
    }
  }
  if (xs.length < 15) return { r: null, sampleSize: xs.length };
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < xs.length; i += 1) {
    const vx = xs[i] - mx;
    const vy = ys[i] - my;
    num += vx * vy;
    dx += vx * vx;
    dy += vy * vy;
  }
  const denom = Math.sqrt(dx * dy);
  return { r: denom > 0 ? num / denom : 0, sampleSize: xs.length };
}

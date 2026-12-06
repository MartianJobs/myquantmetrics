import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type SeriesMarker,
  type Time,
} from 'lightweight-charts';
import {
  Trash2,
  AlertTriangle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  ChartDrawing,
  DrawingToolType,
  MarketSeriesResponse,
  OhlcBar,
  TechnicalOverlaysConfig,
} from '../types/terminal';
import {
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

interface TradingChartProps {
  marketData: MarketSeriesResponse | null;
  loading: boolean;
  overlays: TechnicalOverlaysConfig;
  activeTool: DrawingToolType;
  drawings: ChartDrawing[];
  onAddDrawing: (drawing: Omit<ChartDrawing, 'id' | 'createdAt'>) => void;
  onDeleteDrawing: (id: string) => void;
  onRetry: () => void;
}

interface OverlayBoxPixel {
  id: string;
  x1: number;
  x2: number;
  y1: number;
  y2: number;
  label: string;
  kind: 'fvg-bull' | 'fvg-bear' | 'ob-bull' | 'ob-bear';
}

interface DrawingPixel {
  id: string;
  toolType: ChartDrawing['toolType'];
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  label: string;
  p1Price: number;
  p2Price: number;
}

export const TradingChart: React.FC<TradingChartProps> = ({
  marketData,
  loading,
  overlays,
  activeTool,
  drawings,
  onAddDrawing,
  onDeleteDrawing,
  onRetry,
}) => {
  const mainContainerRef = useRef<HTMLDivElement | null>(null);
  const rsiContainerRef = useRef<HTMLDivElement | null>(null);
  const macdContainerRef = useRef<HTMLDivElement | null>(null);
  const atrContainerRef = useRef<HTMLDivElement | null>(null);

  const mainChartRef = useRef<IChartApi | null>(null);
  const rsiChartRef = useRef<IChartApi | null>(null);
  const macdChartRef = useRef<IChartApi | null>(null);
  const atrChartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick', Time> | null>(null);

  const [hoveredBar, setHoveredBar] = useState<OhlcBar | null>(null);
  const [overlayBoxes, setOverlayBoxes] = useState<OverlayBoxPixel[]>([]);
  const [drawingPixels, setDrawingPixels] = useState<DrawingPixel[]>([]);
  const [draftAnchor, setDraftAnchor] = useState<{ time: number; price: number } | null>(null);
  const [pendingNote, setPendingNote] = useState<{ time: number; price: number } | null>(null);
  const [noteText, setNoteText] = useState('');

  const visibleBars = marketData?.bars ?? [];
  const excludeForming = marketData?.lastBarComplete === false;

  const indicators = useMemo(() => {
    return {
      ema20: computeEMA(visibleBars, 20),
      ema50: computeEMA(visibleBars, 50),
      ema200: computeEMA(visibleBars, 200),
      rsi: computeRSI(visibleBars, 14),
      macd: computeMACD(visibleBars, 12, 26, 9),
      atr: computeATR(visibleBars, 14),
      sr: detectSupportResistance(visibleBars, 5),
      fib: computeFibonacciLevels(visibleBars, 90),
      structure: detectMarketStructure(visibleBars, 4, excludeForming),
      fvgs: detectFairValueGaps(visibleBars, excludeForming),
      obs: detectOrderBlocks(visibleBars, excludeForming),
      liquidity: detectLiquidityLevels(visibleBars, 4, excludeForming),
      crt: computeCrtRange(visibleBars, excludeForming),
    };
  }, [visibleBars, excludeForming]);

  // Sync pixel positions for FVG, OB, and user drawings
  const syncSvgOverlays = useMemo(() => {
    return () => {
      const chart = mainChartRef.current;
      const series = candleSeriesRef.current;
      const container = mainContainerRef.current;
      if (!chart || !series || !container || visibleBars.length === 0) {
        setOverlayBoxes([]);
        setDrawingPixels([]);
        return;
      }

      const timeScale = chart.timeScale();
      const width = container.clientWidth;
      const boxes: OverlayBoxPixel[] = [];

      if (overlays.fairValueGaps) {
        for (const fvg of indicators.fvgs) {
          const x1 = timeScale.timeToCoordinate(fvg.startTime as Time);
          const x2Raw = timeScale.timeToCoordinate(fvg.endTime as Time);
          const y1 = series.priceToCoordinate(fvg.top);
          const y2 = series.priceToCoordinate(fvg.bottom);
          if (x1 !== null && y1 !== null && y2 !== null) {
            boxes.push({
              id: fvg.id,
              x1,
              x2: x2Raw !== null ? Math.max(x1 + 28, x2Raw) : Math.max(x1 + 40, width - 64),
              y1: Math.min(y1, y2),
              y2: Math.max(y1, y2),
              label: `${fvg.direction === 'Bullish' ? 'FVG+' : 'FVG-'}${fvg.mitigated ? ' (Mit)' : ''}`,
              kind: fvg.direction === 'Bullish' ? 'fvg-bull' : 'fvg-bear',
            });
          }
        }
      }

      if (overlays.orderBlocks) {
        for (const ob of indicators.obs) {
          const x1 = timeScale.timeToCoordinate(ob.time as Time);
          const y1 = series.priceToCoordinate(ob.top);
          const y2 = series.priceToCoordinate(ob.bottom);
          if (x1 !== null && y1 !== null && y2 !== null) {
            boxes.push({
              id: ob.id,
              x1,
              x2: Math.min(width - 60, x1 + 110),
              y1: Math.min(y1, y2),
              y2: Math.max(y1, y2),
              label: ob.direction === 'Bullish' ? 'OB+' : 'OB-',
              kind: ob.direction === 'Bullish' ? 'ob-bull' : 'ob-bear',
            });
          }
        }
      }

      setOverlayBoxes(boxes);

      const dPixels: DrawingPixel[] = [];
      for (const d of drawings) {
        const x1 = timeScale.timeToCoordinate(d.p1Time as Time);
        const y1 = series.priceToCoordinate(d.p1Price);
        const x2 = timeScale.timeToCoordinate(d.p2Time as Time);
        const y2 = series.priceToCoordinate(d.p2Price);
        if (y1 !== null) {
          dPixels.push({
            id: d.id,
            toolType: d.toolType,
            x1: x1 ?? 0,
            y1,
            x2: x2 ?? width - 64,
            y2: y2 ?? y1,
            color: d.color,
            label: d.label,
            p1Price: d.p1Price,
            p2Price: d.p2Price,
          });
        }
      }
      setDrawingPixels(dPixels);
    };
  }, [visibleBars, overlays.fairValueGaps, overlays.orderBlocks, indicators.fvgs, indicators.obs, drawings]);

  // Initialize and update Main Chart
  useEffect(() => {
    const container = mainContainerRef.current;
    if (!container || visibleBars.length === 0) return;

    const chart = createChart(container, {
      layout: {
        background: { type: ColorType.Solid, color: '#0A0E17' },
        textColor: '#94A3B8',
        fontFamily: 'JetBrains Mono, monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: 'rgba(148, 163, 184, 0.06)' },
        horzLines: { color: 'rgba(148, 163, 184, 0.06)' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: 'rgba(34, 211, 238, 0.4)', style: LineStyle.Dashed, labelBackgroundColor: '#0E7490' },
        horzLine: { color: 'rgba(34, 211, 238, 0.4)', style: LineStyle.Dashed, labelBackgroundColor: '#0E7490' },
      },
      rightPriceScale: {
        borderColor: 'rgba(148, 163, 184, 0.14)',
        scaleMargins: { top: 0.08, bottom: overlays.volume ? 0.22 : 0.08 },
      },
      timeScale: {
        borderColor: 'rgba(148, 163, 184, 0.14)',
        timeVisible: true,
        secondsVisible: false,
      },
      width: container.clientWidth,
      height: container.clientHeight,
    });

    mainChartRef.current = chart;

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#10B981',
      downColor: '#EF4444',
      borderVisible: false,
      wickUpColor: '#10B981',
      wickDownColor: '#EF4444',
    });
    candleSeriesRef.current = candleSeries;

    candleSeries.setData(
      visibleBars.map((b) => ({
        time: b.time as Time,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
      }))
    );

    if (overlays.volume) {
      const volSeries = chart.addSeries(HistogramSeries, {
        priceFormat: { type: 'volume' },
        priceScaleId: 'volume',
      });
      chart.priceScale('volume').applyOptions({
        scaleMargins: { top: 0.82, bottom: 0 },
      });
      volSeries.setData(
        visibleBars.map((b) => ({
          time: b.time as Time,
          value: b.volume,
          color: b.close >= b.open ? 'rgba(16, 185, 129, 0.28)' : 'rgba(239, 68, 68, 0.28)',
        }))
      );
    }

    if (overlays.ema20 && indicators.ema20.length > 0) {
      const s = chart.addSeries(LineSeries, { color: '#22D3EE', lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
      s.setData(indicators.ema20.map((p) => ({ time: p.time as Time, value: p.value })));
    }
    if (overlays.ema50 && indicators.ema50.length > 0) {
      const s = chart.addSeries(LineSeries, { color: '#3B82F6', lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
      s.setData(indicators.ema50.map((p) => ({ time: p.time as Time, value: p.value })));
    }
    if (overlays.ema200 && indicators.ema200.length > 0) {
      const s = chart.addSeries(LineSeries, { color: '#F59E0B', lineWidth: 2, priceLineVisible: false, lastValueVisible: false });
      s.setData(indicators.ema200.map((p) => ({ time: p.time as Time, value: p.value })));
    }

    const priceLines: IPriceLine[] = [];

    if (overlays.supportResistance) {
      for (const lvl of indicators.sr) {
        priceLines.push(
          candleSeries.createPriceLine({
            price: lvl.price,
            color: lvl.kind === 'Resistance' ? 'rgba(239, 68, 68, 0.55)' : 'rgba(16, 185, 129, 0.55)',
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: `${lvl.kind === 'Resistance' ? 'RES' : 'SUP'} (${lvl.touches})`,
          })
        );
      }
    }

    if (overlays.fibonacci && indicators.fib) {
      for (const f of indicators.fib.levels) {
        priceLines.push(
          candleSeries.createPriceLine({
            price: f.price,
            color: f.ratio === 0.618 || f.ratio === 0.5 ? 'rgba(56, 189, 248, 0.7)' : 'rgba(148, 163, 184, 0.3)',
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: true,
            title: `Fib ${f.label}`,
          })
        );
      }
    }

    if (overlays.crtRange && indicators.crt) {
      const crt = indicators.crt;
      priceLines.push(
        candleSeries.createPriceLine({
          price: crt.high,
          color: '#A855F7',
          lineWidth: 1,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: 'CRT High',
        }),
        candleSeries.createPriceLine({
          price: crt.mid,
          color: 'rgba(168, 85, 247, 0.55)',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: 'CRT 50%',
        }),
        candleSeries.createPriceLine({
          price: crt.low,
          color: '#A855F7',
          lineWidth: 1,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: 'CRT Low',
        })
      );
    }

    if (overlays.liquidity) {
      for (const l of indicators.liquidity) {
        priceLines.push(
          candleSeries.createPriceLine({
            price: l.price,
            color: l.kind === 'Sweep' ? '#F43F5E' : '#FBBF24',
            lineWidth: 1,
            lineStyle: LineStyle.SparseDotted,
            axisLabelVisible: true,
            title: l.kind,
          })
        );
      }
    }

    if (overlays.marketStructure && indicators.structure.markers.length > 0) {
      const sortedMarkers: SeriesMarker<Time>[] = [...indicators.structure.markers]
        .sort((a, b) => a.time - b.time)
        .map((m) => ({
          time: m.time as Time,
          position: m.position,
          color: m.color,
          shape: m.shape,
          text: m.text,
        }));
      createSeriesMarkers(candleSeries, sortedMarkers);
    }

    // Default zoom: focus on the most recent ~75 candles with slight right margin
    const totalBars = visibleBars.length;
    const recentWindow = Math.min(totalBars, 75);
    if (totalBars > 0) {
      chart.timeScale().setVisibleLogicalRange({
        from: Math.max(0, totalBars - recentWindow),
        to: totalBars - 1 + 4,
      });
    } else {
      chart.timeScale().fitContent();
    }

    const syncSubPanelsRange = () => {
      const timeRange = chart.timeScale().getVisibleRange();
      if (!timeRange) return;
      for (const subChart of [rsiChartRef.current, macdChartRef.current, atrChartRef.current]) {
        if (!subChart) continue;
        try {
          subChart.timeScale().setVisibleRange(timeRange);
        } catch {
          // Ignore if sub-panel series does not overlap current time range yet
        }
      }
    };

    const barByTime = new Map(visibleBars.map((b) => [b.time, b]));
    chart.subscribeCrosshairMove((param) => {
      if (!param.time || typeof param.time !== 'number') {
        setHoveredBar(null);
        return;
      }
      setHoveredBar(barByTime.get(param.time) ?? null);
    });

    const handleRangeSync = () => {
      requestAnimationFrame(() => {
        syncSvgOverlays();
        syncSubPanelsRange();
      });
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(handleRangeSync);

    const observer = new ResizeObserver(() => {
      if (container) {
        chart.applyOptions({ width: container.clientWidth, height: container.clientHeight });
        requestAnimationFrame(() => {
          syncSvgOverlays();
          syncSubPanelsRange();
        });
      }
    });
    observer.observe(container);

    requestAnimationFrame(() => {
      syncSvgOverlays();
      syncSubPanelsRange();
    });

    return () => {
      observer.disconnect();
      chart.remove();
      mainChartRef.current = null;
      candleSeriesRef.current = null;
    };
  }, [visibleBars, overlays, indicators, syncSvgOverlays]);

  // Re-sync SVG overlay coordinates when drawings change
  useEffect(() => {
    requestAnimationFrame(syncSvgOverlays);
  }, [drawings, syncSvgOverlays]);

  // Sub-panel: RSI
  useEffect(() => {
    const container = rsiContainerRef.current;
    if (!overlays.rsi || !container || indicators.rsi.length === 0) return;

    const chart = createChart(container, {
      layout: { background: { type: ColorType.Solid, color: '#0B101B' }, textColor: '#94A3B8', fontFamily: 'JetBrains Mono, monospace', fontSize: 10 },
      grid: { vertLines: { color: 'rgba(148,163,184,0.05)' }, horzLines: { color: 'rgba(148,163,184,0.05)' } },
      rightPriceScale: { borderColor: 'rgba(148,163,184,0.14)' },
      timeScale: { borderColor: 'rgba(148,163,184,0.14)', visible: false },
      width: container.clientWidth,
      height: container.clientHeight,
    });
    rsiChartRef.current = chart;
    const series = chart.addSeries(LineSeries, { color: '#22D3EE', lineWidth: 2, priceLineVisible: false });
    series.setData(indicators.rsi.map((p) => ({ time: p.time as Time, value: p.value })));
    series.createPriceLine({ price: 70, color: 'rgba(239, 68, 68, 0.45)', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false });
    series.createPriceLine({ price: 30, color: 'rgba(16, 185, 129, 0.45)', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false });

    const mainRange = mainChartRef.current?.timeScale().getVisibleRange();
    if (mainRange) {
      try {
        chart.timeScale().setVisibleRange(mainRange);
      } catch {
        chart.timeScale().fitContent();
      }
    } else {
      chart.timeScale().fitContent();
    }

    const ro = new ResizeObserver(() => {
      chart.applyOptions({ width: container.clientWidth, height: container.clientHeight });
    });
    ro.observe(container);
    return () => {
      ro.disconnect();
      rsiChartRef.current = null;
      chart.remove();
    };
  }, [overlays.rsi, indicators.rsi]);

  // Sub-panel: MACD
  useEffect(() => {
    const container = macdContainerRef.current;
    if (!overlays.macd || !container || indicators.macd.length === 0) return;

    const chart = createChart(container, {
      layout: { background: { type: ColorType.Solid, color: '#0B101B' }, textColor: '#94A3B8', fontFamily: 'JetBrains Mono, monospace', fontSize: 10 },
      grid: { vertLines: { color: 'rgba(148,163,184,0.05)' }, horzLines: { color: 'rgba(148,163,184,0.05)' } },
      rightPriceScale: { borderColor: 'rgba(148,163,184,0.14)' },
      timeScale: { borderColor: 'rgba(148,163,184,0.14)', visible: false },
      width: container.clientWidth,
      height: container.clientHeight,
    });
    macdChartRef.current = chart;
    const hist = chart.addSeries(HistogramSeries, { priceLineVisible: false });
    hist.setData(
      indicators.macd.map((p) => ({
        time: p.time as Time,
        value: p.histogram,
        color: p.histogram >= 0 ? 'rgba(16, 185, 129, 0.55)' : 'rgba(239, 68, 68, 0.55)',
      }))
    );
    const macdLine = chart.addSeries(LineSeries, { color: '#38BDF8', lineWidth: 2, priceLineVisible: false });
    macdLine.setData(indicators.macd.map((p) => ({ time: p.time as Time, value: p.macd })));
    const sigLine = chart.addSeries(LineSeries, { color: '#F59E0B', lineWidth: 1, priceLineVisible: false });
    sigLine.setData(indicators.macd.map((p) => ({ time: p.time as Time, value: p.signal })));

    const mainRange = mainChartRef.current?.timeScale().getVisibleRange();
    if (mainRange) {
      try {
        chart.timeScale().setVisibleRange(mainRange);
      } catch {
        chart.timeScale().fitContent();
      }
    } else {
      chart.timeScale().fitContent();
    }

    const ro = new ResizeObserver(() => {
      chart.applyOptions({ width: container.clientWidth, height: container.clientHeight });
    });
    ro.observe(container);
    return () => {
      ro.disconnect();
      macdChartRef.current = null;
      chart.remove();
    };
  }, [overlays.macd, indicators.macd]);

  // Sub-panel: ATR
  useEffect(() => {
    const container = atrContainerRef.current;
    if (!overlays.atr || !container || indicators.atr.length === 0) return;

    const chart = createChart(container, {
      layout: { background: { type: ColorType.Solid, color: '#0B101B' }, textColor: '#94A3B8', fontFamily: 'JetBrains Mono, monospace', fontSize: 10 },
      grid: { vertLines: { color: 'rgba(148,163,184,0.05)' }, horzLines: { color: 'rgba(148,163,184,0.05)' } },
      rightPriceScale: { borderColor: 'rgba(148,163,184,0.14)' },
      timeScale: { borderColor: 'rgba(148,163,184,0.14)', visible: false },
      width: container.clientWidth,
      height: container.clientHeight,
    });
    atrChartRef.current = chart;
    const atrLine = chart.addSeries(LineSeries, { color: '#A855F7', lineWidth: 2, priceLineVisible: false });
    atrLine.setData(indicators.atr.map((p) => ({ time: p.time as Time, value: p.value })));

    const mainRange = mainChartRef.current?.timeScale().getVisibleRange();
    if (mainRange) {
      try {
        chart.timeScale().setVisibleRange(mainRange);
      } catch {
        chart.timeScale().fitContent();
      }
    } else {
      chart.timeScale().fitContent();
    }

    const ro = new ResizeObserver(() => {
      chart.applyOptions({ width: container.clientWidth, height: container.clientHeight });
    });
    ro.observe(container);
    return () => {
      ro.disconnect();
      atrChartRef.current = null;
      chart.remove();
    };
  }, [overlays.atr, indicators.atr]);

  // Interactive click handler for Drawing Tools
  const handleChartClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (activeTool === 'cursor' || !mainChartRef.current || !candleSeriesRef.current || !marketData) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const price = candleSeriesRef.current.coordinateToPrice(y);
    const timeVal = mainChartRef.current.timeScale().coordinateToTime(x);
    if (price === null || timeVal === null || typeof timeVal !== 'number') return;

    if (activeTool === 'horizontal') {
      onAddDrawing({
        symbol: marketData.symbol,
        timeframe: marketData.timeframe,
        toolType: 'horizontal',
        label: `Level ${price.toFixed(2)}`,
        color: '#22D3EE',
        p1Time: timeVal,
        p1Price: price,
        p2Time: timeVal,
        p2Price: price,
      });
      return;
    }

    if (activeTool === 'note') {
      setPendingNote({ time: timeVal, price });
      return;
    }

    if (!draftAnchor) {
      setDraftAnchor({ time: timeVal, price });
    } else {
      const colorMap: Record<'trendline' | 'fib' | 'range', string> = {
        trendline: '#38BDF8',
        fib: '#F59E0B',
        range: '#10B981',
      };
      const tool = activeTool as 'trendline' | 'fib' | 'range';
      const pct = draftAnchor.price !== 0 ? ((price - draftAnchor.price) / draftAnchor.price) * 100 : 0;
      onAddDrawing({
        symbol: marketData.symbol,
        timeframe: marketData.timeframe,
        toolType: tool,
        label:
          tool === 'range'
            ? `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`
            : tool === 'fib'
              ? `Fib ${draftAnchor.price.toFixed(2)}–${price.toFixed(2)}`
              : 'Trendline',
        color: colorMap[tool],
        p1Time: draftAnchor.time,
        p1Price: draftAnchor.price,
        p2Time: timeVal,
        p2Price: price,
      });
      setDraftAnchor(null);
    }
  };

  const submitNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingNote || !marketData || !noteText.trim()) return;
    onAddDrawing({
      symbol: marketData.symbol,
      timeframe: marketData.timeframe,
      toolType: 'note',
      label: noteText.trim().slice(0, 80),
      color: '#38BDF8',
      p1Time: pendingNote.time,
      p1Price: pendingNote.price,
      p2Time: pendingNote.time,
      p2Price: pendingNote.price,
    });
    setNoteText('');
    setPendingNote(null);
  };

  const handleZoomStep = (direction: 'in' | 'out') => {
    const chart = mainChartRef.current;
    if (!chart) return;
    const range = chart.timeScale().getVisibleLogicalRange();
    if (!range) return;
    const span = Math.max(12, range.to - range.from);
    const delta = direction === 'in' ? -span * 0.25 : span * 0.35;
    const nextFrom = Math.max(0, range.to - Math.max(15, span + delta));
    chart.timeScale().setVisibleLogicalRange({ from: nextFrom, to: range.to });
  };

  const handleZoomRecent = (count = 75) => {
    const chart = mainChartRef.current;
    if (!chart || visibleBars.length === 0) return;
    const total = visibleBars.length;
    chart.timeScale().setVisibleLogicalRange({
      from: Math.max(0, total - Math.min(total, count)),
      to: total - 1 + 4,
    });
  };

  const handleFitAll = () => {
    mainChartRef.current?.timeScale().fitContent();
  };

  const activeBar = hoveredBar ?? (visibleBars.length > 0 ? visibleBars[visibleBars.length - 1] : null);
  const prevBar = visibleBars.length > 1 ? visibleBars[visibleBars.length - 2] : activeBar;
  const barChg = activeBar && prevBar && prevBar.close !== 0 ? ((activeBar.close - prevBar.close) / prevBar.close) * 100 : 0;

  const latestRsi = indicators.rsi.length > 0 ? indicators.rsi[indicators.rsi.length - 1].value : null;
  const latestMacd = indicators.macd.length > 0 ? indicators.macd[indicators.macd.length - 1] : null;
  const latestAtr = indicators.atr.length > 0 ? indicators.atr[indicators.atr.length - 1].value : null;

  if (loading && visibleBars.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-[#0A0E17] border border-slate-800/80 rounded-md min-h-[480px]">
        <div className="w-7 h-7 border-2 border-cyan-400/30 border-t-cyan-400 rounded-full animate-spin mb-3" />
        <p className="text-xs text-slate-400 font-mono">Fetching market series from data adapter...</p>
      </div>
    );
  }

  if (!marketData || !marketData.attribution.available || visibleBars.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-[#0A0E17] border border-slate-800/80 rounded-md min-h-[480px] p-6 text-center">
        <AlertTriangle className="w-7 h-7 text-amber-400 mb-3" />
        <h3 className="text-sm font-semibold text-slate-200 mb-1">Market Data Unavailable</h3>
        <p className="text-xs text-slate-400 max-w-md mb-4">
          {marketData?.attribution.error || 'Upstream market feed did not return OHLC bars. No synthetic or fabricated prices are displayed.'}
        </p>
        <div className="text-[11px] font-mono text-slate-500 mb-4">
          Source: {marketData?.attribution.sourceName ?? 'Market Adapter'} · Status: UNAVAILABLE
        </div>
        <button
          onClick={onRetry}
          className="px-4 py-2 text-xs font-medium bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 rounded transition-colors cursor-pointer"
        >
          Retry Feed Connection
        </button>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col bg-[#0A0E17] border border-slate-800/80 rounded-md overflow-hidden min-h-0">
      {/* Main Chart Container */}
      <div className="relative flex-1 min-h-[430px]">
        {/* Top-left OHLCV + EMA Crosshair Readout */}
        <div className="absolute top-2.5 left-3 z-20 pointer-events-none flex flex-wrap items-center gap-x-3 gap-y-1 bg-[#0A0E17]/85 backdrop-blur-xs px-2.5 py-1.5 rounded border border-slate-800/70">
          <span className="text-xs font-semibold text-slate-100 tracking-tight">{marketData.symbol}</span>
          <span className="text-[11px] text-slate-500">·</span>
          <span className="text-[11px] font-mono text-slate-400">{marketData.timeframe}</span>
          {activeBar && (
            <div className="flex items-center gap-2.5 text-[11px] font-mono tabular-nums">
              <span className="text-slate-400">
                O <span className="text-slate-200">{activeBar.open.toFixed(2)}</span>
              </span>
              <span className="text-slate-400">
                H <span className="text-slate-200">{activeBar.high.toFixed(2)}</span>
              </span>
              <span className="text-slate-400">
                L <span className="text-slate-200">{activeBar.low.toFixed(2)}</span>
              </span>
              <span className="text-slate-400">
                C <span className={activeBar.close >= activeBar.open ? 'text-emerald-400' : 'text-red-400'}>{activeBar.close.toFixed(2)}</span>
              </span>
              <span className={barChg >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                {barChg >= 0 ? '+' : ''}
                {barChg.toFixed(2)}%
              </span>
              {activeBar.volume > 0 && (
                <span className="text-slate-400">
                  Vol <span className="text-slate-300">{activeBar.volume.toLocaleString()}</span>
                </span>
              )}
            </div>
          )}
        </div>

        {/* Top-right Zoom Controls + Data Freshness & Source Attribution */}
        <div className="absolute top-2.5 right-16 z-20 flex items-center gap-2">
          <div className="flex items-center bg-[#0A0E17]/90 backdrop-blur-xs rounded border border-slate-800/80 p-0.5 gap-0.5">
            <button
              type="button"
              onClick={() => handleZoomStep('in')}
              title="Zoom in"
              className="p-1 text-slate-400 hover:text-cyan-300 rounded cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleZoomStep('out')}
              title="Zoom out"
              className="p-1 text-slate-400 hover:text-cyan-300 rounded cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleZoomRecent(75)}
              title="Zoom to recent 75 candles"
              className="px-2 py-0.5 text-[10px] font-mono font-medium text-cyan-300 hover:bg-cyan-500/15 rounded cursor-pointer"
            >
              Recent
            </button>
            <button
              type="button"
              onClick={handleFitAll}
              title="Fit all loaded bars"
              className="px-2 py-0.5 text-[10px] font-mono text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 rounded cursor-pointer"
            >
              All
            </button>
          </div>

          <div className="pointer-events-none hidden lg:flex items-center gap-2 bg-[#0A0E17]/85 backdrop-blur-xs px-2.5 py-1 rounded border border-slate-800/70 text-[11px] text-slate-400">
            <span className={marketData.attribution.dataType === 'live' ? 'text-emerald-400 font-medium' : 'text-cyan-300 font-medium'}>
              {marketData.attribution.dataType.toUpperCase()}
            </span>
            <span aria-hidden="true">·</span>
            <span>{marketData.attribution.sourceName}</span>
            {marketData.attribution.observationTimestamp && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {new Date(marketData.attribution.observationTimestamp).toISOString().slice(0, 16).replace('T', ' ')} UTC
                </span>
              </>
            )}
          </div>
        </div>

        {/* Active Drawing Prompt */}
        {activeTool !== 'cursor' && (
          <div className="absolute bottom-3 left-3 z-20 bg-[#0F1523]/95 border border-cyan-500/35 px-3 py-1.5 rounded text-[11px] text-cyan-200 flex items-center gap-2">
            <span>
              {activeTool === 'horizontal'
                ? 'Click chart to place horizontal level'
                : activeTool === 'note'
                  ? 'Click chart to attach text annotation'
                  : draftAnchor
                    ? `Click second anchor point (${activeTool})`
                    : `Click first anchor point (${activeTool})`}
            </span>
            {draftAnchor && (
              <button
                onClick={() => setDraftAnchor(null)}
                className="text-slate-400 hover:text-slate-200 underline cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>
        )}

        {/* Inline Annotation Popover */}
        {pendingNote && (
          <form
            onSubmit={submitNote}
            className="absolute top-14 left-4 z-30 bg-[#141C2E] border border-cyan-500/40 rounded p-2.5 flex items-center gap-2 shadow-xl"
          >
            <input
              type="text"
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder={`Note @ ${pendingNote.price.toFixed(2)}...`}
              autoFocus
              maxLength={80}
              className="bg-[#0A0E17] border border-slate-700 rounded px-2.5 py-1 text-xs text-slate-100 focus:outline-none focus:border-cyan-400 w-52"
            />
            <button
              type="submit"
              className="px-2.5 py-1 text-xs font-medium bg-cyan-500 text-slate-950 rounded hover:bg-cyan-400 cursor-pointer"
            >
              Add
            </button>
            <button
              type="button"
              onClick={() => setPendingNote(null)}
              className="px-2 py-1 text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
          </form>
        )}

        {/* Lightweight Charts Canvas */}
        <div
          ref={mainContainerRef}
          onClick={handleChartClick}
          className={`w-full h-full ${activeTool !== 'cursor' ? 'cursor-crosshair' : ''}`}
        />

        {/* SVG Precision Overlay for FVGs, Order Blocks, and User Drawings */}
        <svg className="absolute inset-0 w-full h-full pointer-events-none z-10 overflow-hidden">
          {overlayBoxes.map((b) => {
            const fill =
              b.kind === 'fvg-bull'
                ? 'rgba(16, 185, 129, 0.12)'
                : b.kind === 'fvg-bear'
                  ? 'rgba(239, 68, 68, 0.12)'
                  : b.kind === 'ob-bull'
                    ? 'rgba(34, 211, 238, 0.12)'
                    : 'rgba(245, 158, 11, 0.12)';
            const stroke =
              b.kind === 'fvg-bull'
                ? 'rgba(16, 185, 129, 0.45)'
                : b.kind === 'fvg-bear'
                  ? 'rgba(239, 68, 68, 0.45)'
                  : b.kind === 'ob-bull'
                    ? 'rgba(34, 211, 238, 0.5)'
                    : 'rgba(245, 158, 11, 0.5)';
            const h = Math.max(4, b.y2 - b.y1);
            const w = Math.max(16, b.x2 - b.x1);
            return (
              <g key={b.id}>
                <rect x={b.x1} y={b.y1} width={w} height={h} fill={fill} stroke={stroke} strokeWidth={1} />
                <text x={b.x1 + 4} y={b.y1 + 11} fill={stroke} fontSize="10" fontFamily="JetBrains Mono, monospace">
                  {b.label}
                </text>
              </g>
            );
          })}

          {drawingPixels.map((d) => {
            if (d.toolType === 'horizontal') {
              return (
                <g key={d.id}>
                  <line x1={0} y1={d.y1} x2="100%" y2={d.y1} stroke={d.color} strokeWidth={1.25} strokeDasharray="4 3" />
                  <text x={10} y={d.y1 - 4} fill={d.color} fontSize="10" fontFamily="JetBrains Mono, monospace">
                    {d.label}
                  </text>
                </g>
              );
            }
            if (d.toolType === 'trendline') {
              return (
                <g key={d.id}>
                  <line x1={d.x1} y1={d.y1} x2={d.x2} y2={d.y2} stroke={d.color} strokeWidth={1.75} />
                  <circle cx={d.x1} cy={d.y1} r={3} fill={d.color} />
                  <circle cx={d.x2} cy={d.y2} r={3} fill={d.color} />
                </g>
              );
            }
            if (d.toolType === 'range') {
              const rx = Math.min(d.x1, d.x2);
              const ry = Math.min(d.y1, d.y2);
              const rw = Math.max(4, Math.abs(d.x2 - d.x1));
              const rh = Math.max(4, Math.abs(d.y2 - d.y1));
              return (
                <g key={d.id}>
                  <rect x={rx} y={ry} width={rw} height={rh} fill="rgba(16, 185, 129, 0.1)" stroke={d.color} strokeWidth={1} />
                  <text x={rx + 6} y={ry + 13} fill={d.color} fontSize="10" fontFamily="JetBrains Mono, monospace">
                    {d.label}
                  </text>
                </g>
              );
            }
            if (d.toolType === 'fib') {
              const rx = Math.min(d.x1, d.x2);
              const rw = Math.max(40, Math.abs(d.x2 - d.x1));
              const ratios = [0, 0.382, 0.5, 0.618, 1];
              return (
                <g key={d.id}>
                  {ratios.map((r) => {
                    const fy = d.y1 + (d.y2 - d.y1) * r;
                    return (
                      <g key={r}>
                        <line x1={rx} y1={fy} x2={rx + rw} y2={fy} stroke={d.color} strokeWidth={1} strokeDasharray="3 2" />
                        <text x={rx + 4} y={fy - 3} fill={d.color} fontSize="9" fontFamily="JetBrains Mono, monospace">
                          {(r * 100).toFixed(1)}%
                        </text>
                      </g>
                    );
                  })}
                </g>
              );
            }
            return (
              <g key={d.id}>
                <circle cx={d.x1} cy={d.y1} r={3.5} fill={d.color} />
                <rect x={d.x1 + 6} y={d.y1 - 14} width={Math.max(48, d.label.length * 6.5 + 10)} height={18} rx={3} fill="#0F1523" stroke={d.color} strokeWidth={0.8} />
                <text x={d.x1 + 11} y={d.y1 - 2} fill="#E2E8F0" fontSize="10" fontFamily="Manrope, sans-serif">
                  {d.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Saved Drawings Quick Strip (when user has drawings on this symbol) */}
      {drawings.length > 0 && (
        <div className="px-3 py-1 bg-[#0F1523] border-t border-slate-800/80 flex items-center gap-2 overflow-x-auto text-[11px]">
          <span className="text-slate-500 whitespace-nowrap shrink-0">Drawings:</span>
          {drawings.map((d) => (
            <span key={d.id} className="inline-flex items-center gap-1.5 text-slate-300 bg-[#141C2E] px-2 py-0.5 rounded border border-slate-800 whitespace-nowrap shrink-0">
              <span>{d.label}</span>
              <button
                onClick={() => onDeleteDrawing(d.id)}
                title="Remove drawing"
                className="text-slate-500 hover:text-red-400 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* RSI Sub-Panel */}
      {overlays.rsi && (
        <div className="border-t border-slate-800/80 bg-[#0B101B]">
          <div className="px-3 py-0.5 flex items-center justify-between text-[10px] font-mono text-slate-400 border-b border-slate-800/40">
            <span>RSI (14) · Wilders</span>
            <span className={latestRsi !== null && latestRsi >= 70 ? 'text-red-400' : latestRsi !== null && latestRsi <= 30 ? 'text-emerald-400' : 'text-cyan-300'}>
              {latestRsi !== null ? latestRsi.toFixed(2) : 'N/A'}
            </span>
          </div>
          <div ref={rsiContainerRef} className="w-full h-[88px]" />
        </div>
      )}

      {/* MACD Sub-Panel */}
      {overlays.macd && (
        <div className="border-t border-slate-800/80 bg-[#0B101B]">
          <div className="px-3 py-0.5 flex items-center justify-between text-[10px] font-mono text-slate-400 border-b border-slate-800/40">
            <span>MACD (12, 26, 9)</span>
            {latestMacd && (
              <span className="tabular-nums">
                MACD <span className="text-sky-400">{latestMacd.macd.toFixed(3)}</span> · Sig <span className="text-amber-400">{latestMacd.signal.toFixed(3)}</span> · Hist{' '}
                <span className={latestMacd.histogram >= 0 ? 'text-emerald-400' : 'text-red-400'}>{latestMacd.histogram.toFixed(3)}</span>
              </span>
            )}
          </div>
          <div ref={macdContainerRef} className="w-full h-[94px]" />
        </div>
      )}

      {/* ATR Sub-Panel */}
      {overlays.atr && (
        <div className="border-t border-slate-800/80 bg-[#0B101B]">
          <div className="px-3 py-0.5 flex items-center justify-between text-[10px] font-mono text-slate-400 border-b border-slate-800/40">
            <span>ATR (14) · True Range Volatility</span>
            <span className="text-purple-300 tabular-nums">{latestAtr !== null ? latestAtr.toFixed(3) : 'N/A'}</span>
          </div>
          <div ref={atrContainerRef} className="w-full h-[84px]" />
        </div>
      )}
    </div>
  );
};

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type TickMarkType,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import type {
  AIStrategyRecommendation,
  BybitInterval,
  Candle,
  IndicatorSnapshot,
} from '../types/trading';
import {
  calculateEMAArray,
  calculateMACDArray,
  calculateRSIArray,
  formatPrice,
} from '../utils/indicators';
import {
  formatChartCrosshairTime,
  formatChartTickMark,
  formatDateTimeInZone,
} from '../utils/timezone';
import { TimezonePicker } from './TimezonePicker';
import type { UiThemeStyle } from './ThemeSwitcher';

interface CandlestickChartProps {
  symbol: string;
  category: string;
  interval: BybitInterval;
  onIntervalChange: (iv: BybitInterval) => void;
  candles: Candle[];
  indicators: IndicatorSnapshot;
  strategy: AIStrategyRecommendation | null;
  tickSize?: number;
  loading: boolean;
  timezone: string;
  onTimezoneChange: (tz: string) => void;
  uiTheme: UiThemeStyle;
}

interface ChartThemePalette {
  bg: string;
  text: string;
  grid: string;
  border: string;
  crosshairLabelBg: string;
  bull: string;
  bear: string;
  bullVol: string;
  bearVol: string;
  macdPos: string;
  macdNeg: string;
}

const CHART_THEME_PALETTES: Record<UiThemeStyle, ChartThemePalette> = {
  'dark-neon': {
    bg: '#0d121b',
    text: '#94a3b8',
    grid: 'rgba(148, 163, 184, 0.08)',
    border: 'rgba(148, 163, 184, 0.14)',
    crosshairLabelBg: '#17202e',
    bull: '#00e676',
    bear: '#ff3b69',
    bullVol: 'rgba(0, 230, 118, 0.25)',
    bearVol: 'rgba(255, 59, 105, 0.25)',
    macdPos: 'rgba(0, 230, 118, 0.52)',
    macdNeg: 'rgba(255, 59, 105, 0.52)',
  },
  neumorphism: {
    bg: '#edf1f6',
    text: '#475569',
    grid: 'rgba(100, 116, 139, 0.14)',
    border: 'rgba(148, 163, 184, 0.22)',
    crosshairLabelBg: '#1e293b',
    bull: '#059669',
    bear: '#e11d48',
    bullVol: 'rgba(5, 150, 105, 0.22)',
    bearVol: 'rgba(225, 29, 72, 0.22)',
    macdPos: 'rgba(5, 150, 105, 0.5)',
    macdNeg: 'rgba(225, 29, 72, 0.5)',
  },
  glassmorphism: {
    bg: '#f5f7ff',
    text: '#334155',
    grid: 'rgba(99, 102, 241, 0.11)',
    border: 'rgba(148, 163, 184, 0.24)',
    crosshairLabelBg: '#4f46e5',
    bull: '#059669',
    bear: '#e11d48',
    bullVol: 'rgba(16, 185, 129, 0.22)',
    bearVol: 'rgba(244, 63, 94, 0.22)',
    macdPos: 'rgba(16, 185, 129, 0.5)',
    macdNeg: 'rgba(244, 63, 94, 0.5)',
  },
};

const INTERVAL_OPTIONS: { value: BybitInterval; label: string }[] = [
  { value: '1', label: '1m' },
  { value: '5', label: '5m' },
  { value: '15', label: '15m' },
  { value: '60', label: '1j' },
  { value: '240', label: '4j' },
  { value: 'D', label: '1H' },
];

export const CandlestickChart: React.FC<CandlestickChartProps> = ({
  symbol,
  category,
  interval,
  onIntervalChange,
  candles,
  indicators,
  strategy,
  tickSize,
  loading,
  timezone,
  onTimezoneChange,
  uiTheme,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const ema20SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const ema50SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const rsiSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const macdLineSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const macdSignalSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const macdHistSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);

  const [showEma, setShowEma] = useState(true);
  const [showAiLines, setShowAiLines] = useState(true);
  const [showOscillators, setShowOscillators] = useState(true);
  const [hoveredCandle, setHoveredCandle] = useState<Candle | null>(null);
  const prevSymbolIntervalRef = useRef<string>('');
  const timezoneRef = useRef<string>(timezone);
  timezoneRef.current = timezone;
  const themePaletteRef = useRef<ChartThemePalette>(CHART_THEME_PALETTES[uiTheme]);
  themePaletteRef.current = CHART_THEME_PALETTES[uiTheme];

  const pricePrecision = useMemo(() => {
    if (!tickSize || tickSize <= 0) return 2;
    const str = tickSize.toString();
    if (str.includes('.')) return Math.min(8, str.split('.')[1].length);
    if (str.includes('e-')) return Math.min(8, parseInt(str.split('e-')[1], 10));
    return 0;
  }, [tickSize]);

  // Initialize TradingView Lightweight Chart v5 (with optional RSI + MACD sub-panes)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const pal = themePaletteRef.current;

    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: pal.bg },
        textColor: pal.text,
        fontFamily: '"JetBrains Mono", monospace',
        fontSize: 11,
        panes: {
          separatorColor: pal.border,
          enableResize: true,
        },
      },
      grid: {
        vertLines: { color: pal.grid },
        horzLines: { color: pal.grid },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: 'rgba(245, 158, 11, 0.45)',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: pal.crosshairLabelBg,
        },
        horzLine: {
          color: 'rgba(245, 158, 11, 0.45)',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: pal.crosshairLabelBg,
        },
      },
      rightPriceScale: {
        borderColor: pal.border,
        scaleMargins: {
          top: 0.08,
          bottom: 0.18,
        },
      },
      localization: {
        timeFormatter: (time: Time) => formatChartCrosshairTime(time, timezoneRef.current),
      },
      timeScale: {
        borderColor: pal.border,
        timeVisible: true,
        secondsVisible: false,
        tickMarkFormatter: (time: Time, tickMarkType: TickMarkType) =>
          formatChartTickMark(time, tickMarkType, timezoneRef.current),
      },
      handleScroll: true,
      handleScale: true,
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: pal.bull,
      downColor: pal.bear,
      borderVisible: false,
      wickUpColor: pal.bull,
      wickDownColor: pal.bear,
    });

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: '',
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: {
        top: 0.84,
        bottom: 0,
      },
    });

    const ema20Series = chart.addSeries(LineSeries, {
      color: '#F59E0B',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    const ema50Series = chart.addSeries(LineSeries, {
      color: '#38BDF8',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    let rsiSeries: ISeriesApi<'Line'> | null = null;
    let macdHistSeries: ISeriesApi<'Histogram'> | null = null;
    let macdLineSeries: ISeriesApi<'Line'> | null = null;
    let macdSignalSeries: ISeriesApi<'Line'> | null = null;

    if (showOscillators) {
      // Pane 1: RSI(14)
      rsiSeries = chart.addSeries(
        LineSeries,
        {
          color: '#A78BFA',
          lineWidth: 1,
          priceLineVisible: false,
          lastValueVisible: true,
          title: 'RSI 14',
        },
        1
      );
      rsiSeries.createPriceLine({
        price: 70,
        color: 'rgba(239, 68, 68, 0.4)',
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: false,
        title: '70',
      });
      rsiSeries.createPriceLine({
        price: 30,
        color: 'rgba(16, 185, 129, 0.4)',
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: false,
        title: '30',
      });

      // Pane 2: MACD(12, 26, 9)
      macdHistSeries = chart.addSeries(
        HistogramSeries,
        {
          priceLineVisible: false,
          lastValueVisible: false,
        },
        2
      );
      macdLineSeries = chart.addSeries(
        LineSeries,
        {
          color: '#38BDF8',
          lineWidth: 1,
          priceLineVisible: false,
          lastValueVisible: false,
          title: 'MACD',
        },
        2
      );
      macdSignalSeries = chart.addSeries(
        LineSeries,
        {
          color: '#F59E0B',
          lineWidth: 1,
          priceLineVisible: false,
          lastValueVisible: false,
          title: 'Signal',
        },
        2
      );

      const panes = chart.panes();
      if (panes.length >= 3) {
        panes[0].setStretchFactor(0.64);
        panes[1].setStretchFactor(0.18);
        panes[2].setStretchFactor(0.18);
      }
    }

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;
    ema20SeriesRef.current = ema20Series;
    ema50SeriesRef.current = ema50Series;
    rsiSeriesRef.current = rsiSeries;
    macdHistSeriesRef.current = macdHistSeries;
    macdLineSeriesRef.current = macdLineSeries;
    macdSignalSeriesRef.current = macdSignalSeries;
    prevSymbolIntervalRef.current = '';

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || !param.seriesData) {
        setHoveredCandle(null);
        return;
      }
      const cData = param.seriesData.get(candleSeries) as
        | { open: number; high: number; low: number; close: number; time: number }
        | undefined;
      if (cData) {
        setHoveredCandle({
          time: Number(cData.time),
          open: cData.open,
          high: cData.high,
          low: cData.low,
          close: cData.close,
          volume: 0,
        });
      }
    });

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          chart.applyOptions({ width, height });
        }
      }
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
      ema20SeriesRef.current = null;
      ema50SeriesRef.current = null;
      rsiSeriesRef.current = null;
      macdHistSeriesRef.current = null;
      macdLineSeriesRef.current = null;
      macdSignalSeriesRef.current = null;
      priceLinesRef.current = [];
    };
  }, [showOscillators]);

  // Dynamically sync Lightweight Charts palette when user switches Gaya Tampilan
  useEffect(() => {
    const pal = CHART_THEME_PALETTES[uiTheme];
    if (chartRef.current) {
      chartRef.current.applyOptions({
        layout: {
          background: { type: ColorType.Solid, color: pal.bg },
          textColor: pal.text,
          panes: { separatorColor: pal.border },
        },
        grid: {
          vertLines: { color: pal.grid },
          horzLines: { color: pal.grid },
        },
        crosshair: {
          vertLine: { labelBackgroundColor: pal.crosshairLabelBg },
          horzLine: { labelBackgroundColor: pal.crosshairLabelBg },
        },
        rightPriceScale: { borderColor: pal.border },
        timeScale: { borderColor: pal.border },
      });
    }
    if (candleSeriesRef.current) {
      candleSeriesRef.current.applyOptions({
        upColor: pal.bull,
        downColor: pal.bear,
        wickUpColor: pal.bull,
        wickDownColor: pal.bear,
      });
    }
  }, [uiTheme, showOscillators]);

  // Update price precision when instrument tickSize changes
  useEffect(() => {
    if (!candleSeriesRef.current) return;
    candleSeriesRef.current.applyOptions({
      priceFormat: {
        type: 'price',
        precision: pricePrecision,
        minMove: tickSize && tickSize > 0 ? tickSize : Math.pow(10, -pricePrecision),
      },
    });
  }, [pricePrecision, tickSize, showOscillators]);

  // Re-apply chart time formatters dynamically whenever user edits timezone
  useEffect(() => {
    if (!chartRef.current) return;
    chartRef.current.applyOptions({
      localization: {
        timeFormatter: (time: Time) => formatChartCrosshairTime(time, timezone),
      },
      timeScale: {
        tickMarkFormatter: (time: Time, tickMarkType: TickMarkType) =>
          formatChartTickMark(time, tickMarkType, timezone),
      },
    });
  }, [timezone, showOscillators]);

  // Feed candles, EMA, RSI, and MACD series
  useEffect(() => {
    if (
      !candleSeriesRef.current ||
      !volumeSeriesRef.current ||
      !ema20SeriesRef.current ||
      !ema50SeriesRef.current ||
      candles.length === 0
    ) {
      return;
    }

    const pal = CHART_THEME_PALETTES[uiTheme];

    const formattedCandles = candles.map((c) => ({
      time: c.time as UTCTimestamp,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    }));

    const formattedVolume = candles.map((c) => ({
      time: c.time as UTCTimestamp,
      value: c.volume,
      color: c.close >= c.open ? pal.bullVol : pal.bearVol,
    }));

    candleSeriesRef.current.setData(formattedCandles);
    volumeSeriesRef.current.setData(formattedVolume);

    const closes = candles.map((c) => c.close);

    if (showEma) {
      const ema20Vals = calculateEMAArray(closes, 20);
      const ema50Vals = calculateEMAArray(closes, 50);

      ema20SeriesRef.current.setData(
        candles
          .map((c, idx) =>
            ema20Vals[idx] !== null
              ? { time: c.time as UTCTimestamp, value: ema20Vals[idx] as number }
              : null
          )
          .filter((x): x is { time: UTCTimestamp; value: number } => x !== null)
      );

      ema50SeriesRef.current.setData(
        candles
          .map((c, idx) =>
            ema50Vals[idx] !== null
              ? { time: c.time as UTCTimestamp, value: ema50Vals[idx] as number }
              : null
          )
          .filter((x): x is { time: UTCTimestamp; value: number } => x !== null)
      );
    } else {
      ema20SeriesRef.current.setData([]);
      ema50SeriesRef.current.setData([]);
    }

    if (showOscillators && rsiSeriesRef.current) {
      const rsiVals = calculateRSIArray(closes, 14);
      rsiSeriesRef.current.setData(
        candles
          .map((c, idx) =>
            rsiVals[idx] !== null
              ? { time: c.time as UTCTimestamp, value: rsiVals[idx] as number }
              : null
          )
          .filter((x): x is { time: UTCTimestamp; value: number } => x !== null)
      );
    }

    if (
      showOscillators &&
      macdHistSeriesRef.current &&
      macdLineSeriesRef.current &&
      macdSignalSeriesRef.current
    ) {
      const macdObj = calculateMACDArray(closes);
      macdHistSeriesRef.current.setData(
        candles
          .map((c, idx) => {
            const h = macdObj.histogram[idx];
            if (h === null) return null;
            return {
              time: c.time as UTCTimestamp,
              value: h,
              color: h >= 0 ? pal.macdPos : pal.macdNeg,
            };
          })
          .filter((x): x is { time: UTCTimestamp; value: number; color: string } => x !== null)
      );
      macdLineSeriesRef.current.setData(
        candles
          .map((c, idx) =>
            macdObj.macd[idx] !== null
              ? { time: c.time as UTCTimestamp, value: macdObj.macd[idx] as number }
              : null
          )
          .filter((x): x is { time: UTCTimestamp; value: number } => x !== null)
      );
      macdSignalSeriesRef.current.setData(
        candles
          .map((c, idx) =>
            macdObj.signal[idx] !== null
              ? { time: c.time as UTCTimestamp, value: macdObj.signal[idx] as number }
              : null
          )
          .filter((x): x is { time: UTCTimestamp; value: number } => x !== null)
      );
    }

    const key = `${category}:${symbol}:${interval}`;
    if (prevSymbolIntervalRef.current !== key && chartRef.current) {
      prevSymbolIntervalRef.current = key;
      chartRef.current.timeScale().fitContent();
    }
  }, [candles, showEma, showOscillators, symbol, category, interval, uiTheme]);

  // Draw AI TP / SL / Entry price lines onto the candlestick chart
  useEffect(() => {
    const series = candleSeriesRef.current;
    if (!series) return;

    for (const line of priceLinesRef.current) {
      try {
        series.removePriceLine(line);
      } catch {
        // noop
      }
    }
    priceLinesRef.current = [];

    if (
      !showAiLines ||
      !strategy ||
      strategy.symbol !== symbol ||
      (strategy.category && strategy.category !== category)
    )
      return;

    const specs: { price: number; title: string; color: string; style: LineStyle }[] = [
      {
        price: strategy.entryPrice,
        title: `AI Entry (${strategy.action})`,
        color: '#F59E0B',
        style: LineStyle.Solid,
      },
      {
        price: strategy.stopLoss,
        title: 'AI SL',
        color: '#EF4444',
        style: LineStyle.Dashed,
      },
      {
        price: strategy.takeProfit1,
        title: 'AI TP1',
        color: '#10B981',
        style: LineStyle.Dotted,
      },
      {
        price: strategy.takeProfit2,
        title: 'AI TP2',
        color: '#10B981',
        style: LineStyle.Dashed,
      },
      {
        price: strategy.takeProfit3,
        title: 'AI TP3',
        color: '#34D399',
        style: LineStyle.Solid,
      },
    ];

    for (const item of specs) {
      if (item.price > 0) {
        const line = series.createPriceLine({
          price: item.price,
          color: item.color,
          lineWidth: 1,
          lineStyle: item.style,
          axisLabelVisible: true,
          title: item.title,
        });
        priceLinesRef.current.push(line);
      }
    }
  }, [strategy, showAiLines, symbol, category, showOscillators]);

  const activeBar = hoveredCandle || (candles.length > 0 ? candles[candles.length - 1] : null);
  const barUp = activeBar ? activeBar.close >= activeBar.open : true;

  return (
    <div className="theme-card rounded-2xl p-3.5 sm:p-4 flex flex-col gap-3">
      {/* Chart Toolbar */}
      <div className="flex flex-col gap-2.5 pb-2.5 border-b border-[var(--border-subtle)]">
        <div className="flex items-center justify-between gap-2 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0">
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="flex items-center gap-1 p-1 bg-[var(--bg-pill)] rounded-xl border border-[var(--border-subtle)] shrink-0">
              {INTERVAL_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onIntervalChange(opt.value)}
                  className={`px-2.5 py-1 text-xs rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                    interval === opt.value
                      ? 'bg-amber-500 text-slate-950 font-semibold shadow-sm'
                      : 'text-[var(--text-secondary)] font-medium hover:text-[var(--text-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowEma((v) => !v)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showEma
                  ? 'border-amber-500/40 bg-amber-500/12 text-amber-500'
                  : 'theme-pill text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              EMA 20/50
            </button>

            <button
              type="button"
              onClick={() => setShowOscillators((v) => !v)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showOscillators
                  ? 'border-indigo-500/40 bg-indigo-500/12 text-indigo-500'
                  : 'theme-pill text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              RSI & MACD
            </button>

            <button
              type="button"
              onClick={() => setShowAiLines((v) => !v)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showAiLines
                  ? 'border-[var(--bull-color)]/40 bg-[var(--bull-bg)] text-[var(--bull-color)]'
                  : 'theme-pill text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Garis TP/SL AI
            </button>
          </div>

          <button
            type="button"
            onClick={() => chartRef.current?.timeScale().fitContent()}
            className="theme-pill px-2.5 py-1.5 text-xs font-medium rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Reset Zoom
          </button>
        </div>

        {/* Live OHLC + Technical Snapshot Strip */}
        <div className="flex items-center gap-3 overflow-x-auto no-scrollbar text-[11px] sm:text-xs font-mono-num text-[var(--text-secondary)] whitespace-nowrap">
          {activeBar && (
            <div className="flex items-center gap-2.5 shrink-0">
              <span className="text-[var(--text-muted)]">
                {formatDateTimeInZone(activeBar.time * 1000, timezone)}
              </span>
              <span>
                O{' '}
                <strong className={barUp ? 'text-[var(--bull-color)]' : 'text-[var(--bear-color)]'}>
                  {formatPrice(activeBar.open, tickSize)}
                </strong>
              </span>
              <span>
                H{' '}
                <strong className={barUp ? 'text-[var(--bull-color)]' : 'text-[var(--bear-color)]'}>
                  {formatPrice(activeBar.high, tickSize)}
                </strong>
              </span>
              <span>
                L{' '}
                <strong className={barUp ? 'text-[var(--bull-color)]' : 'text-[var(--bear-color)]'}>
                  {formatPrice(activeBar.low, tickSize)}
                </strong>
              </span>
              <span>
                C{' '}
                <strong className={barUp ? 'text-[var(--bull-color)]' : 'text-[var(--bear-color)]'}>
                  {formatPrice(activeBar.close, tickSize)}
                </strong>
              </span>
            </div>
          )}
          <span className="text-[var(--border-color)] shrink-0" aria-hidden="true">|</span>
          <span className="shrink-0">
            RSI(14){' '}
            <strong
              className={
                indicators.rsi14 !== null && indicators.rsi14 >= 70
                  ? 'text-[var(--bear-color)]'
                  : indicators.rsi14 !== null && indicators.rsi14 <= 30
                    ? 'text-[var(--bull-color)]'
                    : 'text-[var(--text-primary)]'
              }
            >
              {indicators.rsi14 !== null ? indicators.rsi14.toFixed(1) : '—'}
            </strong>
          </span>
          <span className="shrink-0">
            MACD{' '}
            <strong
              className={
                indicators.macdHistogram !== null && indicators.macdHistogram >= 0
                  ? 'text-[var(--bull-color)]'
                  : 'text-[var(--bear-color)]'
              }
            >
              {indicators.macdHistogram !== null ? indicators.macdHistogram.toFixed(4) : '—'}
            </strong>
          </span>
          <span className="shrink-0">
            ATR{' '}
            <strong className="text-[var(--text-primary)]">
              {indicators.atrPct !== null ? `${indicators.atrPct.toFixed(2)}%` : '—'}
            </strong>
          </span>
        </div>
      </div>

      {/* Main Chart Viewport (responsive height for smartphone & desktop) */}
      <div
        className={`relative w-full rounded-xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] ${
          showOscillators ? 'h-[350px] sm:h-[470px] lg:h-[580px]' : 'h-[290px] sm:h-[390px] lg:h-[470px]'
        }`}
      >
        {loading && candles.length === 0 && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-[var(--bg-surface)]/90 text-sm text-[var(--text-secondary)]">
            Memuat grafik candlestick real-time {symbol}...
          </div>
        )}
        <div ref={containerRef} className="w-full h-full" />
      </div>

      {/* Indicator Legend Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono-num">
          <span>
            <span className="text-amber-500 font-semibold">EMA 20:</span>{' '}
            <span className="text-[var(--text-primary)]">{formatPrice(indicators.ema20, tickSize)}</span>
          </span>
          <span>
            <span className="text-sky-500 font-semibold">EMA 50:</span>{' '}
            <span className="text-[var(--text-primary)]">{formatPrice(indicators.ema50, tickSize)}</span>
          </span>
          <span>
            <span className="text-violet-500 font-semibold">RSI(14):</span>{' '}
            <span className="text-[var(--text-primary)]">
              {indicators.rsi14 !== null ? indicators.rsi14.toFixed(1) : '—'}
            </span>
          </span>
          <span>
            <span className="font-semibold text-[var(--text-primary)]">Support:</span>{' '}
            {formatPrice(indicators.nearestSupport, tickSize)}
          </span>
          <span>
            <span className="font-semibold text-[var(--text-primary)]">Resistance:</span>{' '}
            {formatPrice(indicators.nearestResistance, tickSize)}
          </span>
        </div>
        <div className="flex items-center justify-between sm:justify-end gap-3 w-full sm:w-auto">
          <span className="hidden sm:inline text-[var(--text-muted)]">
            Scroll zoom · Drag pemisah untuk tinggi RSI/MACD
          </span>
          <TimezonePicker
            timezone={timezone}
            onChange={onTimezoneChange}
            align="right"
            openDirection="up"
          />
        </div>
      </div>
    </div>
  );
};

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BellRing,
  BookOpen,
  Compass,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { AIStrategyPanel } from './components/AIStrategyPanel';
import { BacktestPanel } from './components/BacktestPanel';
import { CandlestickChart } from './components/CandlestickChart';
import { MarketPairBar } from './components/MarketPairBar';
import { MarketScreenerPanel } from './components/MarketScreenerPanel';
import { OrderbookAndTrades } from './components/OrderbookAndTrades';
import { PaperPositionsPanel } from './components/PaperPositionsPanel';
import { PriceAlertsPanel } from './components/PriceAlertsPanel';
import { RiskManagementPanel } from './components/RiskManagementPanel';
import { useBybitMarket } from './hooks/useBybitMarket';
import type {
  AIStrategyRecommendation,
  BybitCategory,
  BybitInterval,
  PaperPosition,
  PriceAlert,
} from './types/trading';
import { formatPrice } from './utils/indicators';
import { isBackendProxyAvailable } from './utils/bybitPublicApi';
import { buildLocalStrategyFallback } from './utils/quantFallback';
import { playAlertChime } from './utils/soundAlert';

const PAPER_POSITIONS_KEY = 'bybit_pulse_paper_positions_v1';
const WATCHLIST_KEY = 'bybit_pulse_watchlist_v1';
const ALERTS_KEY = 'bybit_pulse_alerts_v1';
const SOUND_KEY = 'bybit_pulse_sound_v1';
const TIMEZONE_KEY = 'bybit_pulse_timezone_v1';

export default function App() {
  const [symbol, setSymbol] = useState<string>('BTCUSDT');
  const [category, setCategory] = useState<BybitCategory>('linear');
  const [interval, setInterval] = useState<BybitInterval>('15');
  const [autoAnalyze, setAutoAnalyze] = useState<boolean>(true);
  const [strategy, setStrategy] = useState<AIStrategyRecommendation | null>(null);
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [syncedStrategySignal, setSyncedStrategySignal] = useState<number>(0);
  const [selectedOrderbookPrice, setSelectedOrderbookPrice] = useState<{
    price: number;
    seq: number;
  } | null>(null);
  const [mobileTab, setMobileTab] = useState<'chart' | 'ai_risk' | 'market' | 'journal'>('chart');

  const [watchlistKeys, setWatchlistKeys] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(WATCHLIST_KEY);
      return raw ? JSON.parse(raw) : ['linear:BTCUSDT', 'linear:ETHUSDT', 'linear:SOLUSDT'];
    } catch {
      return ['linear:BTCUSDT', 'linear:ETHUSDT', 'linear:SOLUSDT'];
    }
  });

  const [alerts, setAlerts] = useState<PriceAlert[]>(() => {
    try {
      const raw = localStorage.getItem(ALERTS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem(SOUND_KEY);
      return raw ? JSON.parse(raw) : true;
    } catch {
      return true;
    }
  });

  const [recentAlertBanner, setRecentAlertBanner] = useState<string | null>(null);

  const [timezone, setTimezone] = useState<string>(() => {
    try {
      return localStorage.getItem(TIMEZONE_KEY) || 'AUTO';
    } catch {
      return 'AUTO';
    }
  });

  const [paperPositions, setPaperPositions] = useState<PaperPosition[]>(() => {
    try {
      const raw = localStorage.getItem(PAPER_POSITIONS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(PAPER_POSITIONS_KEY, JSON.stringify(paperPositions));
    } catch {
      // ignore storage quota errors
    }
  }, [paperPositions]);

  useEffect(() => {
    try {
      localStorage.setItem(WATCHLIST_KEY, JSON.stringify(watchlistKeys));
    } catch {
      // ignore
    }
  }, [watchlistKeys]);

  useEffect(() => {
    try {
      localStorage.setItem(ALERTS_KEY, JSON.stringify(alerts));
    } catch {
      // ignore
    }
  }, [alerts]);

  useEffect(() => {
    try {
      localStorage.setItem(SOUND_KEY, JSON.stringify(soundEnabled));
    } catch {
      // ignore
    }
  }, [soundEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem(TIMEZONE_KEY, timezone);
    } catch {
      // ignore
    }
  }, [timezone]);

  const lastAnalyzedPriceRef = useRef<number>(0);
  const lastAnalyzedAtRef = useRef<number>(0);
  const lastAnalyzedKeyRef = useRef<string>('');
  const analyzingRef = useRef<boolean>(false);

  const triggerAnalysisRef = useRef<
    (reason: AIStrategyRecommendation['triggerReason']) => void
  >(() => {});

  const handleCandleConfirmed = useCallback(() => {
    if (autoAnalyze) {
      triggerAnalysisRef.current('AUTO_CANDLE_CLOSE');
    }
  }, [autoAnalyze]);

  const {
    tickers,
    optionTickers,
    activeTicker,
    currentPrice,
    candles,
    orderbook,
    trades,
    instrument,
    mtfSummaries,
    indicators,
    takerFlow,
    wsStatus,
    loadingInitial,
    marketError,
    reloadMarket,
    syncVisibleTickers,
  } = useBybitMarket(symbol, category, interval, handleCandleConfirmed);

  const runAiAnalysis = useCallback(
    async (triggerReason: AIStrategyRecommendation['triggerReason']) => {
      if (analyzingRef.current) return;
      if (candles.length < 20 || currentPrice <= 0) return;

      analyzingRef.current = true;
      setAnalyzing(true);
      setAiError(null);

      const maxLev = category === 'spot' ? 1 : instrument?.maxLeverage ?? 50;
      const obSummary = {
        spreadPct: orderbook.spreadPct,
        imbalancePct: orderbook.imbalancePct,
      };

      const applyLocalFallback = () => {
        const localStrategy = buildLocalStrategyFallback({
          symbol,
          category,
          interval,
          triggerReason,
          currentPrice,
          indicators,
          orderbookSummary: obSummary,
          takerFlowSummary: takerFlow,
          mtfSummaries,
          maxLeverage: maxLev,
        });
        setStrategy(localStrategy);
        lastAnalyzedPriceRef.current = currentPrice;
        lastAnalyzedAtRef.current = Date.now();
        lastAnalyzedKeyRef.current = `${category}:${symbol}:${interval}`;
      };

      try {
        if (!isBackendProxyAvailable()) {
          applyLocalFallback();
          return;
        }

        const res = await fetch('/api/ai/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            symbol,
            category,
            interval,
            triggerReason,
            currentPrice,
            ticker24h: activeTicker,
            indicators,
            orderbookSummary: obSummary,
            takerFlowSummary: takerFlow,
            recentCandles: candles.slice(-35),
            mtfSummaries,
            maxLeverage: maxLev,
          }),
        });

        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json') || res.status === 404) {
          applyLocalFallback();
          return;
        }

        const data = await res.json();
        if (!res.ok || !data.ok) {
          applyLocalFallback();
          return;
        }

        setStrategy(data.strategy);
        lastAnalyzedPriceRef.current = currentPrice;
        lastAnalyzedAtRef.current = Date.now();
        lastAnalyzedKeyRef.current = `${category}:${symbol}:${interval}`;
      } catch {
        applyLocalFallback();
      } finally {
        analyzingRef.current = false;
        setAnalyzing(false);
      }
    },
    [
      symbol,
      category,
      interval,
      candles,
      currentPrice,
      activeTicker,
      indicators,
      orderbook.spreadPct,
      orderbook.imbalancePct,
      takerFlow,
      mtfSummaries,
      instrument?.maxLeverage,
    ]
  );

  triggerAnalysisRef.current = runAiAnalysis;

  // Automatic analysis on initial load / pair or timeframe switch
  useEffect(() => {
    if (!autoAnalyze) return;
    const key = `${category}:${symbol}:${interval}`;
    if (candles.length >= 20 && currentPrice > 0 && lastAnalyzedKeyRef.current !== key) {
      const timer = setTimeout(() => {
        if (lastAnalyzedKeyRef.current !== key && !analyzingRef.current) {
          runAiAnalysis('SYMBOL_SWITCH');
        }
      }, 700);
      return () => clearTimeout(timer);
    }
  }, [autoAnalyze, symbol, category, interval, candles.length, currentPrice, runAiAnalysis]);

  // Automatic analysis on sharp WebSocket price impulse (>= 0.75% move & >= 45s cooldown)
  useEffect(() => {
    if (!autoAnalyze || analyzingRef.current) return;
    const key = `${category}:${symbol}:${interval}`;
    if (
      lastAnalyzedKeyRef.current !== key ||
      lastAnalyzedPriceRef.current <= 0 ||
      currentPrice <= 0
    ) {
      return;
    }

    const elapsed = Date.now() - lastAnalyzedAtRef.current;
    const pctMove =
      Math.abs((currentPrice - lastAnalyzedPriceRef.current) / lastAnalyzedPriceRef.current) * 100;

    if (pctMove >= 0.75 && elapsed >= 45000) {
      runAiAnalysis('AUTO_VOLATILITY');
    }
  }, [autoAnalyze, currentPrice, symbol, category, interval, runAiAnalysis]);

  // Map live prices across ALL tickers & options for paper positions & price alerts
  const livePricesMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const t of [...tickers, ...optionTickers]) {
      map[`${t.category}:${t.symbol}`] = t.lastPrice;
      if (!map[t.symbol]) {
        map[t.symbol] = t.lastPrice;
      }
    }
    if (currentPrice > 0) {
      map[`${category}:${symbol}`] = currentPrice;
      map[symbol] = currentPrice;
    }
    return map;
  }, [tickers, optionTickers, symbol, category, currentPrice]);

  // Monitor price alerts against live WebSocket prices
  useEffect(() => {
    setAlerts((prev) => {
      let changed = false;
      let triggeredText: string | null = null;
      let triggeredKind: 'TARGET' | 'WARNING' = 'TARGET';

      const next = prev.map((al) => {
        if (al.triggered) return al;
        const price = livePricesMap[`${al.category}:${al.symbol}`] || livePricesMap[al.symbol];
        if (!price || price <= 0) return al;

        const hit =
          (al.condition === 'ABOVE' && price >= al.targetPrice) ||
          (al.condition === 'BELOW' && price <= al.targetPrice);

        if (hit) {
          changed = true;
          triggeredText = `Alert ${al.symbol} (${al.label}): Harga menembus ${formatPrice(price)} (Target ${formatPrice(al.targetPrice)})`;
          if (al.label.toLowerCase().includes('sl') || al.label.toLowerCase().includes('stop')) {
            triggeredKind = 'WARNING';
          }
          return { ...al, triggered: true, triggeredAt: Date.now() };
        }
        return al;
      });

      if (changed && triggeredText) {
        if (soundEnabled) {
          playAlertChime(triggeredKind);
        }
        setRecentAlertBanner(triggeredText);
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          try {
            new Notification('Bybit Pulse — Alert Harga', { body: triggeredText });
          } catch {
            // ignore notification errors
          }
        }
      }

      return changed ? next : prev;
    });
  }, [livePricesMap, soundEnabled]);

  // Auto-evaluate open paper positions against live WebSocket prices for TP1 / SL hits
  useEffect(() => {
    setPaperPositions((prev) => {
      let changed = false;
      const next = prev.map((pos) => {
        if (pos.status !== 'OPEN') return pos;
        const price =
          livePricesMap[`${pos.category || 'linear'}:${pos.symbol}`] || livePricesMap[pos.symbol];
        if (!price || price <= 0) return pos;

        const hitSl =
          pos.side === 'LONG' ? price <= pos.stopLoss : price >= pos.stopLoss;
        const hitTp1 =
          pos.takeProfit1 > 0 &&
          (pos.side === 'LONG' ? price >= pos.takeProfit1 : price <= pos.takeProfit1);

        if (hitSl) {
          changed = true;
          if (soundEnabled) playAlertChime('WARNING');
          const realized =
            (pos.side === 'LONG'
              ? pos.stopLoss - pos.entryPrice
              : pos.entryPrice - pos.stopLoss) * pos.quantity;
          return {
            ...pos,
            status: 'SL_HIT' as const,
            closedPrice: pos.stopLoss,
            closedAt: Date.now(),
            realizedPnl: realized,
          };
        }

        if (hitTp1) {
          changed = true;
          if (soundEnabled) playAlertChime('TARGET');
          const realized =
            (pos.side === 'LONG'
              ? pos.takeProfit1 - pos.entryPrice
              : pos.entryPrice - pos.takeProfit1) * pos.quantity;
          return {
            ...pos,
            status: 'TP_HIT' as const,
            closedPrice: pos.takeProfit1,
            closedAt: Date.now(),
            realizedPnl: realized,
          };
        }

        return pos;
      });
      return changed ? next : prev;
    });
  }, [livePricesMap, soundEnabled]);

  const handleSelectPair = useCallback((sym: string, cat: BybitCategory) => {
    setSymbol(sym);
    setCategory(cat);
    setStrategy(null);
    lastAnalyzedKeyRef.current = '';
    setMobileTab('chart');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleToggleWatchlist = useCallback((sym: string, cat: BybitCategory) => {
    const key = `${cat}:${sym}`;
    setWatchlistKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [key, ...prev]
    );
  }, []);

  const handleAddAlert = useCallback(
    (al: Omit<PriceAlert, 'id' | 'triggered' | 'createdAt'>) => {
      const entry: PriceAlert = {
        ...al,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        triggered: false,
        createdAt: Date.now(),
      };
      setAlerts((prev) => [entry, ...prev]);
    },
    []
  );

  const handleCreateAlertsFromStrategy = useCallback(
    (rec: AIStrategyRecommendation) => {
      const cat = rec.category || category;
      const refPrice = currentPrice > 0 ? currentPrice : rec.entryPrice;
      const newOnes: PriceAlert[] = [];

      if (rec.entryPrice > 0) {
        newOnes.push({
          id: `${Date.now()}-entry`,
          symbol: rec.symbol,
          category: cat,
          condition: rec.entryPrice >= refPrice ? 'ABOVE' : 'BELOW',
          targetPrice: rec.entryPrice,
          label: `AI Entry ${rec.action}`,
          triggered: false,
          createdAt: Date.now(),
        });
      }
      if (rec.takeProfit1 > 0) {
        newOnes.push({
          id: `${Date.now()}-tp1`,
          symbol: rec.symbol,
          category: cat,
          condition: rec.action === 'SHORT' ? 'BELOW' : 'ABOVE',
          targetPrice: rec.takeProfit1,
          label: 'AI TP1',
          triggered: false,
          createdAt: Date.now(),
        });
      }
      if (rec.stopLoss > 0) {
        newOnes.push({
          id: `${Date.now()}-sl`,
          symbol: rec.symbol,
          category: cat,
          condition: rec.action === 'SHORT' ? 'ABOVE' : 'BELOW',
          targetPrice: rec.stopLoss,
          label: 'AI Stop Loss',
          triggered: false,
          createdAt: Date.now(),
        });
      }

      if (newOnes.length > 0) {
        setAlerts((prev) => [...newOnes, ...prev]);
        setRecentAlertBanner(
          `${newOnes.length} alert (Entry, TP1, SL) untuk ${rec.symbol} berhasil dipasang.`
        );
      }
    },
    [category, currentPrice]
  );

  const handleOpenPaperPosition = useCallback(
    (pos: Omit<PaperPosition, 'id' | 'openedAt' | 'status'>) => {
      const entry: PaperPosition = {
        ...pos,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        openedAt: Date.now(),
        status: 'OPEN',
      };
      setPaperPositions((prev) => [entry, ...prev]);
    },
    []
  );

  const handleClosePosition = useCallback((id: string, closePrice: number) => {
    setPaperPositions((prev) =>
      prev.map((pos) => {
        if (pos.id !== id || pos.status !== 'OPEN') return pos;
        const realized =
          (pos.side === 'LONG'
            ? closePrice - pos.entryPrice
            : pos.entryPrice - closePrice) * pos.quantity;
        return {
          ...pos,
          status: 'CLOSED',
          closedPrice: closePrice,
          closedAt: Date.now(),
          realizedPnl: realized,
        };
      })
    );
  }, []);

  const handleRemovePosition = useCallback((id: string) => {
    setPaperPositions((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const handleClearHistory = useCallback(() => {
    setPaperPositions((prev) => prev.filter((p) => p.status === 'OPEN'));
  }, []);

  const handleApplyStrategyToRisk = useCallback((rec: AIStrategyRecommendation) => {
    setStrategy(rec);
    setSyncedStrategySignal((n) => n + 1);
    setMobileTab('ai_risk');
    setTimeout(() => {
      document
        .getElementById('manajemen-risiko')
        ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  }, []);

  const openPositionsCount = useMemo(
    () => paperPositions.filter((p) => p.status === 'OPEN').length,
    [paperPositions]
  );

  return (
    <div className="min-h-screen bg-[#0B0E14] text-slate-100 flex flex-col">
      {/* Strict 3-Zone Top Navigation Bar (Desktop Sticky Glass, Mobile Compact) */}
      <header className="md:sticky md:top-0 z-30 border-b border-white/[0.07] bg-[#0B0E14]/90 backdrop-blur-md">
        <div className="max-w-[1600px] mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-4 sm:gap-8">
          <a
            href="#grafik"
            onClick={() => setMobileTab('chart')}
            className="text-lg font-bold font-display tracking-tight text-slate-100 whitespace-nowrap shrink-0"
          >
            Bybit Pulse
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
            <a
              href="#grafik"
              className="hover:text-slate-100 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Grafik & AI
            </a>
            <a
              href="#screener-pasar"
              className="hover:text-slate-100 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Screener Pasar
            </a>
            <a
              href="#manajemen-risiko"
              className="hover:text-slate-100 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Risiko & Alert
            </a>
            <a
              href="#backtest-jurnal"
              className="hover:text-slate-100 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Backtest & Jurnal
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => {
                runAiAnalysis('MANUAL');
                setMobileTab('ai_risk');
              }}
              disabled={analyzing || candles.length < 20}
              className="px-3.5 sm:px-4 py-2 min-h-[38px] text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 active:scale-[0.98] disabled:opacity-50 transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              {analyzing ? 'Menganalisis...' : 'Analisis AI Sekarang'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Trading Terminal Workspace */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto px-3 sm:px-6 py-3 sm:py-4 space-y-3 sm:space-y-4">
        {/* Live Price Alert Notification Banner */}
        {recentAlertBanner && (
          <div className="flex items-center justify-between gap-3 px-3.5 sm:px-4 py-2.5 rounded-xl border border-amber-500/40 bg-amber-500/12 text-xs text-amber-200">
            <div className="flex items-center gap-2 min-w-0">
              <BellRing className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="truncate sm:whitespace-normal">{recentAlertBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setRecentAlertBanner(null)}
              aria-label="Tutup notifikasi alert"
              className="p-1.5 text-amber-300 hover:text-white shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Market Pair, Watchlist & Real-Time WebSocket Ticker Strip */}
        <MarketPairBar
          symbol={symbol}
          category={category}
          onSelectPair={handleSelectPair}
          tickers={tickers}
          optionTickers={optionTickers}
          watchlistKeys={watchlistKeys}
          onToggleWatchlist={handleToggleWatchlist}
          activeTicker={activeTicker}
          currentPrice={currentPrice}
          tickSize={instrument?.tickSize}
          wsStatus={wsStatus}
          marketError={marketError}
          onReload={reloadMarket}
          timezone={timezone}
          onTimezoneChange={setTimezone}
          onVisibleTickersChange={syncVisibleTickers}
        />

        {/* Primary Focal Row: Interactive Multi-Pane Chart (Candle + RSI + MACD) + Orderbook */}
        <div
          id="grafik"
          className={`${
            mobileTab === 'chart' ? 'grid' : 'hidden md:grid'
          } grid-cols-1 xl:grid-cols-12 gap-3 sm:gap-4 items-stretch`}
        >
          <div className="xl:col-span-9">
            <CandlestickChart
              symbol={symbol}
              category={category}
              interval={interval}
              onIntervalChange={(iv) => {
                setInterval(iv);
                lastAnalyzedKeyRef.current = '';
              }}
              candles={candles}
              indicators={indicators}
              strategy={strategy}
              tickSize={instrument?.tickSize}
              loading={loadingInitial}
              timezone={timezone}
              onTimezoneChange={setTimezone}
            />
          </div>

          <div className="xl:col-span-3">
            <OrderbookAndTrades
              orderbook={orderbook}
              trades={trades}
              takerFlow={takerFlow}
              lastPrice={currentPrice}
              tickSize={instrument?.tickSize}
              timezone={timezone}
              onSelectPrice={(price) => {
                setSelectedOrderbookPrice((prev) => ({ price, seq: (prev?.seq ?? 0) + 1 }));
                setMobileTab('ai_risk');
              }}
            />
          </div>
        </div>

        {/* Row 2: AI Multi-Timeframe Strategist + Risk Management & Price Alerts */}
        <div
          className={`${
            mobileTab === 'ai_risk' ? 'grid' : 'hidden md:grid'
          } grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-4 items-start`}
        >
          <div id="strategi-ai" className="lg:col-span-7 space-y-3 sm:space-y-4">
            <AIStrategyPanel
              strategy={strategy}
              mtfSummaries={mtfSummaries}
              analyzing={analyzing}
              error={aiError}
              autoAnalyze={autoAnalyze}
              onToggleAutoAnalyze={() => setAutoAnalyze((v) => !v)}
              onRunManualAnalysis={() => runAiAnalysis('MANUAL')}
              onApplyToRiskCalculator={handleApplyStrategyToRisk}
              onCreateAlertsFromStrategy={handleCreateAlertsFromStrategy}
              currentPrice={currentPrice}
              tickSize={instrument?.tickSize}
              timezone={timezone}
            />

            <PriceAlertsPanel
              symbol={symbol}
              category={category}
              currentPrice={currentPrice}
              tickSize={instrument?.tickSize}
              alerts={alerts}
              soundEnabled={soundEnabled}
              timezone={timezone}
              onToggleSound={() => setSoundEnabled((v) => !v)}
              onTestSound={() => playAlertChime('TARGET')}
              onAddAlert={handleAddAlert}
              onDeleteAlert={(id) => setAlerts((prev) => prev.filter((a) => a.id !== id))}
              onClearTriggered={() => setAlerts((prev) => prev.filter((a) => !a.triggered))}
            />
          </div>

          <div id="manajemen-risiko" className="lg:col-span-5">
            <RiskManagementPanel
              symbol={symbol}
              category={category}
              currentPrice={currentPrice}
              instrument={instrument}
              strategy={strategy}
              syncedStrategySignal={syncedStrategySignal}
              externalEntryPrice={selectedOrderbookPrice}
              onOpenPaperPosition={handleOpenPaperPosition}
            />
          </div>
        </div>

        {/* Row 3: Real-Time Market Screener & AI Opportunity Scanner (All Bybit Instruments) */}
        <div
          id="screener-pasar"
          className={mobileTab === 'market' ? 'block' : 'hidden md:block'}
        >
          <MarketScreenerPanel
            tickers={tickers}
            optionTickers={optionTickers}
            activeSymbol={symbol}
            activeCategory={category}
            watchlistKeys={watchlistKeys}
            onToggleWatchlist={handleToggleWatchlist}
            onSelectPair={handleSelectPair}
            onVisibleTickersChange={syncVisibleTickers}
          />
        </div>

        {/* Row 4: Historical Strategy Backtest + Live Paper Journal */}
        <div
          id="backtest-jurnal"
          className={`${
            mobileTab === 'journal' ? 'block' : 'hidden md:block'
          } space-y-3 sm:space-y-4`}
        >
          <BacktestPanel
            symbol={symbol}
            category={category}
            interval={interval}
            liveCandles={candles}
            tickSize={instrument?.tickSize}
          />

          <PaperPositionsPanel
            positions={paperPositions}
            livePrices={livePricesMap}
            currentSymbol={symbol}
            currentPrice={currentPrice}
            timezone={timezone}
            onClosePosition={handleClosePosition}
            onRemovePosition={handleRemovePosition}
            onClearHistory={handleClearHistory}
          />
        </div>
      </main>

      {/* Clean Minimal Footer */}
      <footer className="border-t border-white/[0.07] bg-[#0E121A] py-4 pb-20 md:pb-4 mt-4">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>Bybit Pulse · Data Publik Real-Time Bybit v5 tanpa login API pribadi</span>
          <span>Analisis AI & backtest bersifat edukatif dan alat bantu manajemen risiko, bukan saran finansial mutlak.</span>
        </div>
      </footer>

      {/* Mobile Fixed Thumb-Zone Bottom Navigation (< 15% Viewport Height) */}
      <nav
        aria-label="Navigasi Mobile"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0E121A]/95 backdrop-blur-md border-t border-white/[0.08] pb-safe"
      >
        <div className="grid grid-cols-4 h-14">
          {(
            [
              { id: 'chart', label: 'Grafik', icon: BarChart3 },
              { id: 'ai_risk', label: 'AI & Risiko', icon: SlidersHorizontal },
              { id: 'market', label: 'Pasar', icon: Compass },
              {
                id: 'journal',
                label: openPositionsCount > 0 ? `Jurnal (${openPositionsCount})` : 'Jurnal',
                icon: BookOpen,
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = mobileTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setMobileTab(item.id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  active ? 'text-amber-400' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="text-[11px] font-medium whitespace-nowrap truncate max-w-[90px]">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

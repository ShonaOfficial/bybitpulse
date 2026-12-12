import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ShieldCheck } from 'lucide-react';
import type {
  AIStrategyRecommendation,
  BybitCategory,
  InstrumentSpec,
  PaperPosition,
} from '../types/trading';
import { formatPrice } from '../utils/indicators';

interface RiskManagementPanelProps {
  symbol: string;
  category: BybitCategory;
  currentPrice: number;
  instrument: InstrumentSpec | null;
  strategy: AIStrategyRecommendation | null;
  syncedStrategySignal: number; // increments when user clicks "Terapkan TP/SL ke Manajemen Risiko"
  externalEntryPrice?: { price: number; seq: number } | null;
  onOpenPaperPosition: (pos: Omit<PaperPosition, 'id' | 'openedAt' | 'status'>) => void;
}

export const RiskManagementPanel: React.FC<RiskManagementPanelProps> = ({
  symbol,
  category,
  currentPrice,
  instrument,
  strategy,
  syncedStrategySignal,
  externalEntryPrice,
  onOpenPaperPosition,
}) => {
  const [equityUsdt, setEquityUsdt] = useState<number>(() => {
    const saved = localStorage.getItem('bybit_pulse_equity');
    return saved ? Number(saved) || 1000 : 1000;
  });
  const [riskPercent, setRiskPercent] = useState<number>(1.5);
  const [leverage, setLeverage] = useState<number>(5);
  const [side, setSide] = useState<'LONG' | 'SHORT'>('LONG');

  const [entryPrice, setEntryPrice] = useState<string>('');
  const [stopLoss, setStopLoss] = useState<string>('');
  const [takeProfit1, setTakeProfit1] = useState<string>('');
  const [takeProfit2, setTakeProfit2] = useState<string>('');
  const [takeProfit3, setTakeProfit3] = useState<string>('');
  const [sourceTag, setSourceTag] = useState<'AI' | 'MANUAL'>('MANUAL');
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  useEffect(() => {
    localStorage.setItem('bybit_pulse_equity', String(equityUsdt));
  }, [equityUsdt]);

  const maxLeverage = category === 'spot' ? 1 : instrument?.maxLeverage ?? 50;
  const tickSize = instrument?.tickSize;

  useEffect(() => {
    if (category === 'spot') {
      setLeverage(1);
    } else if (leverage > maxLeverage) {
      setLeverage(maxLeverage);
    }
  }, [category, maxLeverage, leverage]);

  // Populate initial reasonable defaults when symbol changes and inputs are empty
  useEffect(() => {
    if (currentPrice > 0 && !entryPrice) {
      setEntryPrice(String(currentPrice));
      setStopLoss(String(Number((currentPrice * 0.985).toPrecision(6))));
      setTakeProfit1(String(Number((currentPrice * 1.018).toPrecision(6))));
      setTakeProfit2(String(Number((currentPrice * 1.032).toPrecision(6))));
      setTakeProfit3(String(Number((currentPrice * 1.05).toPrecision(6))));
    }
  }, [currentPrice, entryPrice]);

  // Reset fields on symbol/category change if not synced
  useEffect(() => {
    setEntryPrice('');
    setStopLoss('');
    setTakeProfit1('');
    setTakeProfit2('');
    setTakeProfit3('');
    setSourceTag('MANUAL');
  }, [symbol, category]);

  useEffect(() => {
    if (externalEntryPrice && externalEntryPrice.price > 0) {
      setEntryPrice(String(externalEntryPrice.price));
      setSourceTag('MANUAL');
    }
  }, [externalEntryPrice]);

  // Apply AI strategy when triggered
  useEffect(() => {
    if (
      syncedStrategySignal === 0 ||
      !strategy ||
      strategy.symbol !== symbol ||
      (strategy.category && strategy.category !== category)
    )
      return;
    const nextSide = strategy.action === 'SHORT' ? 'SHORT' : 'LONG';
    setSide(nextSide);
    setEntryPrice(String(strategy.entryPrice));
    setStopLoss(String(strategy.stopLoss));
    setTakeProfit1(String(strategy.takeProfit1));
    setTakeProfit2(String(strategy.takeProfit2));
    setTakeProfit3(String(strategy.takeProfit3));
    setLeverage(Math.min(maxLeverage, Math.max(1, strategy.recommendedLeverage)));
    setRiskPercent(strategy.recommendedRiskPercent);
    setSourceTag('AI');
    setFeedbackMsg('Level TP/SL dan ukuran risiko AI diterapkan.');
    const t = setTimeout(() => setFeedbackMsg(null), 3500);
    return () => clearTimeout(t);
  }, [syncedStrategySignal, strategy, symbol, maxLeverage]);

  const calc = useMemo(() => {
    const entry = Number(entryPrice) || 0;
    const sl = Number(stopLoss) || 0;
    const tp1 = Number(takeProfit1) || 0;
    const tp2 = Number(takeProfit2) || 0;
    const tp3 = Number(takeProfit3) || 0;

    const riskUsdt = (equityUsdt * riskPercent) / 100;
    const slDistance = Math.abs(entry - sl);
    const slPct = entry > 0 ? (slDistance / entry) * 100 : 0;

    // Position size in base coin = Risk USDT / |Entry - SL|
    const qtyRaw = slDistance > 0 ? riskUsdt / slDistance : 0;
    const qtyStep = instrument?.qtyStep || 0.001;
    const qty = qtyStep > 0 ? Math.floor(qtyRaw / qtyStep) * qtyStep : qtyRaw;

    const notionalUsdt = qty * entry;
    const marginRequired = leverage > 0 ? notionalUsdt / leverage : notionalUsdt;

    // Estimated Isolated Liquidation Price (only applies when leverage > 1)
    const mmr = 0.005;
    let estLiqPrice = 0;
    if (entry > 0 && leverage > 1) {
      estLiqPrice =
        side === 'LONG'
          ? entry * (1 - 1 / leverage + mmr)
          : entry * (1 + 1 / leverage - mmr);
    }

    const reward1Dist = side === 'LONG' ? tp1 - entry : entry - tp1;
    const reward2Dist = side === 'LONG' ? tp2 - entry : entry - tp2;
    const reward3Dist = side === 'LONG' ? tp3 - entry : entry - tp3;

    const pnlTp1 = qty * reward1Dist;
    const pnlTp2 = qty * reward2Dist;
    const pnlTp3 = qty * reward3Dist;

    const rrTp2 = slDistance > 0 && reward2Dist > 0 ? reward2Dist / slDistance : 0;
    const breakEvenWinRate = rrTp2 > 0 ? (1 / (1 + rrTp2)) * 100 : 0;

    // Validation & Guardrails
    const warnings: string[] = [];
    if (entry > 0 && sl > 0) {
      if (side === 'LONG' && sl >= entry) {
        warnings.push('Stop Loss LONG harus berada di bawah harga Entry.');
      }
      if (side === 'SHORT' && sl <= entry) {
        warnings.push('Stop Loss SHORT harus berada di atas harga Entry.');
      }
      if (
        estLiqPrice > 0 &&
        ((side === 'LONG' && sl <= estLiqPrice) || (side === 'SHORT' && sl >= estLiqPrice))
      ) {
        warnings.push(
          `Bahaya Likuidasi: Posisi akan terlikuidasi di ${formatPrice(estLiqPrice, tickSize)} sebelum menyentuh SL. Turunkan leverage.`
        );
      }
    }
    if (marginRequired > equityUsdt) {
      warnings.push(
        'Margin dibutuhkan melebihi total modal. Perlebar jarak SL atau naikkan leverage secara terukur.'
      );
    }
    if (riskPercent > 3) {
      warnings.push('Risiko > 3% per trade tergolong agresif dan rentan drawdown beruntun.');
    }
    if (rrTp2 > 0 && rrTp2 < 1.5) {
      warnings.push(`Risk:Reward ke TP2 hanya 1:${rrTp2.toFixed(2)} (< 1:1.5 disarankan).`);
    }

    return {
      entry,
      sl,
      tp1,
      tp2,
      tp3,
      riskUsdt,
      slPct,
      qty,
      notionalUsdt,
      marginRequired,
      estLiqPrice,
      pnlTp1,
      pnlTp2,
      pnlTp3,
      rrTp2,
      breakEvenWinRate,
      warnings,
      isValidOrder:
        entry > 0 &&
        sl > 0 &&
        qty > 0 &&
        marginRequired <= equityUsdt &&
        ((side === 'LONG' && sl < entry) || (side === 'SHORT' && sl > entry)),
    };
  }, [
    equityUsdt,
    riskPercent,
    leverage,
    side,
    entryPrice,
    stopLoss,
    takeProfit1,
    takeProfit2,
    takeProfit3,
    instrument,
    tickSize,
  ]);

  const handleOpenSimulation = () => {
    if (!calc.isValidOrder) return;
    onOpenPaperPosition({
      symbol,
      category,
      side,
      entryPrice: calc.entry,
      stopLoss: calc.sl,
      takeProfit1: calc.tp1,
      takeProfit2: calc.tp2,
      takeProfit3: calc.tp3,
      quantity: calc.qty,
      marginUsed: calc.marginRequired,
      leverage,
      riskAmountUsdt: calc.riskUsdt,
      source: sourceTag,
    });
    setFeedbackMsg(`Posisi simulasi ${side} ${symbol} dicatat ke jurnal.`);
    setTimeout(() => setFeedbackMsg(null), 3500);
  };

  return (
    <section className="theme-card rounded-2xl overflow-hidden flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 border-b border-[var(--border-subtle)]">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Manajemen Risiko & Kalkulator Posisi
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Hitung ukuran lot presisi berbasis batas kerugian tanpa perlu login akun Bybit
          </p>
        </div>

        {strategy && strategy.symbol === symbol && (
          <button
            type="button"
            onClick={() => {
              const nextSide = strategy.action === 'SHORT' ? 'SHORT' : 'LONG';
              setSide(nextSide);
              setEntryPrice(String(strategy.entryPrice));
              setStopLoss(String(strategy.stopLoss));
              setTakeProfit1(String(strategy.takeProfit1));
              setTakeProfit2(String(strategy.takeProfit2));
              setTakeProfit3(String(strategy.takeProfit3));
              setLeverage(Math.min(maxLeverage, Math.max(1, strategy.recommendedLeverage)));
              setRiskPercent(strategy.recommendedRiskPercent);
              setSourceTag('AI');
            }}
            className="theme-pill px-3 py-2 sm:py-1.5 text-xs font-semibold rounded-xl text-[var(--accent-primary)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Muat Level AI Terbaru
          </button>
        )}
      </div>

      <div className="p-3.5 sm:p-4 space-y-4">
        {/* Side Switcher */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-[var(--bg-pill)] rounded-xl border border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => {
              setSide('LONG');
              setSourceTag('MANUAL');
            }}
            className={`py-2.5 sm:py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
              side === 'LONG'
                ? 'bg-[var(--bull-color)] text-white shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            LONG (Beli Naik)
          </button>
          <button
            type="button"
            onClick={() => {
              setSide('SHORT');
              setSourceTag('MANUAL');
            }}
            className={`py-2.5 sm:py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
              side === 'SHORT'
                ? 'bg-[var(--bear-color)] text-white shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            SHORT (Jual Turun)
          </button>
        </div>

        {/* Account Capital, Risk %, Leverage */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Modal Akun (USDT)</label>
            <input
              type="number"
              min={10}
              step={50}
              value={equityUsdt}
              onChange={(e) => setEquityUsdt(Math.max(1, Number(e.target.value) || 0))}
              className="w-full px-3 py-2.5 sm:py-2 text-xs font-mono-num bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] rounded-xl text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] text-[var(--text-secondary)]">Risiko per Trade (%)</label>
              <span className="text-[11px] font-mono-num font-semibold text-[var(--accent-primary)]">
                -${calc.riskUsdt.toFixed(2)}
              </span>
            </div>
            <input
              type="number"
              min={0.1}
              max={25}
              step={0.25}
              value={riskPercent}
              onChange={(e) => setRiskPercent(Math.max(0.1, Math.min(25, Number(e.target.value) || 0.5)))}
              className="w-full px-3 py-2.5 sm:py-2 text-xs font-mono-num bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] rounded-xl text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] text-[var(--text-secondary)]">Leverage (Maks {maxLeverage}x)</label>
              <span className="text-[11px] font-mono-num font-semibold text-[var(--text-primary)]">{leverage}x</span>
            </div>
            <input
              type="number"
              min={1}
              max={maxLeverage}
              step={1}
              value={leverage}
              onChange={(e) =>
                setLeverage(Math.max(1, Math.min(maxLeverage, Math.round(Number(e.target.value) || 1))))
              }
              className="w-full px-3 py-2.5 sm:py-2 text-xs font-mono-num bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] rounded-xl text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
            />
          </div>
        </div>

        {/* Quick Risk & Leverage Presets */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1.5">
            <span className="text-[var(--text-muted)] mr-0.5">Risiko:</span>
            {[0.5, 1, 2, 3].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRiskPercent(r)}
                className={`px-2.5 py-1 sm:py-0.5 rounded-lg font-mono-num border cursor-pointer transition-colors ${
                  riskPercent === r
                    ? 'border-amber-500/45 bg-amber-500/15 text-[var(--accent-primary)] font-semibold'
                    : 'theme-pill text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {r}%
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[var(--text-muted)] mr-0.5">Lev:</span>
            {[3, 5, 10, 20].filter((l) => l <= maxLeverage).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setLeverage(l)}
                className={`px-2.5 py-1 sm:py-0.5 rounded-lg font-mono-num border cursor-pointer transition-colors ${
                  leverage === l
                    ? 'border-amber-500/45 bg-amber-500/15 text-[var(--accent-primary)] font-semibold'
                    : 'theme-pill text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {l}x
              </button>
            ))}
          </div>
        </div>

        {/* Entry, SL, TP1, TP2, TP3 Inputs */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] text-[var(--text-secondary)]">Entry</label>
              <button
                type="button"
                onClick={() => {
                  if (currentPrice > 0) setEntryPrice(String(currentPrice));
                  setSourceTag('MANUAL');
                }}
                className="text-[10px] font-semibold text-[var(--accent-primary)] hover:underline cursor-pointer"
              >
                Market
              </button>
            </div>
            <input
              type="number"
              step="any"
              value={entryPrice}
              onChange={(e) => {
                setEntryPrice(e.target.value);
                setSourceTag('MANUAL');
              }}
              className="w-full px-2.5 py-2.5 sm:py-2 text-xs font-mono-num bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] rounded-xl text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[var(--bear-color)] mb-1">Stop Loss</label>
            <input
              type="number"
              step="any"
              value={stopLoss}
              onChange={(e) => {
                setStopLoss(e.target.value);
                setSourceTag('MANUAL');
              }}
              className="w-full px-2.5 py-2.5 sm:py-2 text-xs font-mono-num bg-[var(--bg-surface-elevated)] border border-[var(--bear-color)]/35 rounded-xl text-[var(--text-primary)] focus:outline-none focus:border-[var(--bear-color)]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[var(--bull-color)] mb-1">TP 1</label>
            <input
              type="number"
              step="any"
              value={takeProfit1}
              onChange={(e) => setTakeProfit1(e.target.value)}
              className="w-full px-2.5 py-2.5 sm:py-2 text-xs font-mono-num bg-[var(--bg-surface-elevated)] border border-[var(--bull-color)]/35 rounded-xl text-[var(--text-primary)] focus:outline-none focus:border-[var(--bull-color)]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[var(--bull-color)] mb-1">TP 2</label>
            <input
              type="number"
              step="any"
              value={takeProfit2}
              onChange={(e) => setTakeProfit2(e.target.value)}
              className="w-full px-2.5 py-2.5 sm:py-2 text-xs font-mono-num bg-[var(--bg-surface-elevated)] border border-[var(--bull-color)]/35 rounded-xl text-[var(--text-primary)] focus:outline-none focus:border-[var(--bull-color)]"
            />
          </div>

          <div className="col-span-2 sm:col-span-1">
            <label className="block text-[11px] font-medium text-[var(--bull-color)] mb-1">TP 3</label>
            <input
              type="number"
              step="any"
              value={takeProfit3}
              onChange={(e) => setTakeProfit3(e.target.value)}
              className="w-full px-2.5 py-2.5 sm:py-2 text-xs font-mono-num bg-[var(--bg-surface-elevated)] border border-[var(--bull-color)]/35 rounded-xl text-[var(--text-primary)] focus:outline-none focus:border-[var(--bull-color)]"
            />
          </div>
        </div>

        {/* Computed Sizing Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-[var(--border-subtle)] font-mono-num">
          <div className="p-2.5 rounded-xl bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)]">
            <div className="text-[11px] text-[var(--text-secondary)] font-sans">Ukuran Posisi</div>
            <div className="text-sm font-bold text-[var(--text-primary)] mt-0.5 truncate">
              {calc.qty.toFixed(4)} {instrument?.baseCoin || symbol.replace('USDT', '')}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              Notional ${calc.notionalUsdt.toFixed(2)}
            </div>
          </div>

          <div className="p-2.5 rounded-xl bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)]">
            <div className="text-[11px] text-[var(--text-secondary)] font-sans">Margin Dibutuhkan</div>
            <div className="text-sm font-bold text-[var(--text-primary)] mt-0.5">
              ${calc.marginRequired.toFixed(2)}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              {equityUsdt > 0 ? ((calc.marginRequired / equityUsdt) * 100).toFixed(1) : '0.0'}% dari modal
            </div>
          </div>

          <div className="p-2.5 rounded-xl bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)]">
            <div className="text-[11px] text-[var(--text-secondary)] font-sans">Estimasi Likuidasi</div>
            <div className="text-sm font-bold text-[var(--accent-primary)] mt-0.5">
              {formatPrice(calc.estLiqPrice, tickSize)}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              Jarak SL {calc.slPct.toFixed(2)}%
            </div>
          </div>

          <div className="p-2.5 rounded-xl bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)]">
            <div className="text-[11px] text-[var(--text-secondary)] font-sans">R:R (TP2) & Break-even</div>
            <div className="text-sm font-bold text-[var(--bull-color)] mt-0.5">
              1 : {calc.rrTp2.toFixed(2)}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              Min Winrate {calc.breakEvenWinRate.toFixed(1)}%
            </div>
          </div>
        </div>

        {/* Projected PnL Breakdown */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono-num bg-[var(--bg-surface-elevated)] p-3 rounded-xl border border-[var(--border-subtle)]">
          <div>
            <span className="text-[var(--text-secondary)] font-sans block text-[11px]">Maks Rugi (SL)</span>
            <span className="text-[var(--bear-color)] font-semibold">-${calc.riskUsdt.toFixed(2)}</span>
          </div>
          <div>
            <span className="text-[var(--text-secondary)] font-sans block text-[11px]">Profit TP1</span>
            <span className="text-[var(--bull-color)] font-semibold">
              {calc.pnlTp1 >= 0 ? `+$${calc.pnlTp1.toFixed(2)}` : `-$${Math.abs(calc.pnlTp1).toFixed(2)}`}
            </span>
          </div>
          <div>
            <span className="text-[var(--text-secondary)] font-sans block text-[11px]">Profit TP2</span>
            <span className="text-[var(--bull-color)] font-semibold">
              {calc.pnlTp2 >= 0 ? `+$${calc.pnlTp2.toFixed(2)}` : `-$${Math.abs(calc.pnlTp2).toFixed(2)}`}
            </span>
          </div>
          <div>
            <span className="text-[var(--text-secondary)] font-sans block text-[11px]">Profit TP3</span>
            <span className="text-[var(--bull-color)] font-semibold">
              {calc.pnlTp3 >= 0 ? `+$${calc.pnlTp3.toFixed(2)}` : `-$${Math.abs(calc.pnlTp3).toFixed(2)}`}
            </span>
          </div>
        </div>

        {/* Risk Guardrail Warnings */}
        {calc.warnings.length > 0 ? (
          <div className="p-3 rounded-xl border border-amber-500/35 bg-amber-500/10 space-y-1">
            {calc.warnings.map((w, idx) => (
              <div key={idx} className="flex items-start gap-2 text-xs text-[var(--accent-primary)] font-medium">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-2 text-xs text-[var(--bull-color)] font-medium">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Parameter risiko lolos guardrail: SL aman dari likuidasi dan ukuran posisi terukur.</span>
          </div>
        )}

        {/* Action Button */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-1">
          <div className="text-xs text-[var(--bull-color)] flex items-center gap-1.5 min-h-[20px]">
            {feedbackMsg && (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{feedbackMsg}</span>
              </>
            )}
          </div>
          <button
            type="button"
            disabled={!calc.isValidOrder}
            onClick={handleOpenSimulation}
            className="btn-ai-cta w-full sm:w-auto px-4 py-2.5 sm:py-2 text-xs rounded-xl active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            Catat ke Simulasi Posisi Live
          </button>
        </div>
      </div>
    </section>
  );
};

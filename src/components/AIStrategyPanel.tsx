import React from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  BellPlus,
  Minus,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';
import type { AIStrategyRecommendation, MtfTimeframeSummary } from '../types/trading';
import { formatPrice } from '../utils/indicators';
import { formatTimeInZone, getTimezoneDisplayLabel } from '../utils/timezone';

interface AIStrategyPanelProps {
  strategy: AIStrategyRecommendation | null;
  mtfSummaries: MtfTimeframeSummary[];
  analyzing: boolean;
  error: string | null;
  autoAnalyze: boolean;
  onToggleAutoAnalyze: () => void;
  onRunManualAnalysis: () => void;
  onApplyToRiskCalculator: (strategy: AIStrategyRecommendation) => void;
  onCreateAlertsFromStrategy: (strategy: AIStrategyRecommendation) => void;
  currentPrice: number;
  tickSize?: number;
  timezone: string;
}

const TRIGGER_LABELS: Record<AIStrategyRecommendation['triggerReason'], string> = {
  AUTO_CANDLE_CLOSE: 'Otomatis · Close Candle',
  AUTO_VOLATILITY: 'Otomatis · Lonjakan Volatilitas',
  SYMBOL_SWITCH: 'Otomatis · Ganti Pair',
  MANUAL: 'Analisis Manual',
};

function calcPctDiff(target: number, base: number): string {
  if (!base || base <= 0 || !target) return '0.00%';
  const diff = ((target - base) / base) * 100;
  const sign = diff >= 0 ? '+' : '';
  return `${sign}${diff.toFixed(2)}%`;
}

export const AIStrategyPanel: React.FC<AIStrategyPanelProps> = ({
  strategy,
  mtfSummaries,
  analyzing,
  error,
  autoAnalyze,
  onToggleAutoAnalyze,
  onRunManualAnalysis,
  onApplyToRiskCalculator,
  onCreateAlertsFromStrategy,
  currentPrice,
  tickSize,
  timezone,
}) => {
  const actionColor =
    strategy?.action === 'LONG'
      ? 'text-[var(--bull-color)]'
      : strategy?.action === 'SHORT'
        ? 'text-[var(--bear-color)]'
        : 'text-[var(--accent-primary)]';

  const trendLabel =
    strategy?.trend === 'BULLISH'
      ? 'Tren Naik (Bullish)'
      : strategy?.trend === 'BEARISH'
        ? 'Tren Turun (Bearish)'
        : 'Konsolidasi (Sideways)';

  return (
    <section className="theme-card rounded-2xl overflow-hidden flex flex-col">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 border-b border-[var(--border-subtle)]">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Strategi AI & Konfirmasi Multi-Timeframe
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Dihitung dari stream WebSocket, orderbook imbalance, dan sinkronisasi tren 15m · 1j · 4j
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={onToggleAutoAnalyze}
            className={`flex-1 sm:flex-none px-3 py-2 sm:py-1.5 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              autoAnalyze
                ? 'border-[var(--bull-color)]/40 bg-[var(--bull-bg)] text-[var(--bull-color)] font-semibold'
                : 'theme-pill text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Auto WebSocket: {autoAnalyze ? 'Aktif' : 'Nonaktif'}
          </button>

          <button
            type="button"
            onClick={onRunManualAnalysis}
            disabled={analyzing}
            className="btn-ai-cta flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 text-xs rounded-xl disabled:opacity-50 transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${analyzing ? 'animate-spin' : ''}`} />
            <span>{analyzing ? 'Menganalisis...' : 'Analisis Sekarang'}</span>
          </button>
        </div>
      </div>

      {/* Multi-Timeframe Alignment Strip */}
      {mtfSummaries.length > 0 && (
        <div className="grid grid-cols-3 divide-x divide-[var(--border-subtle)] border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-xs font-mono-num">
          {mtfSummaries.map((tf) => {
            const trendText =
              tf.trend === 'BULLISH'
                ? 'Bullish'
                : tf.trend === 'BEARISH'
                  ? 'Bearish'
                  : 'Sideways';
            const trendCls =
              tf.trend === 'BULLISH'
                ? 'text-[var(--bull-color)]'
                : tf.trend === 'BEARISH'
                  ? 'text-[var(--bear-color)]'
                  : 'text-[var(--accent-primary)]';

            return (
              <div key={tf.interval} className="px-2.5 sm:px-4 py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5 sm:gap-1">
                <div className="flex items-center gap-1.5 sm:gap-2">
                  <span className="text-[var(--text-secondary)] font-sans">TF {tf.label}</span>
                  <span className={`font-semibold font-sans ${trendCls}`}>{trendText}</span>
                </div>
                <span className="text-[11px] text-[var(--text-muted)]">
                  RSI {tf.rsi14 !== null ? tf.rsi14.toFixed(0) : '—'}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* Body */}
      <div className="p-3.5 sm:p-4 space-y-4">
        {error && (
          <div className="p-3 rounded-xl border border-[var(--bear-color)]/35 bg-[var(--bear-bg)] text-xs text-[var(--bear-color)] flex items-start justify-between gap-3">
            <div className="flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={onRunManualAnalysis}
              className="text-xs font-semibold underline hover:opacity-80 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Coba Lagi
            </button>
          </div>
        )}

        {analyzing && !strategy && (
          <div className="space-y-3 py-4">
            <div className="h-5 w-48 bg-[var(--bg-pill)] rounded animate-pulse" />
            <div className="h-16 w-full bg-[var(--bg-pill)] rounded-xl animate-pulse" />
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {Array.from({ length: 5 }).map((_, idx) => (
                <div key={idx} className="h-14 bg-[var(--bg-pill)] rounded-xl animate-pulse" />
              ))}
            </div>
          </div>
        )}

        {!analyzing && !strategy && !error && (
          <div className="py-8 text-center space-y-3">
            <p className="text-sm text-[var(--text-secondary)]">
              Menunggu data WebSocket stabil untuk menghasilkan sinyal strategi AI.
            </p>
            <button
              type="button"
              onClick={onRunManualAnalysis}
              className="btn-ai-cta px-4 py-2 text-xs rounded-xl transition-all cursor-pointer"
            >
              Jalankan Analisis AI
            </button>
          </div>
        )}

        {strategy && (
          <>
            {/* Primary Decision Banner */}
            <div className="flex flex-wrap items-start justify-between gap-3.5 pb-4 border-b border-[var(--border-subtle)]">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-secondary)]">
                  <span className="font-semibold text-[var(--text-primary)]">{strategy.symbol}</span>
                  <span aria-hidden="true">·</span>
                  <span>{trendLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>{TRIGGER_LABELS[strategy.triggerReason]}</span>
                  {strategy.generatedAt && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num">
                        {formatTimeInZone(strategy.generatedAt, timezone, true)} ({getTimezoneDisplayLabel(timezone)})
                      </span>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className={`inline-flex items-center gap-1.5 text-lg sm:text-xl font-bold tracking-tight ${actionColor}`}>
                    {strategy.action === 'LONG' && <ArrowUpRight className="w-5 h-5" />}
                    {strategy.action === 'SHORT' && <ArrowDownRight className="w-5 h-5" />}
                    {strategy.action === 'WAIT' && <Minus className="w-5 h-5" />}
                    <span>Rekomendasi: {strategy.action}</span>
                  </span>
                  <span className="text-xs font-mono-num text-[var(--text-secondary)]">
                    Keyakinan {strategy.confidence}% · R:R 1:{strategy.riskRewardRatio.toFixed(2)}
                  </span>
                </div>

                <p className="text-xs font-medium text-[var(--text-primary)]">{strategy.setupName}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => onCreateAlertsFromStrategy(strategy)}
                  className="theme-pill flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-2 text-xs font-medium rounded-xl text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <BellPlus className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  <span>Pasang Alert TP/SL</span>
                </button>

                <button
                  type="button"
                  onClick={() => onApplyToRiskCalculator(strategy)}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 text-xs font-semibold rounded-xl border border-amber-500/45 bg-amber-500/15 text-[var(--accent-primary)] hover:bg-amber-500/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Terapkan ke Risiko</span>
                </button>
              </div>
            </div>

            {/* AI Recommended Price Levels Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-2.5 font-mono-num">
              <div className="p-3 rounded-xl bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)]">
                <div className="text-[11px] text-[var(--text-secondary)] font-sans">Entry Disarankan</div>
                <div className="text-sm font-bold text-[var(--accent-primary)] mt-0.5">
                  {formatPrice(strategy.entryPrice, tickSize)}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] mt-0.5 truncate">
                  Zona {formatPrice(strategy.entryZoneLow, tickSize)} –{' '}
                  {formatPrice(strategy.entryZoneHigh, tickSize)}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[var(--bg-surface-elevated)] border border-[var(--bear-color)]/30">
                <div className="text-[11px] text-[var(--bear-color)] font-sans font-medium">Stop Loss (SL)</div>
                <div className="text-sm font-bold text-[var(--bear-color)] mt-0.5">
                  {formatPrice(strategy.stopLoss, tickSize)}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  {calcPctDiff(strategy.stopLoss, strategy.entryPrice)} dari entry
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[var(--bg-surface-elevated)] border border-[var(--bull-color)]/30">
                <div className="text-[11px] text-[var(--bull-color)] font-sans font-medium">Take Profit 1</div>
                <div className="text-sm font-bold text-[var(--bull-color)] mt-0.5">
                  {formatPrice(strategy.takeProfit1, tickSize)}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  {calcPctDiff(strategy.takeProfit1, strategy.entryPrice)} dari entry
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[var(--bg-surface-elevated)] border border-[var(--bull-color)]/30">
                <div className="text-[11px] text-[var(--bull-color)] font-sans font-medium">Take Profit 2</div>
                <div className="text-sm font-bold text-[var(--bull-color)] mt-0.5">
                  {formatPrice(strategy.takeProfit2, tickSize)}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  {calcPctDiff(strategy.takeProfit2, strategy.entryPrice)} dari entry
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[var(--bg-surface-elevated)] border border-[var(--bull-color)]/30 col-span-2 sm:col-span-1">
                <div className="text-[11px] text-[var(--bull-color)] font-sans font-medium">Take Profit 3</div>
                <div className="text-sm font-bold text-[var(--bull-color)] mt-0.5">
                  {formatPrice(strategy.takeProfit3, tickSize)}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  {calcPctDiff(strategy.takeProfit3, strategy.entryPrice)} dari entry
                </div>
              </div>
            </div>

            {/* Thesis & Risk Guidance */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
              <div className="space-y-2.5">
                <p className="text-xs leading-relaxed text-[var(--text-primary)]">{strategy.summary}</p>
                <div className="text-xs text-[var(--text-secondary)] space-y-1">
                  <div>
                    <span className="text-[var(--text-primary)] font-semibold">Struktur Pasar:</span>{' '}
                    {strategy.marketStructure}
                  </div>
                  <div>
                    <span className="text-[var(--text-primary)] font-semibold">Aturan Trailing Stop:</span>{' '}
                    {strategy.trailingStopRule}
                  </div>
                  <div>
                    <span className="text-[var(--text-primary)] font-semibold">Invalidasi Setup:</span>{' '}
                    {strategy.invalidationCondition}
                  </div>
                </div>
              </div>

              <div className="space-y-2.5 text-xs">
                <div>
                  <div className="font-semibold text-[var(--text-primary)] mb-1">Faktor Konfirmasi Live</div>
                  <ul className="space-y-1 text-[var(--text-secondary)] list-disc pl-4">
                    {strategy.keyFactors.map((factor, idx) => (
                      <li key={idx}>{factor}</li>
                    ))}
                  </ul>
                </div>

                {strategy.riskWarnings.length > 0 && (
                  <div className="pt-2 border-t border-[var(--border-subtle)]">
                    <div className="font-semibold text-[var(--accent-primary)] mb-1">Catatan Risiko & Guardrail</div>
                    <ul className="space-y-1 text-[var(--text-secondary)] list-disc pl-4">
                      {strategy.riskWarnings.map((warn, idx) => (
                        <li key={idx}>{warn}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="pt-1 text-[11px] font-mono-num text-[var(--text-muted)]">
                  Saran Manajemen Modal: Risiko {strategy.recommendedRiskPercent}% · Leverage{' '}
                  {strategy.recommendedLeverage}x · Harga saat analisis{' '}
                  {formatPrice(currentPrice, tickSize)}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
};

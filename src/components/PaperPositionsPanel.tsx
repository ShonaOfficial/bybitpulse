import React from 'react';
import { Trash2, XCircle } from 'lucide-react';
import type { PaperPosition } from '../types/trading';
import { formatPrice } from '../utils/indicators';
import { formatDateTimeInZone } from '../utils/timezone';

interface PaperPositionsPanelProps {
  positions: PaperPosition[];
  livePrices: Record<string, number>;
  currentSymbol: string;
  currentPrice: number;
  timezone: string;
  onClosePosition: (id: string, closePrice: number) => void;
  onRemovePosition: (id: string) => void;
  onClearHistory: () => void;
}

function formatSignedUsdt(val: number): string {
  const safe = Math.abs(val) < 0.005 ? 0 : val;
  return safe >= 0 ? `+$${safe.toFixed(2)}` : `-$${Math.abs(safe).toFixed(2)}`;
}

export const PaperPositionsPanel: React.FC<PaperPositionsPanelProps> = ({
  positions,
  livePrices,
  currentSymbol,
  currentPrice,
  timezone,
  onClosePosition,
  onRemovePosition,
  onClearHistory,
}) => {
  const enrichedPositions = positions.map((pos) => {
    const posCat = pos.category || 'linear';
    const markPrice =
      pos.status === 'OPEN'
        ? pos.symbol === currentSymbol && currentPrice > 0
          ? livePrices[`${posCat}:${pos.symbol}`] || currentPrice
          : livePrices[`${posCat}:${pos.symbol}`] || livePrices[pos.symbol] || pos.entryPrice
        : pos.closedPrice || pos.entryPrice;

    const pnl =
      pos.status === 'OPEN'
        ? (pos.side === 'LONG' ? markPrice - pos.entryPrice : pos.entryPrice - markPrice) *
          pos.quantity
        : pos.realizedPnl || 0;
    const roe = pos.marginUsed > 0 ? (pnl / pos.marginUsed) * 100 : 0;

    return { pos, posCat, markPrice, pnl, roe };
  });

  const openItems = enrichedPositions.filter((item) => item.pos.status === 'OPEN');
  const closedItems = enrichedPositions.filter((item) => item.pos.status !== 'OPEN');

  const totalUnrealized = openItems.reduce((acc, item) => acc + item.pnl, 0);
  const totalRealized = closedItems.reduce((acc, item) => acc + item.pnl, 0);
  const totalPnl = totalUnrealized + totalRealized;
  const totalMarginAll = enrichedPositions.reduce(
    (acc, item) => acc + (item.pos.marginUsed || 0),
    0
  );
  const totalRoePct = totalMarginAll > 0 ? (totalPnl / totalMarginAll) * 100 : 0;

  const wins = closedItems.filter((item) => item.pnl > 0).length;
  const winRate = closedItems.length > 0 ? (wins / closedItems.length) * 100 : 0;
  const grossWin = closedItems
    .filter((item) => item.pnl > 0)
    .reduce((a, item) => a + item.pnl, 0);
  const grossLoss = Math.abs(
    closedItems
      .filter((item) => item.pnl < 0)
      .reduce((a, item) => a + item.pnl, 0)
  );
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? 99 : 0;

  return (
    <section className="theme-card rounded-2xl overflow-hidden">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 px-4 py-3.5 border-b border-[var(--border-subtle)]">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Jurnal & Simulasi Posisi Real-Time (Tanpa Login API)
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Pantau PnL mengambang, TP, dan SL secara live terhadap harga WebSocket Bybit
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-mono-num">
          <span className="text-[var(--text-secondary)]">
            Aktif: <strong className="text-[var(--text-primary)]">{openItems.length}</strong>
          </span>
          <span className="text-[var(--text-secondary)]">
            Winrate: <strong className="text-[var(--text-primary)]">{winRate.toFixed(0)}%</strong>
          </span>
          <span className="text-[var(--text-secondary)]">
            Profit Factor: <strong className="text-[var(--text-primary)]">{profitFactor.toFixed(2)}</strong>
          </span>
          <span className="text-[var(--text-secondary)]">
            Unrealized:{' '}
            <strong className={totalUnrealized >= 0 ? 'text-[var(--bull-color)]' : 'text-[var(--bear-color)]'}>
              {formatSignedUsdt(totalUnrealized)}
            </strong>
          </span>
          <span className="text-[var(--text-secondary)]">
            Realized:{' '}
            <strong className={totalRealized >= 0 ? 'text-[var(--bull-color)]' : 'text-[var(--bear-color)]'}>
              {formatSignedUsdt(totalRealized)}
            </strong>
          </span>
          <span className="px-2.5 py-1 rounded-xl bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)]">
            Total PnL:{' '}
            <strong className={totalPnl >= 0 ? 'text-[var(--bull-color)]' : 'text-[var(--bear-color)]'}>
              {formatSignedUsdt(totalPnl)}
            </strong>
          </span>
          {closedItems.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="text-xs text-[var(--text-secondary)] hover:text-[var(--bear-color)] transition-colors cursor-pointer"
            >
              Bersihkan Riwayat
            </button>
          )}
        </div>
      </div>

      {positions.length === 0 ? (
        <div className="p-8 text-center text-xs text-[var(--text-secondary)]">
          Belum ada simulasi posisi tercatat. Gunakan tombol{' '}
          <span className="text-[var(--text-primary)] font-semibold">Catat ke Simulasi Posisi Live</span> di panel Manajemen Risiko untuk menguji strategi AI.
        </div>
      ) : (
        <>
          {/* Mobile Cards (< md) */}
          <div className="md:hidden divide-y divide-[var(--border-subtle)]">
            {enrichedPositions.map(({ pos, posCat, markPrice, pnl, roe }) => (
              <div key={`mob-${pos.id}`} className="p-3.5 space-y-2.5 text-xs font-mono-num">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-semibold text-sm text-[var(--text-primary)]">{pos.symbol}</span>
                      <span
                        className={`font-semibold ${
                          pos.side === 'LONG' ? 'text-[var(--bull-color)]' : 'text-[var(--bear-color)]'
                        }`}
                      >
                        {pos.side} {pos.leverage}x
                      </span>
                    </div>
                    <div className="text-[11px] font-sans text-[var(--text-secondary)] mt-0.5">
                      {posCat === 'linear' ? 'Futures' : posCat} · {pos.source} · Qty {pos.quantity.toFixed(4)}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div
                      className={`text-sm font-semibold ${
                        pnl >= 0 ? 'text-[var(--bull-color)]' : 'text-[var(--bear-color)]'
                      }`}
                    >
                      {formatSignedUsdt(pnl)}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {roe >= 0 ? `+${roe.toFixed(1)}%` : `${roe.toFixed(1)}%`} ROE
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-[11px]">
                  <div>
                    <div className="text-[var(--text-muted)] font-sans">Entry / Market</div>
                    <div className="text-[var(--text-primary)] mt-0.5">
                      {formatPrice(pos.entryPrice)} → {formatPrice(markPrice)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--text-muted)] font-sans">SL / TP1 / TP2</div>
                    <div className="mt-0.5 truncate">
                      <span className="text-[var(--bear-color)]">{formatPrice(pos.stopLoss)}</span>
                      <span className="mx-1 text-[var(--text-muted)]">/</span>
                      <span className="text-[var(--bull-color)]">{formatPrice(pos.takeProfit1)}</span>
                      <span className="mx-1 text-[var(--text-muted)]">/</span>
                      <span className="text-[var(--bull-color)]">{formatPrice(pos.takeProfit2)}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <div className="text-[11px] font-sans">
                    {pos.status === 'OPEN' && <span className="text-[var(--accent-primary)] font-semibold">Terbuka</span>}
                    {pos.status === 'TP_HIT' && <span className="text-[var(--bull-color)] font-semibold">TP Tercapai</span>}
                    {pos.status === 'SL_HIT' && <span className="text-[var(--bear-color)] font-semibold">Kena SL</span>}
                    {pos.status === 'CLOSED' && <span className="text-[var(--text-secondary)] font-semibold">Ditutup Manual</span>}
                    <span className="text-[var(--text-muted)] ml-1.5 font-mono-num">
                      · {formatDateTimeInZone(pos.closedAt || pos.openedAt, timezone)}
                    </span>
                  </div>

                  {pos.status === 'OPEN' ? (
                    <button
                      type="button"
                      onClick={() => onClosePosition(pos.id, markPrice)}
                      className="theme-pill inline-flex items-center gap-1.5 px-3 min-h-[36px] text-xs font-sans font-medium rounded-xl text-[var(--text-primary)] cursor-pointer shrink-0"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Tutup</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onRemovePosition(pos.id)}
                      aria-label="Hapus riwayat posisi"
                      className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--bear-color)] hover:bg-[var(--bg-pill-hover)] cursor-pointer shrink-0 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}

            {/* Mobile Total Keseluruhan Footer */}
            <div className="p-3.5 bg-[var(--bg-surface-elevated)] flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  Total Keseluruhan ({enrichedPositions.length} posisi)
                </div>
                <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                  {openItems.length} aktif · {closedItems.length} selesai ·{' '}
                  {totalPnl >= 0 ? 'Akumulasi Profit' : 'Akumulasi Rugi'}
                </div>
              </div>
              <div className="text-right font-mono-num shrink-0">
                <div className={`text-sm font-bold ${totalPnl >= 0 ? 'text-[var(--bull-color)]' : 'text-[var(--bear-color)]'}`}>
                  {formatSignedUsdt(totalPnl)}
                </div>
                <div className="text-[10px] text-[var(--text-muted)]">
                  {totalRoePct >= 0 ? `+${totalRoePct.toFixed(1)}%` : `${totalRoePct.toFixed(1)}%`} Total ROE
                </div>
              </div>
            </div>
          </div>

          {/* Desktop Table (md+) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-xs font-mono-num text-left">
              <thead className="bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] border-b border-[var(--border-subtle)] font-sans">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Pair & Arah</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Ukuran</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Entry</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Market / Tutup</th>
                  <th className="px-4 py-2.5 font-semibold text-right">SL / TP1 / TP2</th>
                  <th className="px-4 py-2.5 font-semibold text-right">PnL (USDT)</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Status</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {enrichedPositions.map(({ pos, posCat, markPrice, pnl, roe }) => (
                  <tr key={pos.id} className="hover:bg-[var(--bg-pill-hover)] transition-colors">
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span className="font-semibold text-[var(--text-primary)]">{pos.symbol}</span>
                      <span className="mx-1.5 text-[var(--text-muted)]">·</span>
                      <span className="text-[var(--text-secondary)] capitalize font-sans">{posCat === 'linear' ? 'Futures' : posCat}</span>
                      <span className="mx-1.5 text-[var(--text-muted)]">·</span>
                      <span className={pos.side === 'LONG' ? 'text-[var(--bull-color)] font-semibold' : 'text-[var(--bear-color)] font-semibold'}>
                        {pos.side} {pos.leverage}x
                      </span>
                      <span className="mx-1.5 text-[var(--text-muted)]">·</span>
                      <span className="text-[var(--text-secondary)] font-sans">{pos.source}</span>
                    </td>
                    <td className="px-4 py-2.5 text-right text-[var(--text-primary)]">
                      {pos.quantity.toFixed(4)}
                    </td>
                    <td className="px-4 py-2.5 text-right text-[var(--text-primary)]">
                      {formatPrice(pos.entryPrice)}
                    </td>
                    <td className="px-4 py-2.5 text-right text-[var(--text-primary)] font-medium">
                      {formatPrice(markPrice)}
                    </td>
                    <td className="px-4 py-2.5 text-right text-[var(--text-muted)]">
                      <span className="text-[var(--bear-color)]">{formatPrice(pos.stopLoss)}</span>
                      <span className="mx-1">/</span>
                      <span className="text-[var(--bull-color)]">{formatPrice(pos.takeProfit1)}</span>
                      <span className="mx-1">/</span>
                      <span className="text-[var(--bull-color)]">{formatPrice(pos.takeProfit2)}</span>
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <span className={pnl >= 0 ? 'text-[var(--bull-color)] font-semibold' : 'text-[var(--bear-color)] font-semibold'}>
                        {formatSignedUsdt(pnl)}
                      </span>
                      <span className="block text-[10px] text-[var(--text-muted)]">
                        {roe >= 0 ? `+${roe.toFixed(1)}%` : `${roe.toFixed(1)}%`} ROE
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap font-sans">
                      {pos.status === 'OPEN' && <span className="text-[var(--accent-primary)] font-medium">Terbuka</span>}
                      {pos.status === 'TP_HIT' && <span className="text-[var(--bull-color)] font-medium">TP Tercapai</span>}
                      {pos.status === 'SL_HIT' && <span className="text-[var(--bear-color)] font-medium">Kena SL</span>}
                      {pos.status === 'CLOSED' && <span className="text-[var(--text-secondary)] font-medium">Ditutup Manual</span>}
                      <span className="block text-[10px] text-[var(--text-muted)] font-mono-num">
                        {formatDateTimeInZone(pos.closedAt || pos.openedAt, timezone)}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      {pos.status === 'OPEN' ? (
                        <button
                          type="button"
                          onClick={() => onClosePosition(pos.id, markPrice)}
                          className="theme-pill inline-flex items-center gap-1 px-2.5 py-1 text-[11px] rounded-lg text-[var(--text-primary)] cursor-pointer font-sans"
                        >
                          <XCircle className="w-3 h-3" />
                          <span>Tutup</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onRemovePosition(pos.id)}
                          aria-label="Hapus riwayat posisi"
                          className="p-1 text-[var(--text-muted)] hover:text-[var(--bear-color)] cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-[var(--bg-surface-elevated)] border-t border-[var(--border-subtle)]">
                <tr>
                  <td colSpan={5} className="px-4 py-2.5 font-sans text-xs font-semibold text-[var(--text-primary)]">
                    Total Keseluruhan ({enrichedPositions.length} posisi · {openItems.length} aktif, {closedItems.length} selesai)
                  </td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap">
                    <span className={totalPnl >= 0 ? 'text-[var(--bull-color)] font-bold' : 'text-[var(--bear-color)] font-bold'}>
                      {formatSignedUsdt(totalPnl)}
                    </span>
                    <span className="block text-[10px] text-[var(--text-muted)]">
                      {totalRoePct >= 0 ? `+${totalRoePct.toFixed(1)}%` : `${totalRoePct.toFixed(1)}%`} Total ROE
                    </span>
                  </td>
                  <td colSpan={2} className="px-4 py-2.5 text-right text-[11px] font-sans text-[var(--text-secondary)] whitespace-nowrap">
                    {totalPnl >= 0 ? 'Akumulasi Profit' : 'Akumulasi Rugi'}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}
    </section>
  );
};

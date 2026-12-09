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
  const openPositions = positions.filter((p) => p.status === 'OPEN');
  const closedPositions = positions.filter((p) => p.status !== 'OPEN');

  const totalRealized = closedPositions.reduce((acc, p) => acc + (p.realizedPnl || 0), 0);
  const wins = closedPositions.filter((p) => (p.realizedPnl || 0) > 0).length;
  const winRate = closedPositions.length > 0 ? (wins / closedPositions.length) * 100 : 0;
  const grossWin = closedPositions
    .filter((p) => (p.realizedPnl || 0) > 0)
    .reduce((a, p) => a + (p.realizedPnl || 0), 0);
  const grossLoss = Math.abs(
    closedPositions
      .filter((p) => (p.realizedPnl || 0) < 0)
      .reduce((a, p) => a + (p.realizedPnl || 0), 0)
  );
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? 99 : 0;

  return (
    <section className="bg-[#131722] border border-[#1E2534] rounded-lg overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[#1E2534]">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">
            Jurnal & Simulasi Posisi Real-Time (Tanpa Login API)
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Pantau PnL mengambang, TP, dan SL secara live terhadap harga WebSocket Bybit
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
          <span className="text-slate-400">
            Aktif: <strong className="text-slate-100">{openPositions.length}</strong>
          </span>
          <span className="text-slate-400">
            Winrate: <strong className="text-slate-100">{winRate.toFixed(0)}%</strong>
          </span>
          <span className="text-slate-400">
            Profit Factor: <strong className="text-slate-100">{profitFactor.toFixed(2)}</strong>
          </span>
          <span className="text-slate-400">
            Realized PnL:{' '}
            <strong className={totalRealized >= 0 ? 'text-emerald-400' : 'text-red-400'}>
              {totalRealized >= 0
                ? `+$${totalRealized.toFixed(2)}`
                : `-$${Math.abs(totalRealized).toFixed(2)}`}
            </strong>
          </span>
          {closedPositions.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="text-xs text-slate-400 hover:text-red-400 transition-colors cursor-pointer"
            >
              Bersihkan Riwayat
            </button>
          )}
        </div>
      </div>

      {positions.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-400">
          Belum ada simulasi posisi tercatat. Gunakan tombol{' '}
          <span className="text-slate-200 font-medium">Catat ke Simulasi Posisi Live</span> di panel Manajemen Risiko untuk menguji strategi AI.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs font-mono tabular-nums text-left">
            <thead className="bg-[#0E121A] text-slate-400 border-b border-[#1E2534]">
              <tr>
                <th className="px-4 py-2.5 font-medium">Pair & Arah</th>
                <th className="px-4 py-2.5 font-medium text-right">Ukuran</th>
                <th className="px-4 py-2.5 font-medium text-right">Entry</th>
                <th className="px-4 py-2.5 font-medium text-right">Market / Tutup</th>
                <th className="px-4 py-2.5 font-medium text-right">SL / TP1 / TP2</th>
                <th className="px-4 py-2.5 font-medium text-right">PnL (USDT)</th>
                <th className="px-4 py-2.5 font-medium text-right">Status</th>
                <th className="px-4 py-2.5 font-medium text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2534]">
              {positions.map((pos) => {
                const posCat = pos.category || 'linear';
                const markPrice =
                  pos.status === 'OPEN'
                    ? pos.symbol === currentSymbol && posCat === (pos.category || 'linear')
                      ? livePrices[`${posCat}:${pos.symbol}`] || currentPrice
                      : livePrices[`${posCat}:${pos.symbol}`] || livePrices[pos.symbol] || pos.entryPrice
                    : pos.closedPrice || pos.entryPrice;

                const pnl =
                  pos.status === 'OPEN'
                    ? (pos.side === 'LONG' ? markPrice - pos.entryPrice : pos.entryPrice - markPrice) *
                      pos.quantity
                    : pos.realizedPnl || 0;
                const roe = pos.marginUsed > 0 ? (pnl / pos.marginUsed) * 100 : 0;

                return (
                  <tr key={pos.id} className="hover:bg-[#181D2A]">
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span className="font-semibold text-slate-100">{pos.symbol}</span>
                      <span className="mx-1.5 text-slate-600">·</span>
                      <span className="text-slate-400 capitalize">{posCat === 'linear' ? 'Futures' : posCat}</span>
                      <span className="mx-1.5 text-slate-600">·</span>
                      <span className={pos.side === 'LONG' ? 'text-emerald-400 font-semibold' : 'text-red-400 font-semibold'}>
                        {pos.side} {pos.leverage}x
                      </span>
                      <span className="mx-1.5 text-slate-600">·</span>
                      <span className="text-slate-400">{pos.source}</span>
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-200">
                      {pos.quantity.toFixed(4)}
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-200">
                      {formatPrice(pos.entryPrice)}
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-100">
                      {formatPrice(markPrice)}
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-400">
                      <span className="text-red-400">{formatPrice(pos.stopLoss)}</span>
                      <span className="mx-1">/</span>
                      <span className="text-emerald-400">{formatPrice(pos.takeProfit1)}</span>
                      <span className="mx-1">/</span>
                      <span className="text-emerald-300">{formatPrice(pos.takeProfit2)}</span>
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <span className={pnl >= 0 ? 'text-emerald-400 font-semibold' : 'text-red-400 font-semibold'}>
                        {pnl >= 0 ? `+$${pnl.toFixed(2)}` : `-$${Math.abs(pnl).toFixed(2)}`}
                      </span>
                      <span className="block text-[10px] text-slate-500">
                        {roe >= 0 ? `+${roe.toFixed(1)}%` : `${roe.toFixed(1)}%`} ROE
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      {pos.status === 'OPEN' && <span className="text-amber-400">Terbuka</span>}
                      {pos.status === 'TP_HIT' && <span className="text-emerald-400">TP Tercapai</span>}
                      {pos.status === 'SL_HIT' && <span className="text-red-400">Kena SL</span>}
                      {pos.status === 'CLOSED' && <span className="text-slate-400">Ditutup Manual</span>}
                      <span className="block text-[10px] text-slate-500">
                        {formatDateTimeInZone(pos.closedAt || pos.openedAt, timezone)}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      {pos.status === 'OPEN' ? (
                        <button
                          type="button"
                          onClick={() => onClosePosition(pos.id, markPrice)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border border-[#1E2534] bg-[#0B0E14] text-slate-200 hover:border-amber-500/50 cursor-pointer"
                        >
                          <XCircle className="w-3 h-3" />
                          <span>Tutup</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onRemovePosition(pos.id)}
                          aria-label="Hapus riwayat posisi"
                          className="p-1 text-slate-500 hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

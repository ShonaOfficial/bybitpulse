import React, { useState } from 'react';
import type { OrderbookState, PublicTrade } from '../types/trading';
import { formatPrice } from '../utils/indicators';
import { formatTimeInZone } from '../utils/timezone';

interface OrderbookAndTradesProps {
  orderbook: OrderbookState;
  trades: PublicTrade[];
  takerFlow: { buyPct: number; sellPct: number; buyVolUsdt: number; sellVolUsdt: number };
  lastPrice: number;
  tickSize?: number;
  timezone: string;
  onSelectPrice?: (price: number) => void;
}

export const OrderbookAndTrades: React.FC<OrderbookAndTradesProps> = ({
  orderbook,
  trades,
  takerFlow,
  lastPrice,
  tickSize,
  timezone,
  onSelectPrice,
}) => {
  const [tab, setTab] = useState<'orderbook' | 'trades'>('orderbook');

  const topAsks = orderbook.asks.slice(0, 10).reverse();
  const topBids = orderbook.bids.slice(0, 10);
  const maxAskTotal = topAsks[0]?.total || 1;
  const maxBidTotal = topBids[topBids.length - 1]?.total || 1;

  const bidRatio = Math.min(100, Math.max(0, 50 + orderbook.imbalancePct / 2));

  return (
    <div className="flex flex-col bg-[#111622] border border-white/[0.07] rounded-xl overflow-hidden h-full">
      {/* Segmented Header */}
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-white/[0.07]">
        <div className="flex items-center gap-1 p-0.5 bg-[#0B0E14] rounded-lg border border-white/[0.08]">
          <button
            type="button"
            onClick={() => setTab('orderbook')}
            className={`px-3 py-1.5 sm:py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'orderbook'
                ? 'bg-[#1E2534] text-slate-100'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Orderbook
          </button>
          <button
            type="button"
            onClick={() => setTab('trades')}
            className={`px-3 py-1.5 sm:py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'trades'
                ? 'bg-[#1E2534] text-slate-100'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Trade Live
          </button>
        </div>

        <span className="text-xs font-mono tabular-nums text-slate-400">
          Spread {orderbook.spreadPct.toFixed(3)}%
        </span>
      </div>

      {/* Orderbook Imbalance & Taker Flow Strip */}
      <div className="px-3.5 py-2 border-b border-white/[0.07] bg-[#0E121A] space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
          <span className="text-emerald-400">Bid {bidRatio.toFixed(0)}%</span>
          <span className="text-slate-400">Kedalaman Orderbook</span>
          <span className="text-red-400">Ask {(100 - bidRatio).toFixed(0)}%</span>
        </div>
        <div className="w-full h-1.5 bg-red-500/35 rounded-sm overflow-hidden flex">
          <div
            className="h-full bg-emerald-500 transition-all duration-200"
            style={{ width: `${bidRatio}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums pt-0.5">
          <span className="text-emerald-400">Taker Buy {takerFlow.buyPct.toFixed(0)}%</span>
          <span className="text-red-400">Sell {takerFlow.sellPct.toFixed(0)}%</span>
        </div>
      </div>

      {tab === 'orderbook' ? (
        <div className="flex-1 flex flex-col justify-between text-xs font-mono tabular-nums">
          {/* Column Headers */}
          <div className="grid grid-cols-3 px-3.5 py-1.5 text-[11px] text-slate-500 border-b border-white/[0.07]">
            <span>Harga</span>
            <span className="text-right">Ukuran</span>
            <span className="text-right">Total</span>
          </div>

          {/* Asks */}
          <div className="divide-y divide-transparent">
            {topAsks.length === 0 ? (
              <div className="px-3.5 py-6 text-center text-slate-500">Menunggu stream orderbook...</div>
            ) : (
              topAsks.map((lvl) => {
                const depthWidth = Math.min(100, (lvl.total / maxAskTotal) * 100);
                return (
                  <button
                    key={`ask-${lvl.price}`}
                    type="button"
                    onClick={() => onSelectPrice?.(lvl.price)}
                    className="relative w-full grid grid-cols-3 px-3.5 py-1.5 sm:py-1 hover:bg-[#1A202E] text-left cursor-pointer"
                  >
                    <span
                      className="absolute inset-y-0 right-0 bg-red-500/12 pointer-events-none"
                      style={{ width: `${depthWidth}%` }}
                    />
                    <span className="relative text-red-400">{formatPrice(lvl.price, tickSize)}</span>
                    <span className="relative text-right text-slate-300">{lvl.size.toFixed(3)}</span>
                    <span className="relative text-right text-slate-500">{lvl.total.toFixed(2)}</span>
                  </button>
                );
              })
            )}
          </div>

          {/* Mid / Last Price Divider */}
          <div className="flex items-center justify-between px-3.5 py-2 bg-[#0E121A] border-y border-white/[0.07]">
            <span className="text-sm font-semibold text-slate-100">
              {formatPrice(lastPrice, tickSize)}
            </span>
            <span className="text-[11px] text-slate-400">Last Market Price</span>
          </div>

          {/* Bids */}
          <div className="divide-y divide-transparent">
            {topBids.map((lvl) => {
              const depthWidth = Math.min(100, (lvl.total / maxBidTotal) * 100);
              return (
                <button
                  key={`bid-${lvl.price}`}
                  type="button"
                  onClick={() => onSelectPrice?.(lvl.price)}
                  className="relative w-full grid grid-cols-3 px-3.5 py-1.5 sm:py-1 hover:bg-[#1A202E] text-left cursor-pointer"
                >
                  <span
                    className="absolute inset-y-0 right-0 bg-emerald-500/12 pointer-events-none"
                    style={{ width: `${depthWidth}%` }}
                  />
                  <span className="relative text-emerald-400">{formatPrice(lvl.price, tickSize)}</span>
                  <span className="relative text-right text-slate-300">{lvl.size.toFixed(3)}</span>
                  <span className="relative text-right text-slate-500">{lvl.total.toFixed(2)}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto max-h-[380px] sm:max-h-[430px] text-xs font-mono tabular-nums">
          <div className="grid grid-cols-3 px-3.5 py-1.5 text-[11px] text-slate-500 border-b border-white/[0.07] sticky top-0 bg-[#111622]">
            <span>Harga</span>
            <span className="text-right">Jumlah</span>
            <span className="text-right">Waktu</span>
          </div>
          {trades.length === 0 ? (
            <div className="px-3.5 py-8 text-center text-slate-500">Menunggu stream eksekusi publik...</div>
          ) : (
            trades.map((tr) => {
              const timeStr = formatTimeInZone(tr.time, timezone, true);
              return (
                <button
                  key={tr.id}
                  type="button"
                  onClick={() => onSelectPrice?.(tr.price)}
                  className="w-full grid grid-cols-3 px-3.5 py-1.5 sm:py-1 hover:bg-[#1A202E] text-left cursor-pointer"
                >
                  <span className={tr.side === 'Buy' ? 'text-emerald-400' : 'text-red-400'}>
                    {formatPrice(tr.price, tickSize)}
                  </span>
                  <span className="text-right text-slate-300">{tr.size.toFixed(4)}</span>
                  <span className="text-right text-slate-500">{timeStr}</span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};

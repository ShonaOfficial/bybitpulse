import React, { useState } from 'react';
import { Bell, BellRing, Trash2, Volume2, VolumeX } from 'lucide-react';
import type { BybitCategory, PriceAlert } from '../types/trading';
import { formatPrice } from '../utils/indicators';
import { formatTimeInZone } from '../utils/timezone';

interface PriceAlertsPanelProps {
  symbol: string;
  category: BybitCategory;
  currentPrice: number;
  tickSize?: number;
  alerts: PriceAlert[];
  soundEnabled: boolean;
  timezone: string;
  onToggleSound: () => void;
  onTestSound: () => void;
  onAddAlert: (alert: Omit<PriceAlert, 'id' | 'triggered' | 'createdAt'>) => void;
  onDeleteAlert: (id: string) => void;
  onClearTriggered: () => void;
}

export const PriceAlertsPanel: React.FC<PriceAlertsPanelProps> = ({
  symbol,
  category,
  currentPrice,
  tickSize,
  alerts,
  soundEnabled,
  timezone,
  onToggleSound,
  onTestSound,
  onAddAlert,
  onDeleteAlert,
  onClearTriggered,
}) => {
  const [condition, setCondition] = useState<'ABOVE' | 'BELOW'>('ABOVE');
  const [targetPrice, setTargetPrice] = useState<string>('');
  const [label, setLabel] = useState<string>('');
  const [browserNotifState, setBrowserNotifState] = useState<string>(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  const handleRequestNotif = async () => {
    if (typeof Notification === 'undefined') return;
    try {
      const perm = await Notification.requestPermission();
      setBrowserNotifState(perm);
    } catch {
      // ignore
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(targetPrice);
    if (!num || num <= 0) return;

    onAddAlert({
      symbol,
      category,
      condition,
      targetPrice: num,
      label: label.trim() || `Target ${condition === 'ABOVE' ? 'Naik' : 'Turun'}`,
    });
    setTargetPrice('');
    setLabel('');
  };

  return (
    <section className="bg-[#131722] border border-[#1E2534] rounded-lg overflow-hidden flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[#1E2534]">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">
            Alert Harga & Notifikasi Suara Real-Time
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Dipantau langsung dari stream WebSocket untuk semua pair Bybit
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleSound}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border transition-colors cursor-pointer ${
              soundEnabled
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                : 'border-[#1E2534] bg-[#0B0E14] text-slate-400'
            }`}
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span>{soundEnabled ? 'Suara Aktif' : 'Suara Bisu'}</span>
          </button>

          <button
            type="button"
            onClick={onTestSound}
            className="px-2.5 py-1.5 text-xs font-medium rounded border border-[#1E2534] bg-[#0B0E14] text-slate-300 hover:text-white cursor-pointer"
          >
            Tes Suara
          </button>

          {browserNotifState === 'default' && (
            <button
              type="button"
              onClick={handleRequestNotif}
              className="px-2.5 py-1.5 text-xs font-medium rounded border border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 cursor-pointer"
            >
              Aktifkan Notif Browser
            </button>
          )}
        </div>
      </div>

      <div className="p-4 space-y-4">
        {/* New Alert Form */}
        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
          <div className="sm:col-span-3">
            <label className="block text-[11px] text-slate-400 mb-1">Kondisi ({symbol})</label>
            <select
              value={condition}
              onChange={(e) => setCondition(e.target.value as 'ABOVE' | 'BELOW')}
              className="w-full px-2.5 py-2 text-xs bg-[#0B0E14] border border-[#1E2534] rounded text-slate-100 focus:outline-none focus:border-amber-500"
            >
              <option value="ABOVE">Naik menembus &ge;</option>
              <option value="BELOW">Turun menembus &le;</option>
            </select>
          </div>

          <div className="sm:col-span-3">
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] text-slate-400">Harga Target</label>
              <button
                type="button"
                onClick={() => {
                  if (currentPrice > 0) {
                    const offset = condition === 'ABOVE' ? 1.005 : 0.995;
                    setTargetPrice(String(Number((currentPrice * offset).toPrecision(6))));
                  }
                }}
                className="text-[10px] text-amber-400 hover:underline cursor-pointer"
              >
                ±0.5% Market
              </button>
            </div>
            <input
              type="number"
              step="any"
              required
              placeholder={currentPrice > 0 ? String(currentPrice) : '0.00'}
              value={targetPrice}
              onChange={(e) => setTargetPrice(e.target.value)}
              className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-[#0B0E14] border border-[#1E2534] rounded text-slate-100 focus:outline-none focus:border-amber-500"
            />
          </div>

          <div className="sm:col-span-4">
            <label className="block text-[11px] text-slate-400 mb-1">Catatan (Opsional)</label>
            <input
              type="text"
              placeholder="Misal: Breakout Resistance"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="w-full px-2.5 py-2 text-xs bg-[#0B0E14] border border-[#1E2534] rounded text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-amber-500"
            />
          </div>

          <div className="sm:col-span-2">
            <button
              type="submit"
              className="w-full px-3 py-2 text-xs font-semibold rounded bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
            >
              Tambah Alert
            </button>
          </div>
        </form>

        {/* Alerts List */}
        {alerts.length === 0 ? (
          <div className="py-5 text-center text-xs text-slate-400 border border-dashed border-[#1E2534] rounded">
            Belum ada alert harga aktif. Anda juga bisa klik{' '}
            <span className="text-slate-200 font-medium">Pasang Alert TP/SL</span> pada panel Strategi AI.
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Daftar Alert ({alerts.length})</span>
              {alerts.some((a) => a.triggered) && (
                <button
                  type="button"
                  onClick={onClearTriggered}
                  className="text-slate-400 hover:text-amber-300 cursor-pointer"
                >
                  Hapus yang Sudah Terpicu
                </button>
              )}
            </div>

            <div className="max-h-52 overflow-y-auto divide-y divide-[#1E2534] border border-[#1E2534] rounded bg-[#0E121A]">
              {alerts.map((al) => (
                <div
                  key={al.id}
                  className="flex items-center justify-between gap-3 px-3 py-2 text-xs font-mono tabular-nums"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {al.triggered ? (
                      <BellRing className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    ) : (
                      <Bell className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    )}
                    <div className="truncate">
                      <span className="font-semibold text-slate-100">{al.symbol}</span>
                      <span className="mx-1.5 text-slate-600">·</span>
                      <span className={al.condition === 'ABOVE' ? 'text-emerald-400' : 'text-red-400'}>
                        {al.condition === 'ABOVE' ? '≥' : '≤'}{' '}
                        {formatPrice(al.targetPrice, tickSize)}
                      </span>
                      <span className="mx-1.5 text-slate-600">·</span>
                      <span className="font-sans text-slate-400">{al.label}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className={al.triggered ? 'text-emerald-400 font-sans' : 'text-slate-400 font-sans'}>
                      {al.triggered
                        ? `Terpicu ${formatTimeInZone(al.triggeredAt || al.createdAt, timezone, false)}`
                        : `Memantau (${formatTimeInZone(al.createdAt, timezone, false)})`}
                    </span>
                    <button
                      type="button"
                      onClick={() => onDeleteAlert(al.id)}
                      aria-label="Hapus alert"
                      className="text-slate-500 hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

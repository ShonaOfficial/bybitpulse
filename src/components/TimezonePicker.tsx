import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Clock } from 'lucide-react';
import {
  TIMEZONE_PRESETS,
  formatTimeInZone,
  getOffsetMinutesForSetting,
  getTimezoneDisplayLabel,
} from '../utils/timezone';

interface TimezonePickerProps {
  timezone: string;
  onChange: (tz: string) => void;
  align?: 'left' | 'right';
  openDirection?: 'up' | 'down';
}

export const TimezonePicker: React.FC<TimezonePickerProps> = ({
  timezone,
  onChange,
  align = 'right',
  openDirection = 'up',
}) => {
  const [open, setOpen] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [customHours, setCustomHours] = useState<string>(() => {
    const off = getOffsetMinutesForSetting(timezone) / 60;
    return String(off);
  });
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const off = getOffsetMinutesForSetting(timezone) / 60;
    setCustomHours(String(off));
  }, [timezone]);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  const applyCustomOffset = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(customHours.replace(',', '.'));
    if (!Number.isFinite(num) || num < -12 || num > 14) return;
    const mins = Math.round(num * 60);
    onChange(`OFFSET:${mins}`);
    setOpen(false);
  };

  const liveClock = formatTimeInZone(nowMs, timezone, true);
  const label = getTimezoneDisplayLabel(timezone);

  return (
    <div ref={rootRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Edit zona waktu grafik & terminal"
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:py-1 min-h-[36px] sm:min-h-0 text-xs font-mono tabular-nums rounded-lg border border-white/[0.08] bg-[#0B0E14] text-slate-200 hover:border-amber-500/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Clock className="w-3.5 h-3.5 text-amber-400" />
        <span>{liveClock}</span>
        <span className="text-slate-400">({label})</span>
        <ChevronDown className="w-3 h-3 text-slate-400" />
      </button>

      {open && (
        <div
          className={`absolute ${align === 'right' ? 'right-0' : 'left-0'} ${
            openDirection === 'up' ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          } w-[min(18rem,calc(100vw-1.5rem))] z-50 bg-[#111622] border border-white/[0.12] rounded-xl shadow-2xl overflow-hidden text-xs`}
        >
          <div className="px-3 py-2.5 border-b border-white/[0.07] bg-[#0E121A] font-semibold text-slate-200">
            Pilih / Edit Zona Waktu
          </div>

          <div className="max-h-56 overflow-y-auto divide-y divide-white/[0.05]">
            {TIMEZONE_PRESETS.map((preset) => {
              const active = timezone === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    onChange(preset.id);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2.5 sm:py-2 text-left hover:bg-[#1A202E] cursor-pointer ${
                    active ? 'bg-[#1A202E] text-amber-400 font-semibold' : 'text-slate-300'
                  }`}
                >
                  <span className="truncate">{preset.label}</span>
                  <span className="font-mono tabular-nums text-[11px] text-slate-400 ml-2 shrink-0">
                    {formatTimeInZone(nowMs, preset.id, false)}
                  </span>
                </button>
              );
            })}
          </div>

          <form
            onSubmit={applyCustomOffset}
            className="p-2.5 border-t border-white/[0.07] bg-[#0B0E14] space-y-1.5"
          >
            <label className="block text-[11px] text-slate-400">
              Edit Offset UTC Kustom (-12 s/d +14 jam)
            </label>
            <div className="flex items-center gap-2">
              <span className="text-slate-400 font-mono">UTC</span>
              <input
                type="number"
                step="0.5"
                min={-12}
                max={14}
                value={customHours}
                onChange={(e) => setCustomHours(e.target.value)}
                className="w-24 px-2 py-1.5 text-xs font-mono tabular-nums bg-[#111622] border border-white/[0.08] rounded-lg text-slate-100 focus:outline-none focus:border-amber-500"
              />
              <button
                type="submit"
                className="flex-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer"
              >
                Terapkan
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

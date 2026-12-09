import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  RefreshCw,
  Search,
  Star,
  X,
} from 'lucide-react';
import type {
  BybitCategory,
  MarketProductType,
  TickerInfo,
  WsConnectionStatus,
} from '../types/trading';
import { formatCompactNumber, formatPrice } from '../utils/indicators';
import {
  filterAndSortBybitMarkets,
  getProductLabel,
  type SectorFilter,
  type SortDir,
  type SortField,
  type TopMarketTab,
} from '../utils/marketFilter';
import { TimezonePicker } from './TimezonePicker';

interface MarketPairBarProps {
  symbol: string;
  category: BybitCategory;
  onSelectPair: (sym: string, category: BybitCategory) => void;
  tickers: TickerInfo[];
  optionTickers: TickerInfo[];
  watchlistKeys: string[];
  onToggleWatchlist: (sym: string, category: BybitCategory) => void;
  activeTicker: TickerInfo | null;
  currentPrice: number;
  tickSize?: number;
  wsStatus: WsConnectionStatus;
  marketError: string | null;
  onReload: () => void;
  timezone: string;
  onTimezoneChange: (tz: string) => void;
  onVisibleTickersChange?: (rows: { symbol: string; category: BybitCategory }[]) => void;
}

const POPULAR_PAIRS: { symbol: string; category: BybitCategory }[] = [
  { symbol: 'BTCUSDT', category: 'linear' },
  { symbol: 'ETHUSDT', category: 'linear' },
  { symbol: 'SOLUSDT', category: 'linear' },
  { symbol: 'XRPUSDT', category: 'linear' },
  { symbol: 'DOGEUSDT', category: 'linear' },
  { symbol: 'PEPEUSDT', category: 'spot' },
  { symbol: 'NVDAUSDT', category: 'linear' },
];

export const MarketPairBar: React.FC<MarketPairBarProps> = ({
  symbol,
  category,
  onSelectPair,
  tickers,
  optionTickers,
  watchlistKeys,
  onToggleWatchlist,
  activeTicker,
  currentPrice,
  tickSize,
  wsStatus,
  marketError,
  onReload,
  timezone,
  onTimezoneChange,
  onVisibleTickersChange,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [topTab, setTopTab] = useState<TopMarketTab>('crypto');
  const [productType, setProductType] = useState<MarketProductType | 'all'>('perpetual');
  const [tradfiSubType, setTradfiSubType] = useState<
    'all' | 'stock' | 'ETF' | 'commodity' | 'forex' | 'xstocks'
  >('all');
  const [quoteCoin, setQuoteCoin] = useState<string>('USDT');
  const [sector, setSector] = useState<SectorFilter>('ALL');
  const [sortField, setSortField] = useState<SortField>('volume');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [showAllRows, setShowAllRows] = useState(false);

  const filteredTickers = useMemo(() => {
    return filterAndSortBybitMarkets({
      tickers,
      optionTickers,
      topTab,
      productType,
      tradfiSubType,
      quoteCoin,
      sector,
      searchQuery,
      watchlistKeys,
      sortField,
      sortDir,
    });
  }, [
    tickers,
    optionTickers,
    topTab,
    productType,
    tradfiSubType,
    quoteCoin,
    sector,
    searchQuery,
    watchlistKeys,
    sortField,
    sortDir,
  ]);

  const visibleTickers = useMemo(() => {
    if (showAllRows || searchQuery.trim().length > 0) {
      return filteredTickers;
    }
    return filteredTickers.slice(0, 120);
  }, [filteredTickers, showAllRows, searchQuery]);

  useEffect(() => {
    if (!onVisibleTickersChange) return;
    if (drawerOpen) {
      onVisibleTickersChange(
        visibleTickers.slice(0, 40).map((t) => ({ symbol: t.symbol, category: t.category }))
      );
    }
  }, [drawerOpen, visibleTickers, onVisibleTickersChange]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortField(field);
      setSortDir(field === 'name' ? 'asc' : 'desc');
    }
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) return <ArrowUpDown className="w-3 h-3 text-slate-500" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-amber-400" />
    ) : (
      <ArrowDown className="w-3 h-3 text-amber-400" />
    );
  };

  const pct24h = activeTicker?.price24hPcnt ?? 0;
  const isPositive = pct24h >= 0;
  const isStarred = watchlistKeys.includes(`${category}:${symbol}`);

  const watchlistTickers = useMemo(() => {
    const set = new Set(watchlistKeys);
    return [...tickers, ...optionTickers]
      .filter((t) => set.has(`${t.category}:${t.symbol}`))
      .slice(0, 10);
  }, [tickers, optionTickers, watchlistKeys]);

  const totalBybitInstruments = tickers.length + optionTickers.length;

  return (
    <div className="bg-[#111622] border border-white/[0.07] rounded-xl px-3.5 sm:px-4 py-3">
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3 xl:gap-4">
        {/* Left: Symbol Selector + Live Price */}
        <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => onToggleWatchlist(symbol, category)}
              title={isStarred ? 'Hapus dari Watchlist' : 'Simpan ke Watchlist'}
              className="min-w-[40px] min-h-[40px] sm:min-w-[36px] sm:min-h-[36px] flex items-center justify-center rounded-lg border border-white/[0.08] bg-[#0B0E14] text-slate-400 hover:text-amber-400 transition-colors shrink-0 cursor-pointer"
            >
              <Star className={`w-4 h-4 ${isStarred ? 'fill-amber-400 text-amber-400' : ''}`} />
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setDrawerOpen((v) => !v)}
                className="min-h-[40px] sm:min-h-[36px] flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0B0E14] border border-white/[0.08] hover:border-amber-500/50 transition-colors cursor-pointer"
              >
                <span className="text-sm sm:text-base font-bold font-display text-slate-100 whitespace-nowrap">
                  {symbol}
                </span>
                <span className="text-xs text-amber-400 whitespace-nowrap">
                  {activeTicker ? getProductLabel(activeTicker) : category === 'spot' ? 'Spot' : 'Perpetual'}
                </span>
                <span className="hidden sm:inline text-[11px] font-mono tabular-nums text-slate-500 whitespace-nowrap">
                  ({totalBybitInstruments.toLocaleString('en-US')})
                </span>
                <ChevronDown className="w-4 h-4 text-slate-400" />
              </button>

              {drawerOpen && (
                <>
                  <div
                    onClick={() => setDrawerOpen(false)}
                    className="sm:hidden fixed inset-0 z-40 bg-black/65 backdrop-blur-sm"
                  />
                  <div className="fixed inset-x-0 bottom-0 sm:inset-auto sm:left-0 sm:top-full sm:mt-2 w-full sm:w-[680px] max-h-[85vh] sm:max-h-none z-50 sm:z-40 bg-[#111622] border-t sm:border border-white/[0.12] sm:border-[#263044] rounded-t-2xl sm:rounded-xl shadow-2xl overflow-hidden flex flex-col">
                    {/* Mobile Sheet Grab Handle */}
                    <div className="sm:hidden w-10 h-1 bg-slate-600/80 rounded-full mx-auto mt-2.5 mb-1 shrink-0" />

                    {/* Search Row */}
                    <div className="flex items-center gap-2 px-3.5 py-2.5 border-b border-white/[0.07] bg-[#0B0E14] shrink-0">
                      <Search className="w-4 h-4 text-slate-400 shrink-0" />
                      <input
                        type="text"
                        autoFocus
                        value={searchQuery}
                        onChange={(e) => {
                          setSearchQuery(e.target.value);
                          setShowAllRows(false);
                        }}
                        placeholder={`Cari dari ${totalBybitInstruments.toLocaleString('en-US')} instrumen Bybit...`}
                        className="w-full min-h-[32px] bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setDrawerOpen(false)}
                        aria-label="Tutup daftar pair"
                        className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-slate-200 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Level 1 Tabs: Favorites | Crypto | TradFi */}
                    <div className="flex items-center gap-5 px-3.5 border-b border-white/[0.07] bg-[#0E121A] text-xs font-medium shrink-0">
                      {(
                        [
                          { id: 'favorites', label: `Favorites (${watchlistKeys.length})` },
                          { id: 'crypto', label: 'Crypto' },
                          { id: 'tradfi', label: 'TradFi' },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => {
                            setTopTab(tab.id);
                            setShowAllRows(false);
                          }}
                          className={`py-2.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            topTab === tab.id
                              ? 'border-amber-400 text-slate-100 font-semibold'
                              : 'border-transparent text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    {/* Level 2 Product Tabs */}
                    {topTab === 'crypto' && (
                      <div className="flex items-center gap-1.5 px-3.5 py-2 border-b border-white/[0.07] bg-[#111622] overflow-x-auto no-scrollbar text-xs shrink-0">
                        {(
                          [
                            { id: 'spot', label: 'Spot' },
                            { id: 'perpetual', label: 'Perpetual' },
                            { id: 'expiry', label: 'Expiry' },
                            { id: 'options', label: 'Options' },
                            { id: 'premarket', label: 'Pre-Market' },
                          ] as const
                        ).map((pt) => (
                          <button
                            key={pt.id}
                            type="button"
                            onClick={() => {
                              setProductType((prev) => (prev === pt.id ? 'all' : pt.id));
                              setShowAllRows(false);
                            }}
                            className={`px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              productType === pt.id
                                ? 'bg-amber-500/15 text-amber-400 font-semibold'
                                : 'text-slate-400 hover:text-slate-200 bg-[#0B0E14]'
                            }`}
                          >
                            {pt.label}
                          </button>
                        ))}
                      </div>
                    )}

                    {topTab === 'tradfi' && (
                      <div className="flex items-center gap-1.5 px-3.5 py-2 border-b border-white/[0.07] bg-[#111622] overflow-x-auto no-scrollbar text-xs shrink-0">
                        {(
                          [
                            { id: 'all', label: 'Semua TradFi' },
                            { id: 'stock', label: 'Stocks Perp' },
                            { id: 'xstocks', label: 'xStocks Spot' },
                            { id: 'ETF', label: 'ETF' },
                            { id: 'commodity', label: 'Commodities' },
                            { id: 'forex', label: 'Forex' },
                          ] as const
                        ).map((tf) => (
                          <button
                            key={tf.id}
                            type="button"
                            onClick={() => {
                              setTradfiSubType(tf.id);
                              setShowAllRows(false);
                            }}
                            className={`px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              tradfiSubType === tf.id
                                ? 'bg-amber-500/15 text-amber-400 font-semibold'
                                : 'text-slate-400 hover:text-slate-200 bg-[#0B0E14]'
                            }`}
                          >
                            {tf.label}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Level 3 Quote + Sector Filters */}
                    <div className="flex items-center gap-2 px-3.5 py-2 border-b border-white/[0.07] bg-[#0E121A] text-xs overflow-x-auto no-scrollbar shrink-0">
                      <select
                        value={quoteCoin}
                        onChange={(e) => {
                          setQuoteCoin(e.target.value);
                          setShowAllRows(false);
                        }}
                        className="px-2 py-1 text-xs font-semibold bg-[#111622] border border-white/[0.08] rounded-lg text-slate-100 focus:outline-none focus:border-amber-500 shrink-0 cursor-pointer"
                      >
                        <option value="ALL">Semua Quote</option>
                        <option value="USDT">USDT</option>
                        <option value="USDC">USDC</option>
                        <option value="USD">USD</option>
                        <option value="BTC">BTC</option>
                        <option value="EUR">EUR</option>
                      </select>

                      {(
                        [
                          { id: 'TOP', label: 'TOP' },
                          { id: 'TRENDING', label: 'Trending' },
                          { id: 'NEW', label: 'New' },
                          { id: 'PRE', label: 'Pre' },
                          { id: 'INNOVATION', label: 'Innovation Zone' },
                          { id: 'MEME', label: 'Meme' },
                        ] as const
                      ).map((sec) => (
                        <button
                          key={sec.id}
                          type="button"
                          onClick={() => {
                            setSector((prev) => (prev === sec.id ? 'ALL' : sec.id));
                            setShowAllRows(false);
                          }}
                          className={`px-2 py-1 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            sector === sec.id
                              ? 'text-amber-400 font-semibold'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {sec.label}
                        </button>
                      ))}
                    </div>

                    {/* Sortable Column Headers: Name | Price | 24H % | Volume */}
                    <div className="grid grid-cols-[minmax(0,1.45fr)_minmax(0,1.05fr)_minmax(0,0.85fr)] sm:grid-cols-[minmax(0,1.75fr)_minmax(0,1.05fr)_minmax(0,0.9fr)_minmax(0,1.1fr)] gap-3 px-3.5 py-2 text-[11px] text-slate-400 border-b border-white/[0.07] bg-[#0B0E14] shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleSort('name')}
                        className="flex items-center gap-1 hover:text-slate-200 cursor-pointer text-left"
                      >
                        <span>Name</span>
                        {renderSortIcon('name')}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleSort('price')}
                        className="flex items-center justify-end gap-1 hover:text-slate-200 cursor-pointer"
                      >
                        <span>Price</span>
                        {renderSortIcon('price')}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleSort('change24h')}
                        className="flex items-center justify-end gap-1 hover:text-slate-200 cursor-pointer"
                      >
                        <span>24H %</span>
                        {renderSortIcon('change24h')}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleSort('volume')}
                        className="hidden sm:flex items-center justify-end gap-1 hover:text-slate-200 cursor-pointer"
                      >
                        <span>Volume</span>
                        {renderSortIcon('volume')}
                      </button>
                    </div>

                    {/* Market List */}
                    <div className="flex-1 sm:max-h-72 overflow-y-auto divide-y divide-white/[0.05] font-mono tabular-nums text-xs pb-safe">
                      {visibleTickers.length === 0 ? (
                        <div className="p-6 text-center text-slate-500 font-sans">
                          Tidak ada instrumen yang cocok dengan filter ini.
                        </div>
                      ) : (
                        <>
                          {visibleTickers.map((t) => {
                            const up = t.price24hPcnt >= 0;
                            const active = t.symbol === symbol && t.category === category;
                            const starred = watchlistKeys.includes(`${t.category}:${t.symbol}`);
                            const isSt = t.tags?.includes('ST');
                            return (
                              <div
                                key={`${t.category}-${t.symbol}`}
                                onClick={() => {
                                  onSelectPair(t.symbol, t.category);
                                  setDrawerOpen(false);
                                  setSearchQuery('');
                                }}
                                className={`grid grid-cols-[minmax(0,1.45fr)_minmax(0,1.05fr)_minmax(0,0.85fr)] sm:grid-cols-[minmax(0,1.75fr)_minmax(0,1.05fr)_minmax(0,0.9fr)_minmax(0,1.1fr)] gap-3 items-center px-3.5 py-2.5 sm:py-2 min-h-[52px] sm:min-h-0 hover:bg-[#1A202E] cursor-pointer ${
                                  active ? 'bg-[#1A202E]' : ''
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onToggleWatchlist(t.symbol, t.category);
                                    }}
                                    aria-label={`Favorit ${t.symbol}`}
                                    className="p-1 text-slate-500 hover:text-amber-400 shrink-0 cursor-pointer"
                                  >
                                    <Star
                                      className={`w-3.5 h-3.5 ${
                                        starred ? 'fill-amber-400 text-amber-400' : ''
                                      }`}
                                    />
                                  </button>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <span className="font-semibold text-slate-100 truncate">
                                        {t.symbol}
                                      </span>
                                      {isSt && (
                                        <span className="px-1 py-px text-[9px] font-sans font-semibold rounded bg-red-500/15 text-red-400 border border-red-500/30 shrink-0">
                                          ST
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[10px] font-sans text-slate-500 truncate">
                                      {t.baseCoin} · {getProductLabel(t)}
                                      {t.isMeme ? ' · Meme' : ''}
                                      {t.symbolType === 'innovation' || t.symbolType === 'adventure'
                                        ? ' · Innovation'
                                        : ''}
                                    </div>
                                  </div>
                                </div>
                                <div className="text-right min-w-0">
                                  <div className="text-slate-100 truncate">
                                    {formatPrice(t.lastPrice, t.tickSize)}
                                  </div>
                                  <div className="sm:hidden text-[10px] text-slate-500 truncate">
                                    Vol {formatCompactNumber(t.turnover24h)}
                                  </div>
                                </div>
                                <div
                                  className={`text-right font-semibold whitespace-nowrap ${
                                    up ? 'text-emerald-400' : 'text-red-400'
                                  }`}
                                >
                                  {up ? '+' : ''}
                                  {t.price24hPcnt.toFixed(2)}%
                                </div>
                                <div className="hidden sm:block text-right text-slate-400 whitespace-nowrap">
                                  {formatCompactNumber(t.turnover24h)} ({t.quoteCoin})
                                </div>
                              </div>
                            );
                          })}

                          {!showAllRows &&
                            searchQuery.trim().length === 0 &&
                            filteredTickers.length > 120 && (
                              <div className="p-2.5 text-center bg-[#0E121A]">
                                <button
                                  type="button"
                                  onClick={() => setShowAllRows(true)}
                                  className="px-3 py-1.5 text-xs font-sans font-medium text-amber-300 hover:text-amber-200 underline cursor-pointer"
                                >
                                  Tampilkan semua {filteredTickers.length.toLocaleString('en-US')} instrumen
                                </button>
                              </div>
                            )}
                        </>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="flex items-baseline gap-2.5 font-mono tabular-nums">
            <span className={`text-lg sm:text-xl font-bold ${isPositive ? 'text-emerald-400' : 'text-red-400'}`}>
              {formatPrice(currentPrice, tickSize)}
            </span>
            <span className={`text-xs font-semibold ${isPositive ? 'text-emerald-400' : 'text-red-400'}`}>
              {isPositive ? '+' : ''}
              {pct24h.toFixed(2)}% (24j)
            </span>
          </div>

          {/* Quick Popular Pair Switcher */}
          <div className="hidden 2xl:flex items-center gap-1 pl-2 border-l border-white/[0.08]">
            {POPULAR_PAIRS.map((p) => {
              const active = p.symbol === symbol && p.category === category;
              return (
                <button
                  key={`${p.category}-${p.symbol}`}
                  type="button"
                  onClick={() => onSelectPair(p.symbol, p.category)}
                  className={`px-2 py-1 text-xs font-mono rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#1E2534] text-amber-300 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {p.symbol.replace('USDT', '')}
                  {p.category === 'spot' ? '·S' : ''}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: 24h Market Metrics & Live Connection State */}
        <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-x-4 gap-y-2.5 sm:gap-5 pt-2.5 xl:pt-0 border-t xl:border-t-0 border-white/[0.06] text-xs font-mono tabular-nums">
          <div>
            <span className="block text-[11px] text-slate-500">High 24j</span>
            <span className="text-slate-200">{formatPrice(activeTicker?.highPrice24h, tickSize)}</span>
          </div>
          <div>
            <span className="block text-[11px] text-slate-500">Low 24j</span>
            <span className="text-slate-200">{formatPrice(activeTicker?.lowPrice24h, tickSize)}</span>
          </div>
          <div>
            <span className="block text-[11px] text-slate-500">Turnover 24j</span>
            <span className="text-slate-200">${formatCompactNumber(activeTicker?.turnover24h)}</span>
          </div>

          {category === 'option' && activeTicker ? (
            <>
              <div>
                <span className="block text-[11px] text-slate-500">Mark IV</span>
                <span className="text-amber-300">
                  {activeTicker.markIv ? `${activeTicker.markIv.toFixed(1)}%` : '—'}
                </span>
              </div>
              <div>
                <span className="block text-[11px] text-slate-500">Delta</span>
                <span className="text-slate-200">
                  {activeTicker.delta !== undefined ? activeTicker.delta.toFixed(3) : '—'}
                </span>
              </div>
            </>
          ) : category !== 'spot' ? (
            <>
              <div>
                <span className="block text-[11px] text-slate-500">Open Interest</span>
                <span className="text-slate-200">
                  ${formatCompactNumber(activeTicker?.openInterestValue)}
                </span>
              </div>
              <div>
                <span className="block text-[11px] text-slate-500">Funding Rate</span>
                <span
                  className={
                    (activeTicker?.fundingRate ?? 0) >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }
                >
                  {activeTicker ? `${activeTicker.fundingRate.toFixed(4)}%` : '—'}
                </span>
              </div>
            </>
          ) : (
            <div>
              <span className="block text-[11px] text-slate-500">Pasar</span>
              <span className="text-slate-200">Spot 1x</span>
            </div>
          )}

          <div className="col-span-3 sm:col-span-1 flex items-center justify-between sm:justify-start gap-2 pt-2 sm:pt-0 sm:pl-3 border-t sm:border-t-0 sm:border-l border-white/[0.08]">
            <div className="flex items-center gap-2">
              {wsStatus === 'CONNECTED_WS' && (
                <span className="inline-flex items-center gap-1.5 text-emerald-400 font-sans font-medium whitespace-nowrap">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  <span>WebSocket Live</span>
                </span>
              )}
              {wsStatus === 'REST_FALLBACK' && (
                <span className="inline-flex items-center gap-1.5 text-amber-400 font-sans font-medium whitespace-nowrap">
                  <span className="w-2 h-2 rounded-full bg-amber-400" />
                  <span>Sinkronisasi Live</span>
                </span>
              )}
              {wsStatus === 'CONNECTING' && (
                <span className="inline-flex items-center gap-1.5 text-slate-400 font-sans font-medium whitespace-nowrap">
                  <span className="w-2 h-2 rounded-full bg-slate-400" />
                  <span>Menghubungkan...</span>
                </span>
              )}
              {wsStatus === 'DISCONNECTED' && (
                <span className="inline-flex items-center gap-1.5 text-red-400 font-sans font-medium whitespace-nowrap">
                  <span className="w-2 h-2 rounded-full bg-red-400" />
                  <span>Terputus</span>
                </span>
              )}
              <button
                type="button"
                onClick={onReload}
                title="Muat ulang data pasar Bybit"
                className="p-1.5 text-slate-400 hover:text-slate-100 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>

            <TimezonePicker
              timezone={timezone}
              onChange={onTimezoneChange}
              align="right"
              openDirection="down"
            />
          </div>
        </div>
      </div>

      {/* Live Watchlist Quick Strip */}
      {watchlistTickers.length > 0 && (
        <div className="mt-2.5 pt-2.5 border-t border-white/[0.06] flex items-center gap-2.5 overflow-x-auto no-scrollbar text-xs font-mono tabular-nums">
          <span className="text-[11px] font-sans text-slate-500 whitespace-nowrap shrink-0">
            Favorites:
          </span>
          {watchlistTickers.map((wt) => {
            const up = wt.price24hPcnt >= 0;
            const active = wt.symbol === symbol && wt.category === category;
            return (
              <button
                key={`wl-${wt.category}-${wt.symbol}`}
                type="button"
                onClick={() => onSelectPair(wt.symbol, wt.category)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:py-1 rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'border-amber-500/50 bg-amber-500/10 text-amber-300'
                    : 'border-white/[0.08] bg-[#0B0E14] text-slate-300 hover:border-slate-600'
                }`}
              >
                <span className="font-semibold">{wt.symbol}</span>
                <span className="text-slate-400">{formatPrice(wt.lastPrice)}</span>
                <span className={up ? 'text-emerald-400' : 'text-red-400'}>
                  {up ? '+' : ''}
                  {wt.price24hPcnt.toFixed(1)}%
                </span>
              </button>
            );
          })}
        </div>
      )}

      {marketError && (
        <div className="mt-2.5 pt-2.5 border-t border-white/[0.06] flex items-center justify-between gap-3 text-xs text-red-400">
          <span>Koneksi data publik Bybit terganggu: {marketError}</span>
          <button
            type="button"
            onClick={onReload}
            className="text-red-200 underline hover:text-white cursor-pointer"
          >
            Hubungkan Ulang
          </button>
        </div>
      )}
    </div>
  );
};

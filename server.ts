import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { computeIndicatorSnapshot } from './src/utils/indicators.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const BYBIT_REST_HOSTS = [
  'https://api.bybit.com',
  'https://api.bytick.com',
  'https://api.bybitglobal.com',
];

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

async function fetchBybitPublic(endpointPath: string): Promise<any> {
  let lastError: Error | null = null;

  for (const host of BYBIT_REST_HOSTS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(`${host}${endpointPath}`, {
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'BybitPulseTerminal/1.0',
        },
      });
      clearTimeout(timer);

      if (!res.ok) {
        lastError = new Error(`Bybit ${host} responded with HTTP ${res.status}`);
        continue;
      }

      const json = await res.json();
      if (json.retCode !== 0) {
        lastError = new Error(json.retMsg || `Bybit API retCode ${json.retCode}`);
        continue;
      }
      return json.result;
    } catch (err) {
      clearTimeout(timer);
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  }

  throw lastError || new Error('Gagal terhubung ke API publik Bybit');
}

function sanitizeSymbol(raw: unknown): string {
  const s = String(raw || 'BTCUSDT')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');
  return s.length >= 3 && s.length <= 36 ? s : 'BTCUSDT';
}

function sanitizeCategory(raw: unknown): 'linear' | 'spot' | 'inverse' | 'option' {
  const val = String(raw || 'linear').toLowerCase();
  if (val === 'spot' || val === 'inverse' || val === 'option') return val;
  return 'linear';
}

function sanitizeInterval(raw: unknown): string {
  const allowed = new Set(['1', '3', '5', '15', '30', '60', '120', '240', 'D', 'W']);
  const val = String(raw || '15');
  return allowed.has(val) ? val : '15';
}

const MEME_BASE_COINS = new Set([
  'DOGE', 'SHIB', 'SHIB1000', 'PEPE', '1000PEPE', 'WIF', 'BONK', '1000BONK',
  'FLOKI', '1000FLOKI', 'BOME', 'POPCAT', 'MEW', 'BRETT', 'MEME', 'TURBO',
  '1000TURBO', 'NEIRO', 'NEIROETH', '1000NEIROCTO', 'NEIROCTO', 'PNUT', 'ACT',
  'CHILLGUY', 'MOODENG', 'GOAT', 'FARTCOIN', 'PENGU', 'TRUMP', 'MELANIA',
  'TOSHI', '1000TOSHI', 'SPX', 'AI16Z', 'DOG', 'PEOPLE', 'MYRO', 'COQ',
  '1000RATS', 'RATS', '1000SATS', 'SATS', 'ORDI', 'BABYDOGE', '1000000BABYDOGE',
  '10000LADYS', '10000SATS', '1000CAT', 'CAT', '1000000MOG', 'MOG', 'PONKE',
  'SLERF', 'BAN', 'HIPPO', 'SWARMS', 'VINE',
  'PIPPIN', 'GIGA', 'MUBARAK', 'BROCCOLI', 'TST', 'KOMA', '1000WHY', '1000CHEEMS',
  '10000COQ', '10000ELON', '1000APU', 'SPX6900', 'MICHI', 'MANEKI', 'SUNDOG',
  'DEGEN', 'WOJAK', 'BUBBLE', 'LADYS', 'BOB', 'AIDOGE', 'PORK',
  'MARSCOIN', 'BANANAS31', 'JELLYJELLY', 'GIGGLE', 'SIREN', 'TUT', 'USELESS',
  'ZEREBRO', 'AVAAI', 'GRIFFAIN', 'CASHCAT', 'DOOD', 'PUMP', 'PUMPFUN', 'ANIME',
  'AIXBT', 'ZORA', 'LONGXIA', '4', '1000TAG', 'PYBOBO',
]);

const TRADFI_TYPES = new Set(['stock', 'ETF', 'commodity', 'forex', 'xstocks']);

interface CachedInstMeta {
  baseCoin: string;
  quoteCoin: string;
  symbolType: string;
  contractType: string;
  launchTime: number;
  deliveryTime: number;
  isPreListing: boolean;
  tags: string[];
  fullName: string;
  tickSize: number;
}

let instrumentMetaCache: Map<string, CachedInstMeta> = new Map();
let instrumentMetaFetchedAt = 0;

async function getInstrumentMetaMap(): Promise<Map<string, CachedInstMeta>> {
  const now = Date.now();
  if (instrumentMetaCache.size > 0 && now - instrumentMetaFetchedAt < 5 * 60 * 1000) {
    return instrumentMetaCache;
  }

  const nextMap = new Map<string, CachedInstMeta>();
  const jobs: { cat: 'linear' | 'spot' | 'inverse'; status?: string }[] = [
    { cat: 'linear' },
    { cat: 'linear', status: 'PreLaunch' },
    { cat: 'spot' },
    { cat: 'spot', status: 'PreLaunch' },
    { cat: 'inverse' },
  ];

  await Promise.allSettled(
    jobs.map(async ({ cat, status }) => {
      let cursor = '';
      for (let page = 0; page < 3; page++) {
        const statusParam = status ? `&status=${status}` : '';
        const qs = cursor
          ? `/v5/market/instruments-info?category=${cat}&limit=1000${statusParam}&cursor=${encodeURIComponent(cursor)}`
          : `/v5/market/instruments-info?category=${cat}&limit=1000${statusParam}`;
        const res = await fetchBybitPublic(qs);
        const list = Array.isArray(res?.list) ? res.list : [];
        for (const info of list) {
          if (!info.symbol) continue;
          nextMap.set(`${cat}:${info.symbol}`, {
            baseCoin: String(info.baseCoin || ''),
            quoteCoin: String(info.quoteCoin || ''),
            symbolType: String(info.symbolType || ''),
            contractType:
              cat === 'spot' ? 'Spot' : String(info.contractType || 'LinearPerpetual'),
            launchTime: Number(info.launchTime) || 0,
            deliveryTime: Number(info.deliveryTime) || 0,
            isPreListing: Boolean(info.isPreListing) || info.status === 'PreLaunch',
            tags: Array.isArray(info.tags) ? info.tags.map(String) : [],
            fullName: String(info.fullName || ''),
            tickSize: Number(info.priceFilter?.tickSize) || 0,
          });
        }
        if (!res?.nextPageCursor) break;
        cursor = res.nextPageCursor;
      }
    })
  );

  if (nextMap.size > 0) {
    instrumentMetaCache = nextMap;
    instrumentMetaFetchedAt = now;
  }
  return instrumentMetaCache;
}

function inferQuoteCoin(symbol: string, category: 'linear' | 'spot' | 'inverse' | 'option'): string {
  if (category === 'inverse') return 'USD';
  if (symbol.endsWith('USDT')) return 'USDT';
  if (symbol.endsWith('USDC')) return 'USDC';
  if (symbol.endsWith('PERP')) return 'USDC';
  if (symbol.endsWith('EUR')) return 'EUR';
  if (symbol.endsWith('BTC')) return 'BTC';
  if (symbol.endsWith('ETH')) return 'ETH';
  return 'USDT';
}

function mapTickerItem(
  item: any,
  category: 'linear' | 'spot' | 'inverse',
  metaMap: Map<string, CachedInstMeta>
) {
  const symbol = String(item.symbol || '');
  const meta = metaMap.get(`${category}:${symbol}`);
  const quoteCoin = meta?.quoteCoin || inferQuoteCoin(symbol, category);
  const baseCoin =
    meta?.baseCoin ||
    (quoteCoin && symbol.endsWith(quoteCoin)
      ? symbol.slice(0, symbol.length - quoteCoin.length)
      : symbol);
  const symbolType = meta?.symbolType || '';
  const contractType =
    meta?.contractType || (category === 'spot' ? 'Spot' : 'LinearPerpetual');
  const deliveryTime = meta?.deliveryTime || 0;
  const isPreListing = meta?.isPreListing || false;

  const marketClass: 'crypto' | 'tradfi' = TRADFI_TYPES.has(symbolType)
    ? 'tradfi'
    : 'crypto';

  let productType: 'spot' | 'perpetual' | 'expiry' | 'options' | 'premarket' = 'perpetual';
  if (isPreListing) {
    productType = 'premarket';
  } else if (category === 'spot') {
    productType = 'spot';
  } else if (
    contractType === 'LinearFutures' ||
    contractType === 'InverseFutures' ||
    deliveryTime > 0
  ) {
    productType = 'expiry';
  } else {
    productType = 'perpetual';
  }

  const isMeme = MEME_BASE_COINS.has(baseCoin.toUpperCase());

  return {
    symbol,
    category,
    baseCoin,
    quoteCoin,
    marketClass,
    productType,
    symbolType,
    contractType,
    launchTime: meta?.launchTime || 0,
    deliveryTime,
    isPreListing,
    isMeme,
    tags: meta?.tags || [],
    fullName: meta?.fullName || '',
    tickSize: meta?.tickSize || 0,
    lastPrice: Number(item.lastPrice) || 0,
    prevPrice24h: Number(item.prevPrice24h) || 0,
    price24hPcnt: (Number(item.price24hPcnt) || 0) * 100,
    highPrice24h: Number(item.highPrice24h) || 0,
    lowPrice24h: Number(item.lowPrice24h) || 0,
    turnover24h: Number(item.turnover24h) || 0,
    volume24h: Number(item.volume24h) || 0,
    fundingRate: category === 'spot' ? 0 : (Number(item.fundingRate) || 0) * 100,
    nextFundingTime: Number(item.nextFundingTime) || 0,
    openInterest: category === 'spot' ? 0 : Number(item.openInterest) || 0,
    openInterestValue: category === 'spot' ? 0 : Number(item.openInterestValue) || 0,
    markPrice: Number(item.markPrice) || Number(item.lastPrice) || 0,
    indexPrice: Number(item.indexPrice) || Number(item.lastPrice) || 0,
    bid1Price: Number(item.bid1Price) || 0,
    ask1Price: Number(item.ask1Price) || 0,
  };
}

const tickersResponseCache = new Map<string, { ts: number; payload: any }>();

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '1mb' }));

  // 1. Bybit Public Tickers (ALL Linear, Spot, and Inverse coins enriched with Bybit taxonomy)
  app.get('/api/bybit/tickers', async (req, res) => {
    try {
      const requestedCategory = String(req.query.category || 'all').toLowerCase();
      const cacheKey =
        requestedCategory === 'linear' ||
        requestedCategory === 'spot' ||
        requestedCategory === 'inverse'
          ? requestedCategory
          : 'all';

      const cached = tickersResponseCache.get(cacheKey);
      if (cached && Date.now() - cached.ts < 400) {
        return res.json(cached.payload);
      }

      const categories: ('linear' | 'spot' | 'inverse')[] =
        cacheKey === 'linear' || cacheKey === 'spot' || cacheKey === 'inverse'
          ? [cacheKey]
          : ['linear', 'spot', 'inverse'];

      const [metaMap, ...settled] = await Promise.all([
        getInstrumentMetaMap(),
        ...categories.map(async (cat) => {
          const result = await fetchBybitPublic(`/v5/market/tickers?category=${cat}`);
          const list = Array.isArray(result?.list) ? result.list : [];
          return { cat, list };
        }),
      ]);

      const allTickers: any[] = [];
      const counts = { linear: 0, spot: 0, inverse: 0 };

      for (const entry of settled) {
        if (entry && Array.isArray(entry.list)) {
          const mapped = entry.list
            .filter((item: any) => typeof item.symbol === 'string' && item.symbol.length > 0)
            .map((item: any) => mapTickerItem(item, entry.cat, metaMap));
          counts[entry.cat] = mapped.length;
          allTickers.push(...mapped);
        }
      }

      if (allTickers.length === 0) {
        throw new Error('Gagal mengambil daftar koin dari API publik Bybit');
      }

      allTickers.sort((a, b) => b.turnover24h - a.turnover24h);

      const payload = {
        ok: true,
        total: allTickers.length,
        counts,
        tickers: allTickers,
      };
      tickersResponseCache.set(cacheKey, { ts: Date.now(), payload });
      res.json(payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Bybit tickers error';
      res.status(502).json({ ok: false, error: message });
    }
  });

  // 1b. Bybit Public Options Tickers (BTC, ETH, SOL)
  app.get('/api/bybit/options', async (_req, res) => {
    try {
      const baseCoins = ['BTC', 'ETH', 'SOL'];
      const settled = await Promise.allSettled(
        baseCoins.map(async (base) => {
          const result = await fetchBybitPublic(
            `/v5/market/tickers?category=option&baseCoin=${base}`
          );
          const list = Array.isArray(result?.list) ? result.list : [];
          return list.map((item: any) => ({
            symbol: String(item.symbol || ''),
            category: 'option' as const,
            baseCoin: base,
            quoteCoin: 'USDT',
            marketClass: 'crypto' as const,
            productType: 'options' as const,
            symbolType: '',
            contractType: 'Option',
            launchTime: 0,
            deliveryTime: 0,
            isPreListing: false,
            isMeme: false,
            lastPrice: Number(item.lastPrice) || Number(item.markPrice) || 0,
            prevPrice24h: 0,
            price24hPcnt: (Number(item.change24h) || 0) * 100,
            highPrice24h: Number(item.highPrice24h) || 0,
            lowPrice24h: Number(item.lowPrice24h) || 0,
            turnover24h: Number(item.turnover24h) || 0,
            volume24h: Number(item.volume24h) || 0,
            fundingRate: 0,
            nextFundingTime: 0,
            openInterest: Number(item.openInterest) || 0,
            openInterestValue:
              (Number(item.openInterest) || 0) * (Number(item.underlyingPrice) || 0),
            markPrice: Number(item.markPrice) || 0,
            indexPrice: Number(item.indexPrice) || 0,
            bid1Price: Number(item.bid1Price) || 0,
            ask1Price: Number(item.ask1Price) || 0,
            markIv: (Number(item.markIv) || 0) * 100,
            delta: Number(item.delta) || 0,
            underlyingPrice: Number(item.underlyingPrice) || 0,
          }));
        })
      );

      const options: any[] = [];
      for (const s of settled) {
        if (s.status === 'fulfilled') options.push(...s.value);
      }
      options.sort((a, b) => b.turnover24h - a.turnover24h || b.openInterest - a.openInterest);

      res.json({ ok: true, total: options.length, options });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Bybit options error';
      res.status(502).json({ ok: false, error: message });
    }
  });

  // 2. Bybit Public Kline / Candlestick History
  app.get('/api/bybit/kline', async (req, res) => {
    try {
      let symbol = sanitizeSymbol(req.query.symbol);
      let category = sanitizeCategory(req.query.category);
      const interval = sanitizeInterval(req.query.interval);
      const limit = Math.min(Math.max(Number(req.query.limit) || 250, 20), 500);

      // Bybit v5 does not expose kline for option contracts -> show underlying perpetual chart
      if (category === 'option') {
        const base = symbol.split('-')[0] || 'BTC';
        symbol = `${base}USDT`;
        category = 'linear';
      }

      const result = await fetchBybitPublic(
        `/v5/market/kline?category=${category}&symbol=${symbol}&interval=${interval}&limit=${limit}`
      );
      const rawList = Array.isArray(result?.list) ? result.list : [];

      // Bybit returns newest first -> reverse to ascending chronological order
      const candles = rawList
        .map((row: string[]) => ({
          time: Math.floor(Number(row[0]) / 1000),
          open: Number(row[1]),
          high: Number(row[2]),
          low: Number(row[3]),
          close: Number(row[4]),
          volume: Number(row[5]),
          turnover: Number(row[6]),
        }))
        .reverse();

      res.json({ ok: true, symbol, category, interval, candles });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Bybit kline error';
      res.status(502).json({ ok: false, error: message });
    }
  });

  // 3. Bybit Public Orderbook Snapshot
  app.get('/api/bybit/orderbook', async (req, res) => {
    try {
      const symbol = sanitizeSymbol(req.query.symbol);
      const category = sanitizeCategory(req.query.category);
      const limit = Math.min(Math.max(Number(req.query.limit) || 25, 1), 50);

      const result = await fetchBybitPublic(
        `/v5/market/orderbook?category=${category}&symbol=${symbol}&limit=${limit}`
      );

      const rawBids: [string, string][] = Array.isArray(result?.b) ? result.b : [];
      const rawAsks: [string, string][] = Array.isArray(result?.a) ? result.a : [];

      res.json({
        ok: true,
        symbol,
        category,
        bids: rawBids.map(([p, s]) => ({ price: Number(p), size: Number(s) })),
        asks: rawAsks.map(([p, s]) => ({ price: Number(p), size: Number(s) })),
        ts: Number(result?.ts) || Date.now(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Bybit orderbook error';
      res.status(502).json({ ok: false, error: message });
    }
  });

  // 4. Bybit Public Recent Trades
  app.get('/api/bybit/trades', async (req, res) => {
    try {
      const symbol = sanitizeSymbol(req.query.symbol);
      const category = sanitizeCategory(req.query.category);
      const limit = Math.min(Math.max(Number(req.query.limit) || 40, 1), 60);

      const result = await fetchBybitPublic(
        `/v5/market/recent-trade?category=${category}&symbol=${symbol}&limit=${limit}`
      );

      const rawList = Array.isArray(result?.list) ? result.list : [];
      const trades = rawList.map((t: any) => ({
        id: String(t.execId || `${t.time}-${t.price}-${Math.random()}`),
        time: Number(t.time) || Date.now(),
        price: Number(t.price) || 0,
        size: Number(t.size) || 0,
        side: t.side === 'Buy' ? 'Buy' : 'Sell',
        isBlockTrade: Boolean(t.isBlockTrade),
      }));

      res.json({ ok: true, symbol, category, trades });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Bybit trades error';
      res.status(502).json({ ok: false, error: message });
    }
  });

  // 5. Bybit Public Instruments Spec (tickSize, qtyStep, maxLeverage)
  app.get('/api/bybit/instruments', async (req, res) => {
    try {
      const symbol = sanitizeSymbol(req.query.symbol);
      const category = sanitizeCategory(req.query.category);
      const result = await fetchBybitPublic(
        `/v5/market/instruments-info?category=${category}&symbol=${symbol}`
      );
      const info = Array.isArray(result?.list) ? result.list[0] : null;
      if (!info) {
        return res.status(404).json({ ok: false, error: `Instrument ${symbol} (${category}) not found` });
      }

      const qtyStep =
        Number(info.lotSizeFilter?.qtyStep) ||
        Number(info.lotSizeFilter?.basePrecision) ||
        0.001;
      const maxLeverage =
        category === 'spot' || category === 'option'
          ? 1
          : Number(info.leverageFilter?.maxLeverage) || 50;

      res.json({
        ok: true,
        spec: {
          symbol: info.symbol,
          category,
          baseCoin: info.baseCoin,
          quoteCoin: info.quoteCoin,
          tickSize: Number(info.priceFilter?.tickSize) || 0.01,
          qtyStep,
          minOrderQty: Number(info.lotSizeFilter?.minOrderQty) || qtyStep,
          maxLeverage,
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Bybit instrument error';
      res.status(502).json({ ok: false, error: message });
    }
  });

  // 5b. Multi-Timeframe Summary (15m, 1h, 4h) for MTF trend alignment
  app.get('/api/bybit/mtf', async (req, res) => {
    try {
      let symbol = sanitizeSymbol(req.query.symbol);
      let category = sanitizeCategory(req.query.category);
      if (category === 'option') {
        const base = symbol.split('-')[0] || 'BTC';
        symbol = `${base}USDT`;
        category = 'linear';
      }
      const targets: { interval: '15' | '60' | '240'; label: string }[] = [
        { interval: '15', label: '15m' },
        { interval: '60', label: '1j' },
        { interval: '240', label: '4j' },
      ];

      const settled = await Promise.allSettled(
        targets.map(async (t) => {
          const result = await fetchBybitPublic(
            `/v5/market/kline?category=${category}&symbol=${symbol}&interval=${t.interval}&limit=120`
          );
          const rawList = Array.isArray(result?.list) ? result.list : [];
          const candles = rawList
            .map((row: string[]) => ({
              time: Math.floor(Number(row[0]) / 1000),
              open: Number(row[1]),
              high: Number(row[2]),
              low: Number(row[3]),
              close: Number(row[4]),
              volume: Number(row[5]),
            }))
            .reverse();

          const snap = computeIndicatorSnapshot(candles);
          const lastClose = candles.length > 0 ? candles[candles.length - 1].close : 0;

          let trend: 'BULLISH' | 'BEARISH' | 'SIDEWAYS' = 'SIDEWAYS';
          if (snap.ema20 !== null && snap.ema50 !== null && lastClose > 0) {
            if (lastClose > snap.ema20 && snap.ema20 > snap.ema50) trend = 'BULLISH';
            else if (lastClose < snap.ema20 && snap.ema20 < snap.ema50) trend = 'BEARISH';
          }

          return {
            interval: t.interval,
            label: t.label,
            trend,
            rsi14: snap.rsi14,
            macdHistogram: snap.macdHistogram,
            ema20: snap.ema20,
            ema50: snap.ema50,
            lastClose,
          };
        })
      );

      const timeframes = settled
        .filter((r): r is PromiseFulfilledResult<any> => r.status === 'fulfilled')
        .map((r) => r.value);

      res.json({ ok: true, symbol, category, timeframes });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Bybit MTF error';
      res.status(502).json({ ok: false, error: message });
    }
  });

  // 6. Gemini AI Automated Market Trend & Risk Strategy Analysis
  app.post('/api/ai/analyze', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({
          ok: false,
          error: 'GEMINI_API_KEY belum dikonfigurasi di server Secrets.',
        });
      }

      const {
        symbol,
        category,
        interval,
        triggerReason,
        currentPrice,
        ticker24h,
        indicators,
        orderbookSummary,
        takerFlowSummary,
        recentCandles,
        mtfSummaries,
        maxLeverage,
      } = req.body ?? {};

      if (!symbol || !currentPrice || !Array.isArray(recentCandles) || recentCandles.length < 10) {
        return res.status(400).json({
          ok: false,
          error: 'Data market WebSocket belum cukup untuk analisis AI.',
        });
      }

      const compactCandles = recentCandles.slice(-30).map((c: any) => ({
        t: c.time,
        o: Number(c.open),
        h: Number(c.high),
        l: Number(c.low),
        c: Number(c.close),
        v: Number(Number(c.volume).toFixed(2)),
      }));

      const marketCat = sanitizeCategory(category);
      const prompt = `
Analisis data market real-time Bybit (${marketCat.toUpperCase()}) untuk pair ${symbol} (Timeframe: ${interval}) yang dikirim dari WebSocket live.

DATA MARKET LIVE:
- Harga Sekarang: ${currentPrice}
- Perubahan 24j: ${ticker24h?.price24hPcnt?.toFixed(2) ?? 0}%
- High 24j / Low 24j: ${ticker24h?.highPrice24h ?? 0} / ${ticker24h?.lowPrice24h ?? 0}
- Funding Rate: ${ticker24h?.fundingRate?.toFixed(4) ?? 0}%
- Open Interest Value: ${ticker24h?.openInterestValue ?? 0} USDT
- Max Leverage Kontrak: ${maxLeverage ?? 50}x

INDIKATOR TEKNIKAL REAL-TIME:
- EMA 20: ${indicators?.ema20 ?? 'N/A'}
- EMA 50: ${indicators?.ema50 ?? 'N/A'}
- EMA 200: ${indicators?.ema200 ?? 'N/A'}
- Alignment EMA: ${indicators?.emaAlignment ?? 'MIXED'}
- RSI (14): ${indicators?.rsi14?.toFixed(2) ?? 'N/A'}
- MACD Line / Signal / Hist: ${indicators?.macdLine?.toFixed(4) ?? 'N/A'} / ${indicators?.macdSignal?.toFixed(4) ?? 'N/A'} / ${indicators?.macdHistogram?.toFixed(4) ?? 'N/A'}
- ATR (14): ${indicators?.atr14 ?? 'N/A'} (${indicators?.atrPct?.toFixed(2) ?? 'N/A'}% dari harga)
- Bollinger Bands (Upper / Mid / Lower): ${indicators?.bbUpper ?? 'N/A'} / ${indicators?.bbMiddle ?? 'N/A'} / ${indicators?.bbLower ?? 'N/A'}
- Swing Support Terdekat: ${indicators?.nearestSupport ?? 'N/A'}
- Swing Resistance Terdekat: ${indicators?.nearestResistance ?? 'N/A'}

MIKROSTRUKTUR WEBSOCKET (ORDERBOOK & TAKER FLOW):
- Orderbook Spread: ${orderbookSummary?.spreadPct?.toFixed(4) ?? 0}%
- Orderbook Imbalance: ${orderbookSummary?.imbalancePct?.toFixed(1) ?? 0}% (positif = dominan Bid beli, negatif = dominan Ask jual)
- Aggressive Taker Flow (trade terbaru): Buy ${takerFlowSummary?.buyPct?.toFixed(1) ?? 50}% vs Sell ${takerFlowSummary?.sellPct?.toFixed(1) ?? 50}%

KONFIRMASI MULTI-TIMEFRAME (MTF):
${Array.isArray(mtfSummaries) && mtfSummaries.length > 0 ? mtfSummaries.map((m: any) => `- ${m.label}: Tren ${m.trend}, RSI(14)=${m.rsi14?.toFixed(1) ?? 'N/A'}, MACD Hist=${m.macdHistogram?.toFixed(4) ?? 'N/A'}`).join('\n') : '- Data MTF belum tersedia'}

30 CANDLE TERAKHIR (OHLCV kronologis):
${JSON.stringify(compactCandles)}

INSTRUKSI WAJIB ANALISIS & MANAJEMEN RISIKO:
1. Tentukan tren utama (BULLISH, BEARISH, atau SIDEWAYS) berdasarkan struktur candle, posisi harga terhadap EMA 20/50/200, RSI, MACD, dan aliran orderbook/taker.
2. Tentukan aksi terbaik: LONG, SHORT, atau WAIT (pilih WAIT jika kondisi choppy/terlalu berisiko atau Risk:Reward tidak layak < 1.5).
3. Berikan level harga realistis dan presisi sesuai skala harga ${currentPrice}:
   - entryPrice, entryZoneLow, entryZoneHigh
   - stopLoss (wajib logis di luar swing structure / berbasis ATR 1.2x-2x agar tidak mudah kena noise)
   - takeProfit1, takeProfit2, takeProfit3 (bertingkat, dengan TP1 minimal 1.2x jarak SL, TP2 2x-2.5x, TP3 3x+)
   - Jika LONG: pastikan stopLoss < entryPrice < takeProfit1 < takeProfit2 < takeProfit3.
   - Jika SHORT: pastikan takeProfit3 < takeProfit2 < takeProfit1 < entryPrice < stopLoss.
   - Jika WAIT: tetap berikan level breakout/pullback konfirmasi yang valid untuk rencana trading (dengan SL & TP yang konsisten terhadap arah setup tersebut).
4. Hitung riskRewardRatio berdasarkan TP2 dibanding jarak SL dari entryPrice.
5. Berikan recommendedLeverage konservatif (antara 2x sampai 15x sesuai volatilitas ATR%, jangan pernah berlebihan) dan recommendedRiskPercent (0.5% - 2.5% modal).
6. Tulis seluruh penjelasan (marketStructure, setupName, trailingStopRule, invalidationCondition, summary, keyFactors, riskWarnings) dalam Bahasa Indonesia yang ringkas, tajam, dan profesional.
`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'Anda adalah analis kuantitatif dan ahli strategi derivatif kripto profesional untuk pasar Bybit Perpetual. Tugas Anda menganalisis data WebSocket real-time secara objektif, memberikan strategi dengan disiplin manajemen risiko ketat, level TP/SL berbasis struktur pasar & ATR, dan tidak pernah mendorong over-leverage.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              trend: {
                type: Type.STRING,
                description: 'BULLISH, BEARISH, atau SIDEWAYS',
              },
              marketStructure: {
                type: Type.STRING,
                description: 'Deskripsi singkat struktur market saat ini dalam Bahasa Indonesia',
              },
              action: {
                type: Type.STRING,
                description: 'LONG, SHORT, atau WAIT',
              },
              confidence: {
                type: Type.NUMBER,
                description: 'Tingkat keyakinan setup dari 0 hingga 100',
              },
              setupName: {
                type: Type.STRING,
                description: 'Nama strategi teknikal (misal: Pullback EMA 20 + Konfirmasi Orderflow)',
              },
              entryPrice: { type: Type.NUMBER },
              entryZoneLow: { type: Type.NUMBER },
              entryZoneHigh: { type: Type.NUMBER },
              stopLoss: { type: Type.NUMBER },
              takeProfit1: { type: Type.NUMBER },
              takeProfit2: { type: Type.NUMBER },
              takeProfit3: { type: Type.NUMBER },
              riskRewardRatio: { type: Type.NUMBER },
              recommendedLeverage: { type: Type.NUMBER },
              recommendedRiskPercent: { type: Type.NUMBER },
              trailingStopRule: {
                type: Type.STRING,
                description: 'Aturan trailing stop atau geser SL ke BEP setelah TP1 tercapai',
              },
              invalidationCondition: {
                type: Type.STRING,
                description: 'Kondisi spesifik kapan skenario analisis dinyatakan batal',
              },
              summary: {
                type: Type.STRING,
                description: 'Ringkasan tesis strategi 2-3 kalimat dalam Bahasa Indonesia',
              },
              keyFactors: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '3 sampai 4 faktor kunci dari indikator dan orderbook live',
              },
              riskWarnings: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '1 sampai 2 peringatan risiko penting',
              },
            },
            required: [
              'trend',
              'marketStructure',
              'action',
              'confidence',
              'setupName',
              'entryPrice',
              'entryZoneLow',
              'entryZoneHigh',
              'stopLoss',
              'takeProfit1',
              'takeProfit2',
              'takeProfit3',
              'riskRewardRatio',
              'recommendedLeverage',
              'recommendedRiskPercent',
              'trailingStopRule',
              'invalidationCondition',
              'summary',
              'keyFactors',
              'riskWarnings',
            ],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);

      const normalizedTrend =
        parsed.trend === 'BULLISH' || parsed.trend === 'BEARISH' || parsed.trend === 'SIDEWAYS'
          ? parsed.trend
          : 'SIDEWAYS';
      const normalizedAction =
        parsed.action === 'LONG' || parsed.action === 'SHORT' || parsed.action === 'WAIT'
          ? parsed.action
          : 'WAIT';

      res.json({
        ok: true,
        strategy: {
          symbol,
          category: marketCat,
          interval,
          generatedAt: Date.now(),
          triggerReason: triggerReason || 'MANUAL',
          ...parsed,
          trend: normalizedTrend,
          action: normalizedAction,
          confidence: Math.min(100, Math.max(0, Math.round(Number(parsed.confidence) || 50))),
          recommendedLeverage:
            marketCat === 'spot'
              ? 1
              : Math.min(
                  Number(maxLeverage) || 50,
                  Math.max(1, Math.round(Number(parsed.recommendedLeverage) || 5))
                ),
          recommendedRiskPercent: Math.min(
            5,
            Math.max(0.25, Number(parsed.recommendedRiskPercent) || 1)
          ),
        },
      });
    } catch (err: any) {
      const msg = err?.message || 'Gagal menjalankan analisis AI Gemini';
      const status = err?.status || 500;
      res.status(status >= 400 && status < 600 ? status : 500).json({
        ok: false,
        error: msg,
      });
    }
  });

  // 7. Gemini AI Multi-Coin Market Screener Scanner
  app.post('/api/ai/screener', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({
          ok: false,
          error: 'GEMINI_API_KEY belum dikonfigurasi di server Secrets.',
        });
      }

      const { candidates } = req.body ?? {};
      if (!Array.isArray(candidates) || candidates.length === 0) {
        return res.status(400).json({
          ok: false,
          error: 'Daftar kandidat pasar Bybit kosong.',
        });
      }

      const compactCandidates = candidates.slice(0, 18).map((c: any) => ({
        symbol: c.symbol,
        category: c.category,
        lastPrice: c.lastPrice,
        change24hPct: Number(c.price24hPcnt?.toFixed(2) ?? 0),
        turnover24hUsd: Math.round(c.turnover24h || 0),
        fundingRatePct: Number(c.fundingRate?.toFixed(4) ?? 0),
        distFromHigh24hPct: Number(c.distFromHighPct?.toFixed(2) ?? 0),
        distFromLow24hPct: Number(c.distFromLowPct?.toFixed(2) ?? 0),
        tag: c.signalTag,
      }));

      const prompt = `
Anda adalah AI Market Screener untuk seluruh pasar Bybit (Futures Linear, Spot, Inverse).
Berikut adalah kandidat koin paling aktif dan anomali teknikal real-time saat ini:
${JSON.stringify(compactCandidates)}

Pilih 5 peluang trading paling menarik saat ini (kombinasi momentum breakout, pantulan support 24j, dan potensi squeeze dari funding rate ekstrem dengan likuiditas sehat).
Untuk setiap pilihan, sebutkan arah (LONG, SHORT, atau PANTAU), katalis singkat, dan alasan teknikal dalam Bahasa Indonesia yang padat.
`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              marketRegimeNote: {
                type: Type.STRING,
                description: 'Ringkasan kondisi pasar kripto saat ini dalam 1-2 kalimat Bahasa Indonesia',
              },
              picks: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    symbol: { type: Type.STRING },
                    category: { type: Type.STRING },
                    direction: { type: Type.STRING, description: 'LONG, SHORT, atau PANTAU' },
                    catalyst: { type: Type.STRING, description: 'Label katalis singkat (misal: Breakout High 24j)' },
                    reason: { type: Type.STRING, description: 'Alasan ringkas Bahasa Indonesia' },
                  },
                  required: ['symbol', 'category', 'direction', 'catalyst', 'reason'],
                },
              },
            },
            required: ['marketRegimeNote', 'picks'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      const picks = (Array.isArray(parsed.picks) ? parsed.picks : []).map((p: any) => {
        const matched = candidates.find(
          (c: any) =>
            c.symbol === p.symbol &&
            (c.category === p.category || !p.category)
        );
        return {
          symbol: String(p.symbol || ''),
          category: sanitizeCategory(p.category || matched?.category || 'linear'),
          direction:
            p.direction === 'LONG' || p.direction === 'SHORT' || p.direction === 'PANTAU'
              ? p.direction
              : 'PANTAU',
          catalyst: String(p.catalyst || ''),
          reason: String(p.reason || ''),
          lastPrice: matched?.lastPrice || 0,
          price24hPcnt: matched?.price24hPcnt || 0,
        };
      });

      res.json({
        ok: true,
        marketRegimeNote: parsed.marketRegimeNote || '',
        picks,
      });
    } catch (err: any) {
      res.status(500).json({
        ok: false,
        error: err?.message || 'Gagal menjalankan AI Screener',
      });
    }
  });

  // Mount Vite middleware in development, static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Bybit Pulse server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();

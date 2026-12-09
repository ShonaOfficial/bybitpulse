import type {
  AIScreenerPick,
  AIStrategyRecommendation,
  BybitCategory,
  BybitInterval,
  IndicatorSnapshot,
  MtfTimeframeSummary,
} from '../types/trading';

export function buildLocalStrategyFallback(params: {
  symbol: string;
  category: BybitCategory;
  interval: BybitInterval;
  triggerReason: AIStrategyRecommendation['triggerReason'];
  currentPrice: number;
  indicators: IndicatorSnapshot;
  orderbookSummary: { spreadPct: number; imbalancePct: number };
  takerFlowSummary: { buyPct: number; sellPct: number };
  mtfSummaries: MtfTimeframeSummary[];
  maxLeverage: number;
}): AIStrategyRecommendation {
  const {
    symbol,
    category,
    interval,
    triggerReason,
    currentPrice,
    indicators,
    orderbookSummary,
    takerFlowSummary,
    mtfSummaries,
    maxLeverage,
  } = params;

  const atr =
    indicators.atr14 && indicators.atr14 > 0
      ? indicators.atr14
      : currentPrice * 0.012;

  let score = 0;
  if (indicators.emaAlignment === 'BULLISH_STACK') score += 2;
  else if (indicators.emaAlignment === 'BEARISH_STACK') score -= 2;

  if (indicators.ema20 && indicators.ema50) {
    if (currentPrice > indicators.ema20 && indicators.ema20 > indicators.ema50) score += 1;
    else if (currentPrice < indicators.ema20 && indicators.ema20 < indicators.ema50) score -= 1;
  }

  if (indicators.macdHistogram !== null) {
    score += indicators.macdHistogram > 0 ? 1 : -1;
  }

  if (indicators.rsi14 !== null) {
    if (indicators.rsi14 >= 53 && indicators.rsi14 <= 72) score += 1;
    else if (indicators.rsi14 <= 47 && indicators.rsi14 >= 28) score -= 1;
  }

  for (const tf of mtfSummaries) {
    if (tf.trend === 'BULLISH') score += 0.7;
    else if (tf.trend === 'BEARISH') score -= 0.7;
  }

  if (orderbookSummary.imbalancePct > 10) score += 0.5;
  else if (orderbookSummary.imbalancePct < -10) score -= 0.5;

  if (takerFlowSummary.buyPct > 56) score += 0.5;
  else if (takerFlowSummary.sellPct > 56) score -= 0.5;

  let action: 'LONG' | 'SHORT' | 'WAIT' = 'WAIT';
  let trend: 'BULLISH' | 'BEARISH' | 'SIDEWAYS' = 'SIDEWAYS';
  if (score >= 1.5) {
    action = 'LONG';
    trend = 'BULLISH';
  } else if (score <= -1.5) {
    if (category === 'spot') {
      action = 'WAIT';
      trend = 'BEARISH';
    } else {
      action = 'SHORT';
      trend = 'BEARISH';
    }
  }

  const entryPrice = currentPrice;
  const entryZoneLow = entryPrice - atr * 0.25;
  const entryZoneHigh = entryPrice + atr * 0.25;

  let stopLoss: number;
  let takeProfit1: number;
  let takeProfit2: number;
  let takeProfit3: number;

  if (action === 'SHORT') {
    const structSl =
      indicators.nearestResistance && indicators.nearestResistance > entryPrice
        ? Math.min(indicators.nearestResistance + atr * 0.35, entryPrice + atr * 2.2)
        : entryPrice + atr * 1.5;
    stopLoss = Math.max(structSl, entryPrice + atr * 0.9);
    const riskDist = stopLoss - entryPrice;
    takeProfit1 = Math.max(0, entryPrice - riskDist * 1.5);
    takeProfit2 = Math.max(0, entryPrice - riskDist * 2.5);
    takeProfit3 = Math.max(0, entryPrice - riskDist * 4.0);
  } else {
    const structSl =
      indicators.nearestSupport && indicators.nearestSupport < entryPrice
        ? Math.max(indicators.nearestSupport - atr * 0.35, entryPrice - atr * 2.2)
        : entryPrice - atr * 1.5;
    stopLoss = Math.min(structSl, entryPrice - atr * 0.9);
    const riskDist = Math.max(entryPrice - stopLoss, atr * 0.8);
    takeProfit1 = entryPrice + riskDist * 1.5;
    takeProfit2 = entryPrice + riskDist * 2.5;
    takeProfit3 = entryPrice + riskDist * 4.0;
  }

  const riskDist = Math.abs(entryPrice - stopLoss) || atr;
  const rr = Math.abs(takeProfit2 - entryPrice) / riskDist;
  const confidence = Math.min(90, Math.max(48, Math.round(52 + Math.abs(score) * 7)));
  const recLev =
    category === 'spot' || category === 'option'
      ? 1
      : Math.min(maxLeverage, indicators.atrPct && indicators.atrPct > 2.5 ? 5 : 10);

  return {
    symbol,
    category,
    interval,
    generatedAt: Date.now(),
    triggerReason,
    trend,
    marketStructure:
      trend === 'BULLISH'
        ? 'Struktur higher-low aktif dengan harga bergerak di atas rata-rata dinamis EMA.'
        : trend === 'BEARISH'
          ? 'Tekanan lower-high dominan dengan momentum penjual pada orderbook & EMA.'
          : 'Konsolidasi sempit di antara level support dan resistance intraday.',
    action,
    confidence,
    setupName:
      action === 'LONG'
        ? 'Trend Continuation & Liquidity Push'
        : action === 'SHORT'
          ? 'Bearish Breakdown & Supply Rejection'
          : 'Sideways Range — Tunggu Breakout Valid',
    entryPrice,
    entryZoneLow,
    entryZoneHigh,
    stopLoss,
    takeProfit1,
    takeProfit2,
    takeProfit3,
    riskRewardRatio: Number(rr.toFixed(2)),
    recommendedLeverage: recLev,
    recommendedRiskPercent: 1.5,
    trailingStopRule:
      'Geser Stop Loss ke harga Entry (Breakeven) saat TP1 tercapai, lalu ikuti EMA 20 hingga TP2/TP3.',
    invalidationCondition:
      action === 'SHORT'
        ? 'Batal jika candle 15m close kuat di atas resistance terdekat atau Stop Loss.'
        : 'Batal jika candle 15m close menembus ke bawah support utama atau Stop Loss.',
    summary: `Analisis kuantitatif real-time (${symbol} ${interval}) menunjukkan bias ${trend} dengan RSI(14) di ${indicators.rsi14?.toFixed(1) ?? '—'} dan keseimbangan orderbook ${orderbookSummary.imbalancePct.toFixed(0)}%. Target TP1–TP3 dan SL telah dikalibrasi berbasis volatilitas ATR(14).`,
    keyFactors: [
      `Susunan EMA: ${indicators.emaAlignment.replace('_', ' ')}`,
      `RSI(14): ${indicators.rsi14?.toFixed(1) ?? '—'} · ATR%: ${indicators.atrPct?.toFixed(2) ?? '—'}%`,
      `Aliran Taker Live: Buy ${takerFlowSummary.buyPct.toFixed(0)}% vs Sell ${takerFlowSummary.sellPct.toFixed(0)}%`,
    ],
    riskWarnings: [
      'Gunakan batas risiko maksimal 1%–2% ekuitas per transaksi dan jangan geser SL menjauh dari entry.',
      ...(orderbookSummary.spreadPct > 0.12
        ? ['Spread orderbook relatif lebar, utamakan limit order pada zona entry.']
        : []),
    ],
  };
}

export function buildLocalScreenerFallback(candidates: any[]): {
  marketRegimeNote: string;
  picks: AIScreenerPick[];
} {
  const picks: AIScreenerPick[] = (candidates || []).slice(0, 5).map((c) => {
    const dir: AIScreenerPick['direction'] =
      c.price24hPcnt > 2 ? 'LONG' : c.price24hPcnt < -2 ? 'SHORT' : 'PANTAU';
    return {
      symbol: String(c.symbol || ''),
      category: c.category || 'linear',
      direction: dir,
      catalyst: String(c.signalTag || 'Momentum Aktif'),
      reason: `Perubahan 24j ${Number(c.price24hPcnt || 0).toFixed(2)}% dengan perputaran likuiditas tinggi dan funding ${Number(c.fundingRate || 0).toFixed(4)}%.`,
      lastPrice: Number(c.lastPrice) || 0,
      price24hPcnt: Number(c.price24hPcnt) || 0,
    };
  });

  return {
    marketRegimeNote:
      'Pemindaian momentum & likuiditas langsung dari seluruh instrumen Bybit real-time.',
    picks,
  };
}

export type BybitCategory = 'linear' | 'spot' | 'inverse' | 'option';

export type MarketClass = 'crypto' | 'tradfi';

export type MarketProductType = 'spot' | 'perpetual' | 'expiry' | 'options' | 'premarket';

export type BybitInterval = '1' | '5' | '15' | '60' | '240' | 'D';

export interface Candle {
  time: number; // unix seconds for lightweight-charts
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  turnover?: number;
}

export interface TickerInfo {
  symbol: string;
  category: BybitCategory;
  baseCoin: string;
  quoteCoin: string;
  marketClass: MarketClass;
  productType: MarketProductType;
  symbolType: string;
  contractType: string;
  launchTime: number;
  deliveryTime: number;
  isPreListing: boolean;
  isMeme: boolean;
  tags?: string[];
  fullName?: string;
  tickSize?: number;
  lastPrice: number;
  prevPrice24h: number;
  price24hPcnt: number;
  highPrice24h: number;
  lowPrice24h: number;
  turnover24h: number;
  volume24h: number;
  fundingRate: number;
  nextFundingTime: number;
  openInterest: number;
  openInterestValue: number;
  markPrice: number;
  indexPrice: number;
  bid1Price: number;
  ask1Price: number;
  markIv?: number;
  delta?: number;
  underlyingPrice?: number;
}

export interface OrderbookLevel {
  price: number;
  size: number;
  total: number;
}

export interface OrderbookState {
  bids: OrderbookLevel[];
  asks: OrderbookLevel[];
  spread: number;
  spreadPct: number;
  bidDepthTotal: number;
  askDepthTotal: number;
  imbalancePct: number; // -100 (all ask) to +100 (all bid)
  updatedAt: number;
}

export interface PublicTrade {
  id: string;
  time: number;
  price: number;
  size: number;
  side: 'Buy' | 'Sell';
  isBlockTrade?: boolean;
}

export interface InstrumentSpec {
  symbol: string;
  category: BybitCategory;
  baseCoin: string;
  quoteCoin: string;
  tickSize: number;
  qtyStep: number;
  minOrderQty: number;
  maxLeverage: number;
}

export interface IndicatorSnapshot {
  ema20: number | null;
  ema50: number | null;
  ema200: number | null;
  rsi14: number | null;
  macdLine: number | null;
  macdSignal: number | null;
  macdHistogram: number | null;
  atr14: number | null;
  atrPct: number | null;
  bbUpper: number | null;
  bbMiddle: number | null;
  bbLower: number | null;
  nearestSupport: number | null;
  nearestResistance: number | null;
  emaAlignment: 'BULLISH_STACK' | 'BEARISH_STACK' | 'MIXED';
}

export interface AIStrategyRecommendation {
  symbol: string;
  category?: BybitCategory;
  interval: BybitInterval;
  generatedAt: number;
  triggerReason: 'AUTO_CANDLE_CLOSE' | 'AUTO_VOLATILITY' | 'MANUAL' | 'SYMBOL_SWITCH';
  trend: 'BULLISH' | 'BEARISH' | 'SIDEWAYS';
  marketStructure: string;
  action: 'LONG' | 'SHORT' | 'WAIT';
  confidence: number;
  setupName: string;
  entryPrice: number;
  entryZoneLow: number;
  entryZoneHigh: number;
  stopLoss: number;
  takeProfit1: number;
  takeProfit2: number;
  takeProfit3: number;
  riskRewardRatio: number;
  recommendedLeverage: number;
  recommendedRiskPercent: number;
  trailingStopRule: string;
  invalidationCondition: string;
  summary: string;
  keyFactors: string[];
  riskWarnings: string[];
}

export interface PaperPosition {
  id: string;
  symbol: string;
  category?: BybitCategory;
  side: 'LONG' | 'SHORT';
  entryPrice: number;
  stopLoss: number;
  takeProfit1: number;
  takeProfit2: number;
  takeProfit3: number;
  quantity: number;
  marginUsed: number;
  leverage: number;
  riskAmountUsdt: number;
  openedAt: number;
  status: 'OPEN' | 'TP_HIT' | 'SL_HIT' | 'CLOSED';
  closedPrice?: number;
  closedAt?: number;
  realizedPnl?: number;
  source: 'AI' | 'MANUAL';
}

export type WsConnectionStatus = 'CONNECTING' | 'CONNECTED_WS' | 'REST_FALLBACK' | 'DISCONNECTED';

export interface MtfTimeframeSummary {
  interval: BybitInterval;
  label: string;
  trend: 'BULLISH' | 'BEARISH' | 'SIDEWAYS';
  rsi14: number | null;
  macdHistogram: number | null;
  ema20: number | null;
  ema50: number | null;
  lastClose: number;
}

export interface AIScreenerPick {
  symbol: string;
  category: BybitCategory;
  direction: 'LONG' | 'SHORT' | 'PANTAU';
  catalyst: string;
  reason: string;
  lastPrice: number;
  price24hPcnt: number;
}

export interface PriceAlert {
  id: string;
  symbol: string;
  category: BybitCategory;
  condition: 'ABOVE' | 'BELOW';
  targetPrice: number;
  label: string;
  triggered: boolean;
  triggeredAt?: number;
  createdAt: number;
}

export type BacktestStrategyId = 'EMA_CROSS_RSI' | 'TREND_PULLBACK' | 'BB_MEAN_REVERSION';

export interface BacktestTrade {
  id: number;
  side: 'LONG' | 'SHORT';
  entryTime: number;
  exitTime: number;
  entryPrice: number;
  exitPrice: number;
  pnlUsdt: number;
  returnPct: number;
  exitReason: 'TP' | 'SL' | 'END';
}

export interface BacktestResult {
  strategyId: BacktestStrategyId;
  candlesTested: number;
  totalTrades: number;
  wins: number;
  losses: number;
  winRatePct: number;
  profitFactor: number;
  maxDrawdownPct: number;
  netReturnPct: number;
  finalEquityUsdt: number;
  equityCurve: { time: number; equity: number }[];
  trades: BacktestTrade[];
}

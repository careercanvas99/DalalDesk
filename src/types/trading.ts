export type Exchange = 'NSE' | 'BSE';

export type Timeframe = '1D' | '1W' | '1M' | '3M' | '6M' | '1Y';

export type TradeVerdict =
  | 'STRONG BUY'
  | 'ACCUMULATE'
  | 'HOLD / WAIT'
  | 'TRIM / SELL'
  | 'AVOID / SHORT';

export interface CandleBar {
  time: number; // Unix seconds
  dateLabel: string;
  dateTimeLabel?: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  ema20?: number | null;
  ema50?: number | null;
  ema200?: number | null;
  superTrend?: number | null;
  superTrendDir?: 'BULLISH' | 'BEARISH' | null;
  rsi14?: number | null;
}

export interface TechnicalChecklistItem {
  label: string;
  status: 'bullish' | 'bearish' | 'neutral';
  detail: string;
}

export interface TechnicalAnalysis {
  cmp: number;
  previousClose: number;
  change: number;
  changePercent: number;
  dayHigh: number;
  dayLow: number;
  fiftyTwoWeekHigh: number;
  fiftyTwoWeekLow: number;
  volume: number;
  avgVolume20: number;
  volumeRatio: number;
  ema20: number | null;
  ema50: number | null;
  ema200: number | null;
  rsi14: number | null;
  macd: {
    line: number | null;
    signal: number | null;
    histogram: number | null;
    crossover: 'BULLISH' | 'BEARISH' | 'NONE';
  };
  superTrend: {
    value: number | null;
    direction: 'BULLISH' | 'BEARISH';
  };
  atr14: number | null;
  pivots: {
    pivot: number;
    r1: number;
    r2: number;
    s1: number;
    s2: number;
  };
  swingHigh20: number;
  swingLow20: number;
  trendStage: string;
  setupType: string;
  verdict: TradeVerdict;
  bullishCount: number;
  totalRules: number;
  entryZone: {
    low: number;
    high: number;
    trigger: string;
  };
  stopLoss: {
    price: number;
    percentFromCmp: number;
    rationale: string;
  };
  targets: {
    t1: number;
    t2: number;
    t1Percent: number;
    t2Percent: number;
    riskReward: number;
  };
  checklist: TechnicalChecklistItem[];
  adx14?: number | null;
  plusDi?: number | null;
  minusDi?: number | null;
  bollingerSqueeze?: boolean;
  buySignals?: string[];
  sellSignals?: string[];
  engine?: string;
}

export interface StockAnalysisPayload {
  symbol: string; // Base ticker e.g. RELIANCE
  yahooSymbol: string; // e.g. RELIANCE.NS
  exchange: Exchange;
  name: string;
  sector: string;
  currency: string;
  marketState: string;
  timeframe: Timeframe;
  lastUpdated: string;
  candles: CandleBar[];
  technicals: TechnicalAnalysis;
}

export interface IndexQuote {
  id: string;
  yahooSymbol: string;
  name: string;
  price: number;
  change: number;
  changePercent: number;
  high: number;
  low: number;
  previousClose: number;
}

export interface ScannerRow {
  symbol: string;
  name: string;
  sector: string;
  exchange: Exchange;
  cmp: number;
  changePercent: number;
  volumeRatio: number;
  rsi14: number | null;
  adx14: number | null;
  ema20: number | null;
  superTrendDir: 'BULLISH' | 'BEARISH';
  aboveEma50: boolean;
  aboveEma200: boolean;
  verdict: TradeVerdict;
  setupType: string;
  entryLow: number;
  entryHigh: number;
  stopLoss: number;
  target1: number;
  target2: number;
  riskReward: number;
  bullishCount: number;
  totalRules: number;
  distFrom52WHighPct: number;
  sparkline: number[];
}

export interface SearchResultItem {
  symbol: string;
  yahooSymbol: string;
  exchange: Exchange;
  name: string;
  sector?: string;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface AiStockBrief {
  symbol: string;
  exchange: Exchange;
  generatedAt: string;
  actionBias: TradeVerdict;
  conviction: 'HIGH' | 'MEDIUM' | 'LOW';
  headlineThesis: string;
  marketContext: string;
  buyTriggerPlan: string;
  sellAndExitPlan: string;
  catalysts: string[];
  keyRisks: string[];
  traderNote: string;
  sources: GroundingSource[];
}

export interface AiMarketPulse {
  generatedAt: string;
  regime: 'BULLISH EXPANSION' | 'SELECTIVE STOCK-PICKER' | 'CAUTIOUS CHOP' | 'DEFENSIVE / RISK-OFF';
  summary: string;
  fiiDiiInsight: string;
  sectorLeaders: Array<{ sector: string; bias: string; reason: string }>;
  tacticalPlaybook: string[];
  sources: GroundingSource[];
}

export interface TradePlanEntry {
  id: string;
  symbol: string;
  exchange: Exchange;
  name: string;
  side: 'LONG' | 'SHORT';
  status: 'WATCHING' | 'ACTIVE' | 'TARGET_HIT' | 'STOPPED_OUT' | 'CLOSED';
  entryPrice: number;
  stopLoss: number;
  target1: number;
  target2: number;
  exitPrice?: number;
  quantity: number;
  setupType: string;
  notes: string;
  createdAt: string;
  closedAt?: string;
}

export type HighBreakoutSignal =
  | 'BREAKOUT BUY'
  | 'MOMENTUM BUY'
  | 'PULLBACK WATCH'
  | 'EXTENDED / WAIT';

export interface FiftyTwoWeekHighRow {
  rank: number;
  symbol: string;
  companyName: string;
  series: string;
  ltp: number;
  prevClose: number;
  change: number;
  pChange: number;
  new52WHigh: number;
  prev52WHigh: number;
  prevHighDate: string;
  pctBelowHigh: number;
  pctAbove52WLow: number;
  isFreshBreakout: boolean;
  signal: HighBreakoutSignal;
  buyZoneLow: number;
  buyZoneHigh: number;
  stopLossRef: number;
}

export interface FiftyTwoWeekHighPayload {
  totalAvailable: number;
  timestamp: string;
  source: string;
  rows: FiftyTwoWeekHighRow[];
}

export interface PythonIndexTrendRow {
  id: string;
  name: string;
  cmp: number;
  changePercent: number;
  ema20: number | null;
  ema50: number | null;
  ema200: number | null;
  rsi14: number | null;
  adx14: number | null;
  superTrendDir: 'BULLISH' | 'BEARISH';
  verdict: TradeVerdict;
  trendStage: string;
}

export interface PythonTrendStockPick {
  symbol: string;
  name: string;
  sector: string;
  cmp: number;
  changePercent: number;
  rsi14: number | null;
  adx14: number | null;
  volumeRatio: number;
  superTrendDir: 'BULLISH' | 'BEARISH';
  verdict: TradeVerdict;
  setupType: string;
  entryLow: number;
  entryHigh: number;
  stopLoss: number;
  target1: number;
  riskReward: number;
  bullishCount: number;
  totalRules: number;
  reason: string;
}

export interface PythonMarketTrendPayload {
  engine: string;
  exchange: Exchange;
  generatedAt: string;
  regime: string;
  breadthBuyPct: number;
  buyCount: number;
  holdCount: number;
  sellCount: number;
  indices: PythonIndexTrendRow[];
  buyList: PythonTrendStockPick[];
  sellList: PythonTrendStockPick[];
}

export type TickwireStrategyId =
  | 'ema_crossover'
  | 'sma_swing'
  | 'rsi_pullback'
  | 'bollinger_breakout';

export interface TickwireBacktestTrade {
  entryDate: string;
  exitDate: string;
  entryPrice: number;
  exitPrice: number;
  quantity: number;
  pnl: number;
  returnPercent: number;
}

export interface TickwireEquityPoint {
  dateLabel: string;
  equity: number;
  returnPercent: number;
}

export interface TickwireStrategySummary {
  strategyId: TickwireStrategyId;
  label: string;
  totalReturnPercent: number;
  finalEquity: number;
  winRatePercent: number;
  maxDrawdownPercent: number;
  sharpe: number;
  trades: number;
  totalFees: number;
  exposurePercent: number;
}

export interface TickwireBacktestPayload {
  providerId: string;
  symbol: string;
  exchange: Exchange;
  strategyId: TickwireStrategyId;
  strategyLabel: string;
  strategyDescription: string;
  generatedAt: string;
  candleCount: number;
  dataQuality: {
    gaps: number;
    duplicates: number;
    timeframe: string;
  };
  liveSignal: {
    action: 'BUY' | 'SELL' | 'HOLD';
    reason: string;
    emaFast: number | null;
    emaSlow: number | null;
    rsi14: number | null;
    macdHistogram: number | null;
    bollingerUpper: number | null;
    bollingerMiddle: number | null;
    bollingerLower: number | null;
    atr14: number | null;
  };
  metrics: {
    initialCash: number;
    finalEquity: number;
    totalReturnPercent: number;
    maxDrawdownPercent: number;
    sharpe: number;
    winRatePercent: number;
    trades: number;
    totalFees: number;
    exposurePercent: number;
  };
  params: {
    fastPeriod: number;
    slowPeriod: number;
    rsiBuyBelow: number;
    rsiSellAbove: number;
  };
  equityCurve: TickwireEquityPoint[];
  trades: TickwireBacktestTrade[];
  strategiesComparison: TickwireStrategySummary[];
}

export interface UpstoxProfileSummary {
  userId: string;
  userName: string;
  email: string;
  exchanges: string[];
  broker?: string;
  products?: string[];
  orderTypes?: string[];
  poa?: boolean;
  ddpi?: boolean;
  isActive?: boolean;
}

export interface UpstoxStatusPayload {
  configured: boolean;
  connected: boolean;
  redirectUri: string;
  profile: UpstoxProfileSummary | null;
}

export interface UpstoxHolding {
  symbol: string;
  companyName: string;
  exchange: string;
  isin: string;
  instrumentToken?: string;
  quantity: number;
  averagePrice: number;
  lastPrice: number;
  investedValue: number;
  currentValue: number;
  pnl: number;
  pnlPercent: number;
  dayChangePercent: number;
}

export interface UpstoxPosition {
  symbol: string;
  exchange: string;
  product: string;
  instrumentToken?: string;
  quantity: number;
  buyPrice: number;
  sellPrice: number;
  lastPrice: number;
  pnl: number;
  unrealised: number;
  realised: number;
}

export interface UpstoxMtfPosition {
  symbol: string;
  exchange: string;
  instrumentToken: string;
  quantity: number;
  overnightQuantity: number;
  averagePrice: number;
  lastPrice: number;
  buyValue: number;
  pnl: number;
  unrealised: number;
  realised: number;
}

export interface UpstoxOrder {
  orderId: string;
  symbol: string;
  exchange: string;
  side: string;
  orderType: string;
  product: string;
  quantity: number;
  filledQuantity?: number;
  price: number;
  status: string;
  statusMessage?: string;
  timestamp: string;
}

export interface UpstoxDayTrade {
  tradeId: string;
  orderId: string;
  exchangeOrderId: string;
  symbol: string;
  exchange: string;
  side: string;
  product: string;
  orderType: string;
  quantity: number;
  averagePrice: number;
  exchangeTimestamp: string;
}

export interface UpstoxMarketStatus {
  exchange: string;
  status: string;
  lastUpdated: number | null;
}

export interface UpstoxPortfolioPayload {
  profile: UpstoxProfileSummary;
  funds: {
    availableMargin: number;
    usedMargin: number;
    payinAmount: number;
    notionalCash: number;
    spanMargin: number;
    exposureMargin: number;
    commodityAvailableMargin: number;
  };
  summary: {
    totalInvested: number;
    totalCurrentValue: number;
    totalHoldingsPnl: number;
    totalPositionsPnl: number;
    totalMtfPnl: number;
  };
  holdings: UpstoxHolding[];
  positions: UpstoxPosition[];
  mtfPositions: UpstoxMtfPosition[];
  orders: UpstoxOrder[];
  trades: UpstoxDayTrade[];
  marketStatus: UpstoxMarketStatus[];
  fetchedAt: string;
}

export interface UpstoxDepthLevel {
  quantity: number;
  price: number;
  orders: number;
}

export interface UpstoxQuoteDepthPayload {
  instrumentKey: string;
  symbol: string;
  exchange: Exchange;
  lastPrice: number;
  averagePrice: number;
  volume: number;
  netChange: number;
  oi: number;
  totalBuyQuantity: number;
  totalSellQuantity: number;
  ohlc: {
    open: number;
    high: number;
    low: number;
    close: number;
  };
  depth: {
    buy: UpstoxDepthLevel[];
    sell: UpstoxDepthLevel[];
  };
}

export interface UpstoxBrokeragePayload {
  instrumentKey: string;
  total: number;
  brokerage: number;
  taxes: {
    gst: number;
    stt: number;
    stampDuty: number;
  };
  otherCharges: {
    transaction: number;
    clearing: number;
    ipft: number;
    sebiTurnover: number;
  };
  dpPlanName?: string;
  dpMinExpense?: number;
}

export interface UpstoxOrderResponsePayload {
  orderId: string;
  latencyMs?: number;
  status: string;
}



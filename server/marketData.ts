import type {
  CandleBar,
  Exchange,
  FiftyTwoWeekHighPayload,
  FiftyTwoWeekHighRow,
  HighBreakoutSignal,
  IndexQuote,
  PythonMarketTrendPayload,
  ScannerRow,
  SearchResultItem,
  StockAnalysisPayload,
  TechnicalAnalysis,
  Timeframe,
} from '../src/types/trading.ts';
import { runPythonTrendEngine } from './pythonRunner.ts';

export interface CuratedStockMeta {
  symbol: string;
  bseCode: string;
  name: string;
  sector: string;
}

export const CURATED_NSE_LEADERS: CuratedStockMeta[] = [
  { symbol: 'RELIANCE', bseCode: '500325', name: 'Reliance Industries Ltd', sector: 'Energy & Telecom' },
  { symbol: 'TCS', bseCode: '532540', name: 'Tata Consultancy Services', sector: 'IT Services' },
  { symbol: 'HDFCBANK', bseCode: '500180', name: 'HDFC Bank Ltd', sector: 'Banking' },
  { symbol: 'ICICIBANK', bseCode: '532174', name: 'ICICI Bank Ltd', sector: 'Banking' },
  { symbol: 'INFY', bseCode: '500209', name: 'Infosys Ltd', sector: 'IT Services' },
  { symbol: 'BHARTIARTL', bseCode: '532454', name: 'Bharti Airtel Ltd', sector: 'Telecom' },
  { symbol: 'SBIN', bseCode: '500112', name: 'State Bank of India', sector: 'Banking' },
  { symbol: 'LT', bseCode: '500510', name: 'Larsen & Toubro Ltd', sector: 'Infrastructure' },
  { symbol: 'TRENT', bseCode: '500251', name: 'Trent Ltd', sector: 'Consumer & Retail' },
  { symbol: 'BEL', bseCode: '500049', name: 'Bharat Electronics Ltd', sector: 'Defence' },
  { symbol: 'HAL', bseCode: '541154', name: 'Hindustan Aeronautics Ltd', sector: 'Defence' },
  { symbol: 'TMPV', bseCode: '500570', name: 'Tata Motors Passenger Vehicles', sector: 'Automobiles' },
  { symbol: 'BAJFINANCE', bseCode: '500034', name: 'Bajaj Finance Ltd', sector: 'NBFC & Finance' },
  { symbol: 'SUNPHARMA', bseCode: '524715', name: 'Sun Pharmaceutical Ind', sector: 'Pharma' },
  { symbol: 'TITAN', bseCode: '500114', name: 'Titan Company Ltd', sector: 'Consumer & Retail' },
  { symbol: 'DIXON', bseCode: '540699', name: 'Dixon Technologies Ltd', sector: 'Electronics Mfg' },
  { symbol: 'PERSISTENT', bseCode: '533179', name: 'Persistent Systems Ltd', sector: 'IT Services' },
  { symbol: 'NTPC', bseCode: '532555', name: 'NTPC Ltd', sector: 'Power & Utilities' },
  { symbol: 'KOTAKBANK', bseCode: '500247', name: 'Kotak Mahindra Bank Ltd', sector: 'Banking' },
  { symbol: 'AXISBANK', bseCode: '532215', name: 'Axis Bank Ltd', sector: 'Banking' },
  { symbol: 'MARUTI', bseCode: '532500', name: 'Maruti Suzuki India Ltd', sector: 'Automobiles' },
  { symbol: 'M&M', bseCode: '500520', name: 'Mahindra & Mahindra Ltd', sector: 'Automobiles' },
  { symbol: 'TATASTEEL', bseCode: '500470', name: 'Tata Steel Ltd', sector: 'Metals & Mining' },
  { symbol: 'HINDALCO', bseCode: '500440', name: 'Hindalco Industries Ltd', sector: 'Metals & Mining' },
  { symbol: 'WIPRO', bseCode: '507685', name: 'Wipro Ltd', sector: 'IT Services' },
  { symbol: 'DRREDDY', bseCode: '500124', name: "Dr. Reddy's Laboratories", sector: 'Pharma' },
  { symbol: 'CIPLA', bseCode: '500087', name: 'Cipla Ltd', sector: 'Pharma' },
  { symbol: 'COALINDIA', bseCode: '533278', name: 'Coal India Ltd', sector: 'Energy & Mining' },
  { symbol: 'ONGC', bseCode: '500312', name: 'Oil & Natural Gas Corp', sector: 'Energy & Mining' },
  { symbol: 'POWERGRID', bseCode: '532898', name: 'Power Grid Corp of India', sector: 'Power & Utilities' },
  { symbol: 'ADANIPORTS', bseCode: '532921', name: 'Adani Ports & SEZ Ltd', sector: 'Infrastructure' },
  { symbol: 'ULTRACEMCO', bseCode: '532538', name: 'UltraTech Cement Ltd', sector: 'Infrastructure' },
];

const BENCHMARK_INDICES: Array<{
  id: string;
  exchange: Exchange;
  scripCode: string;
  name: string;
}> = [
  { id: 'NIFTY50', exchange: 'NSE', scripCode: 'NIFTY', name: 'NIFTY 50' },
  { id: 'SENSEX', exchange: 'BSE', scripCode: '1', name: 'BSE SENSEX' },
  { id: 'BANKNIFTY', exchange: 'NSE', scripCode: 'BANKNIFTY', name: 'NIFTY BANK' },
  { id: 'INDIAVIX', exchange: 'NSE', scripCode: 'INDIAVIX', name: 'INDIA VIX' },
];

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry<unknown>>();
const symbolMetaCache = new Map<
  string,
  { nseCode: string; bseCode: string | null; name: string; sector?: string }
>();

for (const s of CURATED_NSE_LEADERS) {
  symbolMetaCache.set(s.symbol, {
    nseCode: s.symbol,
    bseCode: s.bseCode,
    name: s.name,
    sector: s.sector,
  });
}

symbolMetaCache.set('TATAMOTORS', {
  nseCode: 'TMPV',
  bseCode: '500570',
  name: 'Tata Motors Passenger Vehicles',
  sector: 'Automobiles',
});

function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value as T;
}

function setCached<T>(key: string, value: T, ttlMs: number): void {
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

const MARKET_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
  Accept: 'application/json',
};

function formatDateLabel(unixSec: number, intraday: boolean): string {
  const date = new Date(unixSec * 1000);
  if (intraday) {
    return date.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }
  return date.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: '2-digit',
  });
}

function formatDateTimeIst(unixSec: number, intraday: boolean): string {
  const date = new Date(unixSec * 1000);
  if (intraday) {
    return `${date.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })} IST`;
  }
  return `${date.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })} · 15:30 IST`;
}

interface GrowwChartResponse {
  candles?: Array<[number, number, number, number, number, number | null]>;
}

interface GrowwQuoteResponse {
  ltp?: number | null;
  close?: number | null;
  open?: number | null;
  high?: number | null;
  low?: number | null;
  dayChange?: number | null;
  dayChangePerc?: number | null;
  volume?: number | null;
}

interface GrowwSearchResponse {
  content?: Array<{
    bse_scrip_code?: string | null;
    nse_scrip_code?: string | null;
    company_short_name?: string | null;
    title?: string | null;
    entity_type?: string | null;
  }>;
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 8500): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: MARKET_HEADERS, signal: controller.signal });
    const raw = await res.text();
    if (!res.ok) {
      throw new Error(`Market feed returned HTTP ${res.status}`);
    }
    try {
      return JSON.parse(raw) as T;
    } catch {
      throw new Error('Market feed returned an invalid non-JSON response');
    }
  } finally {
    clearTimeout(timeout);
  }
}

export async function resolveEquityScrip(
  baseSymbol: string
): Promise<{ nseCode: string; bseCode: string | null; name: string; sector: string }> {
  const cached = symbolMetaCache.get(baseSymbol);
  if (cached) {
    return {
      nseCode: cached.nseCode,
      bseCode: cached.bseCode,
      name: cached.name,
      sector: cached.sector ?? 'Indian Equities',
    };
  }

  try {
    const url = `https://groww.in/v1/api/search/v1/entity?q=${encodeURIComponent(
      baseSymbol
    )}&size=6&entity_type=stocks`;
    const data = await fetchJsonWithTimeout<GrowwSearchResponse>(url, 5000);
    const match =
      (data.content ?? []).find(
        (c) =>
          c.nse_scrip_code?.toUpperCase() === baseSymbol ||
          c.bse_scrip_code?.toUpperCase() === baseSymbol
      ) ?? data.content?.[0];

    if (match) {
      const resolved = {
        nseCode: match.nse_scrip_code || baseSymbol,
        bseCode: match.bse_scrip_code || null,
        name: match.company_short_name || match.title || baseSymbol,
        sector: 'Indian Equities',
      };
      symbolMetaCache.set(baseSymbol, resolved);
      return resolved;
    }
  } catch {
    // Fallback to direct symbol lookup
  }

  return {
    nseCode: baseSymbol,
    bseCode: /^\d+$/.test(baseSymbol) ? baseSymbol : null,
    name: baseSymbol,
    sector: 'Indian Equities',
  };
}

export async function fetchGrowwCandles(
  exchange: Exchange,
  scripCode: string,
  period: '1y' | 'daily' | 'weekly'
): Promise<CandleBar[]> {
  const cacheKey = `groww_chart:${exchange}:${scripCode}:${period}`;
  const cached = getCached<CandleBar[]>(cacheKey);
  if (cached) return cached;

  const query =
    period === 'daily'
      ? 'daily?intervalInMinutes=5'
      : period === 'weekly'
      ? 'weekly?intervalInMinutes=15'
      : '1y?intervalInDays=1';

  const url = `https://groww.in/v1/api/charting_service/v2/chart/exchange/${exchange}/segment/CASH/${encodeURIComponent(
    scripCode
  )}/${query}`;

  const data = await fetchJsonWithTimeout<GrowwChartResponse>(url);
  const rawCandles = data.candles ?? [];
  const intraday = period !== '1y';
  const candles: CandleBar[] = [];

  for (const row of rawCandles) {
    const [ts, open, high, low, close, volume] = row;
    if (
      typeof ts !== 'number' ||
      typeof open !== 'number' ||
      typeof high !== 'number' ||
      typeof low !== 'number' ||
      typeof close !== 'number' ||
      !Number.isFinite(close) ||
      close <= 0
    ) {
      continue;
    }

    candles.push({
      time: ts,
      dateLabel: formatDateLabel(ts, intraday),
      dateTimeLabel: formatDateTimeIst(ts, intraday),
      open: Math.round(open * 100) / 100,
      high: Math.round(high * 100) / 100,
      low: Math.round(low * 100) / 100,
      close: Math.round(close * 100) / 100,
      volume: typeof volume === 'number' && Number.isFinite(volume) ? volume : 0,
    });
  }

  if (candles.length === 0) {
    throw new Error(`No historical market candles found for ${scripCode} (${exchange})`);
  }

  setCached(cacheKey, candles, intraday ? 30_000 : 60_000);
  return candles;
}

export async function fetchGrowwLiveQuote(
  exchange: Exchange,
  scripCode: string
): Promise<GrowwQuoteResponse | null> {
  const cacheKey = `groww_quote:${exchange}:${scripCode}`;
  const cached = getCached<GrowwQuoteResponse>(cacheKey);
  if (cached) return cached;

  try {
    const url = `https://groww.in/v1/api/stocks_data/v1/accord_points/exchange/${exchange}/segment/CASH/latest_prices_ohlc/${encodeURIComponent(
      scripCode
    )}`;
    const quote = await fetchJsonWithTimeout<GrowwQuoteResponse>(url, 5000);
    setCached(cacheKey, quote, 20_000);
    return quote;
  } catch {
    return null;
  }
}

export function normalizeBaseSymbol(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/\.(NS|BO)$/i, '')
    .replace(/[^A-Z0-9&-]/g, '');
}

export function toYahooSymbol(baseSymbol: string, exchange: Exchange): string {
  const clean = normalizeBaseSymbol(baseSymbol);
  return `${clean}.${exchange === 'BSE' ? 'BO' : 'NS'}`;
}

export async function getStockAnalysis(
  rawSymbol: string,
  exchange: Exchange = 'NSE',
  timeframe: Timeframe = '6M'
): Promise<StockAnalysisPayload> {
  const symbol = normalizeBaseSymbol(rawSymbol) || 'RELIANCE';
  const resolved = await resolveEquityScrip(symbol);

  const effectiveExchange: Exchange =
    exchange === 'BSE' && resolved.bseCode ? 'BSE' : 'NSE';
  const scripCode =
    effectiveExchange === 'BSE' && resolved.bseCode
      ? resolved.bseCode
      : resolved.nseCode;

  const [dailyCandles, intradayCandles, liveQuote] = await Promise.all([
    fetchGrowwCandles(effectiveExchange, scripCode, '1y'),
    timeframe === '1D'
      ? fetchGrowwCandles(effectiveExchange, scripCode, 'daily')
      : timeframe === '1W'
      ? fetchGrowwCandles(effectiveExchange, scripCode, 'weekly')
      : Promise.resolve(null),
    fetchGrowwLiveQuote(effectiveExchange, scripCode),
  ]);

  const latestBar = dailyCandles[dailyCandles.length - 1];
  const prevBar = dailyCandles[dailyCandles.length - 2] ?? latestBar;
  const liveLtp =
    typeof liveQuote?.ltp === 'number' && liveQuote.ltp > 0
      ? liveQuote.ltp
      : typeof liveQuote?.close === 'number' && liveQuote.close > 0
      ? liveQuote.close
      : latestBar.close;

  const previousClose =
    typeof liveQuote?.dayChange === 'number' && Number.isFinite(liveQuote.dayChange)
      ? Math.round((liveLtp - liveQuote.dayChange) * 100) / 100
      : prevBar.close;

  const chartSlice = (() => {
    if (intradayCandles) return intradayCandles;
    const sliceCount =
      timeframe === '1M'
        ? 22
        : timeframe === '3M'
        ? 64
        : timeframe === '6M'
        ? 128
        : dailyCandles.length;
    return dailyCandles.slice(-sliceCount);
  })();

  const pyResult = await runPythonTrendEngine<{
    technicals: TechnicalAnalysis;
    candles: CandleBar[];
  }>({
    mode: 'single',
    dailyBars: dailyCandles,
    chartBars: intradayCandles ? intradayCandles : dailyCandles,
    meta: {
      regularMarketPrice: liveLtp,
      chartPreviousClose: previousClose,
    },
  });

  const technicals = pyResult.technicals;
  if (liveQuote?.high && liveQuote.high > 0) {
    technicals.dayHigh = Math.round(liveQuote.high * 100) / 100;
  }
  if (liveQuote?.low && liveQuote.low > 0) {
    technicals.dayLow = Math.round(liveQuote.low * 100) / 100;
  }

  const visibleCandles = intradayCandles
    ? pyResult.candles
    : pyResult.candles.slice(-chartSlice.length);

  return {
    symbol: resolved.nseCode,
    yahooSymbol: `${resolved.nseCode}.${exchange === 'BSE' ? 'BO' : 'NS'}`,
    exchange,
    name: resolved.name,
    sector: resolved.sector,
    currency: 'INR',
    marketState: 'NSE/BSE LIVE',
    timeframe,
    lastUpdated: new Date().toISOString(),
    candles: visibleCandles,
    technicals,
  };
}

export async function getBenchmarkIndices(): Promise<IndexQuote[]> {
  const cacheKey = 'indices:all';
  const cached = getCached<IndexQuote[]>(cacheKey);
  if (cached) return cached;

  const quotes = await Promise.all(
    BENCHMARK_INDICES.map(async (idx): Promise<IndexQuote | null> => {
      try {
        const candles = await fetchGrowwCandles(idx.exchange, idx.scripCode, '1y');
        const last = candles[candles.length - 1];
        const prev = candles[candles.length - 2] ?? last;
        const price = Math.round(last.close * 100) / 100;
        const previousClose = Math.round(prev.close * 100) / 100;
        const change = Math.round((price - previousClose) * 100) / 100;
        const changePercent =
          previousClose > 0 ? Math.round((change / previousClose) * 10000) / 100 : 0;

        return {
          id: idx.id,
          yahooSymbol: idx.scripCode,
          name: idx.name,
          price,
          change,
          changePercent,
          high: last.high,
          low: last.low,
          previousClose,
        };
      } catch {
        return null;
      }
    })
  );

  const valid = quotes.filter((q): q is IndexQuote => q !== null);
  if (valid.length > 0) {
    setCached(cacheKey, valid, 30_000);
  }
  return valid;
}

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const idx = cursor++;
      if (idx >= items.length) break;
      results[idx] = await worker(items[idx]);
    }
  });
  await Promise.all(runners);
  return results;
}

export async function getMarketScanner(exchange: Exchange = 'NSE'): Promise<ScannerRow[]> {
  const cacheKey = `scanner:${exchange}`;
  const cached = getCached<ScannerRow[]>(cacheKey);
  if (cached) return cached;

  const rawItems = (
    await mapWithConcurrency(CURATED_NSE_LEADERS, 8, async (item) => {
        try {
          const scripCode = exchange === 'BSE' ? item.bseCode : item.symbol;
          const [dailyCandles, liveQuote] = await Promise.all([
            fetchGrowwCandles(exchange, scripCode, '1y'),
            fetchGrowwLiveQuote(exchange, scripCode),
          ]);
          const last = dailyCandles[dailyCandles.length - 1];
          const prev = dailyCandles[dailyCandles.length - 2] ?? last;
          const liveLtp =
            typeof liveQuote?.ltp === 'number' && liveQuote.ltp > 0
              ? liveQuote.ltp
              : typeof liveQuote?.close === 'number' && liveQuote.close > 0
              ? liveQuote.close
              : last.close;
          const prevClose =
            typeof liveQuote?.dayChange === 'number' && Number.isFinite(liveQuote.dayChange)
              ? liveLtp - liveQuote.dayChange
              : prev.close;

          return {
            item,
            dailyBars: dailyCandles,
            meta: { regularMarketPrice: liveLtp, chartPreviousClose: prevClose },
          };
        } catch {
          return null;
        }
      })
  ).filter((x): x is NonNullable<typeof x> => x !== null);

  if (rawItems.length === 0) return [];

  const pyBatch = await runPythonTrendEngine<{
    results: Array<{ symbol: string; technicals?: TechnicalAnalysis }>;
  }>({
    mode: 'batch_scanner',
    items: rawItems.map((x) => ({
      symbol: x.item.symbol,
      dailyBars: x.dailyBars,
      meta: x.meta,
    })),
  });

  const techBySymbol = new Map<string, TechnicalAnalysis>();
  for (const r of pyBatch.results) {
    if (r.symbol && r.technicals) techBySymbol.set(r.symbol, r.technicals);
  }

  const valid: ScannerRow[] = [];
  for (const x of rawItems) {
    const tech = techBySymbol.get(x.item.symbol);
    if (!tech) continue;
    const sparkline = x.dailyBars.slice(-22).map((b) => Math.round(b.close * 100) / 100);
    const distFrom52WHighPct =
      tech.fiftyTwoWeekHigh > 0
        ? Math.max(0, Math.round(((tech.fiftyTwoWeekHigh - tech.cmp) / tech.fiftyTwoWeekHigh) * 1000) / 10)
        : 0;
    valid.push({
      symbol: x.item.symbol,
      name: x.item.name,
      sector: x.item.sector,
      exchange,
      cmp: tech.cmp,
      changePercent: tech.changePercent,
      volumeRatio: tech.volumeRatio,
      rsi14: tech.rsi14,
      adx14: tech.adx14 ?? null,
      ema20: tech.ema20,
      superTrendDir: tech.superTrend.direction,
      aboveEma50: tech.ema50 !== null ? tech.cmp > tech.ema50 : false,
      aboveEma200: tech.ema200 !== null ? tech.cmp > tech.ema200 : false,
      verdict: tech.verdict,
      setupType: tech.setupType,
      entryLow: tech.entryZone.low,
      entryHigh: tech.entryZone.high,
      stopLoss: tech.stopLoss.price,
      target1: tech.targets.t1,
      target2: tech.targets.t2,
      riskReward: tech.targets.riskReward,
      bullishCount: tech.bullishCount,
      totalRules: tech.totalRules,
      distFrom52WHighPct,
      sparkline,
    });
  }

  if (valid.length > 0) {
    setCached(cacheKey, valid, 60_000);
  }
  return valid;
}

export async function getPythonMarketTrendOverview(
  exchange: Exchange = 'NSE'
): Promise<PythonMarketTrendPayload> {
  const cacheKey = `python_trend_overview:${exchange}`;
  const cached = getCached<PythonMarketTrendPayload>(cacheKey);
  if (cached) return cached;

  const [indicesRaw, stocksRaw] = await Promise.all([
    Promise.all(
      BENCHMARK_INDICES.map(async (idx) => {
        try {
          const candles = await fetchGrowwCandles(idx.exchange, idx.scripCode, '1y');
          const last = candles[candles.length - 1];
          const prev = candles[candles.length - 2] ?? last;
          return {
            id: idx.id,
            name: idx.name,
            dailyBars: candles,
            meta: { regularMarketPrice: last.close, chartPreviousClose: prev.close },
          };
        } catch {
          return null;
        }
      })
    ),
    mapWithConcurrency(CURATED_NSE_LEADERS, 8, async (item) => {
      try {
          const scripCode = exchange === 'BSE' ? item.bseCode : item.symbol;
          const [dailyCandles, liveQuote] = await Promise.all([
            fetchGrowwCandles(exchange, scripCode, '1y'),
            fetchGrowwLiveQuote(exchange, scripCode),
          ]);
          const last = dailyCandles[dailyCandles.length - 1];
          const prev = dailyCandles[dailyCandles.length - 2] ?? last;
          const liveLtp =
            typeof liveQuote?.ltp === 'number' && liveQuote.ltp > 0
              ? liveQuote.ltp
              : typeof liveQuote?.close === 'number' && liveQuote.close > 0
              ? liveQuote.close
              : last.close;
          const prevClose =
            typeof liveQuote?.dayChange === 'number' && Number.isFinite(liveQuote.dayChange)
              ? liveLtp - liveQuote.dayChange
              : prev.close;

          return {
            symbol: item.symbol,
            name: item.name,
            sector: item.sector,
            dailyBars: dailyCandles,
            meta: { regularMarketPrice: liveLtp, chartPreviousClose: prevClose },
          };
        } catch {
          return null;
        }
      }),
  ]);

  const pyTrend = await runPythonTrendEngine<Omit<PythonMarketTrendPayload, 'exchange' | 'generatedAt'>>({
    mode: 'market_trend',
    indices: indicesRaw.filter((x): x is NonNullable<typeof x> => x !== null),
    stocks: stocksRaw.filter((x): x is NonNullable<typeof x> => x !== null),
  });

  const payload: PythonMarketTrendPayload = {
    ...pyTrend,
    exchange,
    generatedAt: new Date().toISOString(),
  };
  setCached(cacheKey, payload, 45_000);
  return payload;
}

export async function searchIndianEquities(query: string): Promise<SearchResultItem[]> {
  const trimmed = query.trim();
  if (!trimmed) {
    return CURATED_NSE_LEADERS.slice(0, 8).map((s) => ({
      symbol: s.symbol,
      yahooSymbol: `${s.symbol}.NS`,
      exchange: 'NSE',
      name: s.name,
      sector: s.sector,
    }));
  }

  const lower = trimmed.toLowerCase();
  const localMatches: SearchResultItem[] = CURATED_NSE_LEADERS.filter(
    (s) =>
      s.symbol.toLowerCase().includes(lower) ||
      s.name.toLowerCase().includes(lower) ||
      s.sector.toLowerCase().includes(lower)
  ).map((s) => ({
    symbol: s.symbol,
    yahooSymbol: `${s.symbol}.NS`,
    exchange: 'NSE',
    name: s.name,
    sector: s.sector,
  }));

  try {
    const url = `https://groww.in/v1/api/search/v1/entity?q=${encodeURIComponent(
      trimmed
    )}&size=10&entity_type=stocks`;
    const data = await fetchJsonWithTimeout<GrowwSearchResponse>(url, 5000);
    const remoteMatches: SearchResultItem[] = [];

    for (const item of data.content ?? []) {
      const nse = item.nse_scrip_code?.trim();
      const bse = item.bse_scrip_code?.trim();
      const name = item.company_short_name || item.title;
      if (!nse && !bse) continue;

      const base = nse || bse || '';
      const ex: Exchange = nse ? 'NSE' : 'BSE';
      if (nse) {
        symbolMetaCache.set(nse.toUpperCase(), {
          nseCode: nse.toUpperCase(),
          bseCode: bse || null,
          name: name || base,
        });
      }
      remoteMatches.push({
        symbol: base.toUpperCase(),
        yahooSymbol: `${base.toUpperCase()}.${ex === 'BSE' ? 'BO' : 'NS'}`,
        exchange: ex,
        name: name || base,
      });
    }

    const seen = new Set<string>();
    const combined: SearchResultItem[] = [];
    for (const m of [...localMatches, ...remoteMatches]) {
      if (!seen.has(m.symbol)) {
        seen.add(m.symbol);
        combined.push(m);
      }
    }
    return combined.slice(0, 12);
  } catch {
    return localMatches;
  }
}

interface Nse52WeekHighItem {
  symbol?: string;
  comapnyName?: string;
  companyName?: string;
  series?: string;
  ltp?: number;
  prevClose?: string | number;
  change?: number;
  pChange?: number;
  new52WHL?: number;
  prev52WHL?: number;
  prevHLDate?: string;
  nearWKH?: number;
  nearWKL?: number;
}

interface Nse52WeekHighResponse {
  high?: number;
  timestamp?: string;
  data?: Nse52WeekHighItem[];
}

export async function getFiftyTwoWeekHighStocks(limit = 100): Promise<FiftyTwoWeekHighPayload> {
  const safeLimit = Math.max(10, Math.min(200, limit));
  const cacheKey = `nse_52w_high:${safeLimit}`;
  const cached = getCached<FiftyTwoWeekHighPayload>(cacheKey);
  if (cached) return cached;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch('https://www.nseindia.com/api/live-analysis-data-52weekhighstock', {
      headers: {
        ...MARKET_HEADERS,
        Referer: 'https://www.nseindia.com/',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`NSE 52-Week High feed returned HTTP ${res.status}`);
    }
    const json = (await res.json()) as Nse52WeekHighResponse;
    const rawList = Array.isArray(json.data) ? json.data : [];

    const mapped: FiftyTwoWeekHighRow[] = [];
    for (const item of rawList) {
      const sym = item.symbol?.trim().toUpperCase();
      const ltp = Number(item.ltp);
      if (!sym || !Number.isFinite(ltp) || ltp <= 0) continue;

      const series = (item.series || 'EQ').trim().toUpperCase();
      const prevClose = Number(item.prevClose) || ltp;
      const change = Math.round((Number(item.change) || ltp - prevClose) * 100) / 100;
      const pChange = Math.round((Number(item.pChange) || 0) * 100) / 100;
      const new52WHigh = Math.round((Number(item.new52WHL) || ltp) * 100) / 100;
      const prev52WHigh = Math.round((Number(item.prev52WHL) || new52WHigh) * 100) / 100;
      const pctBelowHigh = Math.max(
        0,
        Math.round(((new52WHigh - ltp) / new52WHigh) * 10000) / 100
      );
      const pctAbove52WLow = Math.max(
        0,
        Math.round(Math.abs(Number(item.nearWKL) || 0) * 100) / 100
      );
      const isFreshBreakout = new52WHigh > prev52WHigh && pChange > 0;

      let signal: HighBreakoutSignal = 'PULLBACK WATCH';
      if (series === 'EQ' && isFreshBreakout && pctBelowHigh <= 2.5 && pChange >= 0.5 && pChange <= 9) {
        signal = 'BREAKOUT BUY';
      } else if (series === 'EQ' && pChange >= 0 && pctBelowHigh <= 3.5 && pChange <= 10) {
        signal = 'MOMENTUM BUY';
      } else if (pChange > 10) {
        signal = 'EXTENDED / WAIT';
      }

      const buyAnchor = Math.max(prev52WHigh, ltp * 0.99);
      const buyZoneLow = Math.round(Math.min(ltp, buyAnchor * 0.985) * 100) / 100;
      const buyZoneHigh = Math.round(Math.max(ltp * 1.008, new52WHigh) * 100) / 100;
      const stopLossRef = Math.round(ltp * 0.94 * 100) / 100; // 6% Super Trader trailing protection

      mapped.push({
        rank: 0,
        symbol: sym,
        companyName: (item.comapnyName || item.companyName || sym).trim(),
        series,
        ltp: Math.round(ltp * 100) / 100,
        prevClose: Math.round(prevClose * 100) / 100,
        change,
        pChange,
        new52WHigh,
        prev52WHigh,
        prevHighDate: item.prevHLDate || '—',
        pctBelowHigh,
        pctAbove52WLow,
        isFreshBreakout,
        signal,
        buyZoneLow,
        buyZoneHigh,
        stopLossRef,
      });
    }

    // Prioritize EQ series & actionable Breakout/Momentum Buy candidates first
    const signalWeight: Record<HighBreakoutSignal, number> = {
      'BREAKOUT BUY': 4,
      'MOMENTUM BUY': 3,
      'PULLBACK WATCH': 2,
      'EXTENDED / WAIT': 1,
    };

    mapped.sort((a, b) => {
      if (a.series === 'EQ' && b.series !== 'EQ') return -1;
      if (a.series !== 'EQ' && b.series === 'EQ') return 1;
      const wDiff = signalWeight[b.signal] - signalWeight[a.signal];
      if (wDiff !== 0) return wDiff;
      const aQuality = a.ltp >= 50 ? 1 : 0;
      const bQuality = b.ltp >= 50 ? 1 : 0;
      if (aQuality !== bQuality) return bQuality - aQuality;
      if (a.pctBelowHigh !== b.pctBelowHigh) return a.pctBelowHigh - b.pctBelowHigh;
      return b.pChange - a.pChange;
    });

    const sliced = mapped.slice(0, safeLimit).map((row, index) => ({
      ...row,
      rank: index + 1,
    }));

    const payload: FiftyTwoWeekHighPayload = {
      totalAvailable: mapped.length,
      timestamp: json.timestamp || new Date().toISOString(),
      source: 'NSE Live 52-Week High Feed',
      rows: sliced,
    };
    setCached(cacheKey, payload, 60_000);
    return payload;
  } finally {
    clearTimeout(timeout);
  }
}


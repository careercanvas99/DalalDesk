import type {
  Exchange,
  UpstoxBrokeragePayload,
  UpstoxDayTrade,
  UpstoxDepthLevel,
  UpstoxHolding,
  UpstoxMarketStatus,
  UpstoxMtfPosition,
  UpstoxOrder,
  UpstoxOrderResponsePayload,
  UpstoxPortfolioPayload,
  UpstoxPosition,
  UpstoxQuoteDepthPayload,
} from '../src/types/trading.ts';
import { getRedirectUri, type UpstoxSessionEntry } from './oauthHelpers.ts';

const UPSTOX_AUTHORIZE_URL = 'https://api.upstox.com/v2/login/authorization/dialog';
const UPSTOX_TOKEN_URL = 'https://api.upstox.com/v2/login/authorization/token';
const UPSTOX_API_V2 = 'https://api.upstox.com/v2';
const UPSTOX_API_V3 = 'https://api.upstox.com/v3';
const UPSTOX_HFT_V3 = 'https://api-hft.upstox.com/v3';

const INSTRUMENT_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_INSTRUMENT_CACHE = 500;

const globalInstrumentStore = globalThis as typeof globalThis & {
  __upstoxInstrumentKeys?: Map<string, { instrumentKey: string; expiresAt: number }>;
};

const instrumentKeyCache = (globalInstrumentStore.__upstoxInstrumentKeys ??= new Map());

export function isUpstoxConfigured(): boolean {
  return Boolean(
    process.env['UPSTOX_API_KEY']?.trim() &&
      process.env['UPSTOX_API_SECRET']?.trim()
  );
}

export function buildUpstoxAuthUrl(state: string): string {
  const apiKey = process.env['UPSTOX_API_KEY']?.trim();
  if (!apiKey) {
    throw new Error('UPSTOX_API_KEY is not configured in Settings > Secrets.');
  }

  const params = new URLSearchParams({
    client_id: apiKey,
    redirect_uri: getRedirectUri('/auth/callback'),
    response_type: 'code',
    state,
  });

  return `${UPSTOX_AUTHORIZE_URL}?${params.toString()}`;
}

interface UpstoxTokenResponse {
  access_token?: string;
  user_id?: string;
  user_name?: string;
  email?: string;
  exchanges?: string[];
  message?: string;
  errors?: Array<{ message?: string }>;
}

export async function exchangeUpstoxAuthCode(code: string): Promise<{
  accessToken: string;
  userId: string;
  userName: string;
  email: string;
  exchanges: string[];
}> {
  const apiKey = process.env['UPSTOX_API_KEY']?.trim();
  const apiSecret = process.env['UPSTOX_API_SECRET']?.trim();
  if (!apiKey || !apiSecret) {
    throw new Error('UPSTOX_API_KEY or UPSTOX_API_SECRET is not configured.');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(UPSTOX_TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        code,
        client_id: apiKey,
        client_secret: apiSecret,
        redirect_uri: getRedirectUri('/auth/callback'),
        grant_type: 'authorization_code',
      }),
      signal: controller.signal,
    });

    const raw = await res.text();
    let parsed: UpstoxTokenResponse = {};
    try {
      parsed = JSON.parse(raw) as UpstoxTokenResponse;
    } catch {
      throw new Error(`Upstox token service returned non-JSON (HTTP ${res.status})`);
    }

    if (!res.ok || !parsed.access_token) {
      const detail =
        parsed.errors?.[0]?.message ||
        parsed.message ||
        `Upstox token exchange failed (HTTP ${res.status})`;
      throw new Error(detail);
    }

    return {
      accessToken: parsed.access_token,
      userId: parsed.user_id || 'UPSTOX_USER',
      userName: parsed.user_name || 'Upstox Trader',
      email: parsed.email || '',
      exchanges: Array.isArray(parsed.exchanges) ? parsed.exchanges : ['NSE', 'BSE'],
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function revokeUpstoxSession(accessToken: string): Promise<void> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    await fetch(`${UPSTOX_API_V2}/logout`, {
      method: 'DELETE',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      signal: controller.signal,
    });
  } catch {
    // Best-effort token revocation on Upstox servers
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchUpstoxJson<T>(
  baseUrl: string,
  endpointPath: string,
  accessToken: string,
  init?: RequestInit
): Promise<{ ok: boolean; status: number; data: T | null; metadata?: { latency?: number }; errorMessage?: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(`${baseUrl}${endpointPath}`, {
      ...init,
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${accessToken}`,
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init?.headers ?? {}),
      },
      signal: controller.signal,
    });

    if (res.status === 401) {
      throw new Error('UPSTOX_TOKEN_EXPIRED');
    }

    const raw = await res.text();
    let parsed: {
      status?: string;
      data?: T;
      metadata?: { latency?: number };
      message?: string;
      errors?: Array<{ message?: string }>;
    } = {};
    try {
      parsed = JSON.parse(raw) as typeof parsed;
    } catch {
      return { ok: false, status: res.status, data: null, errorMessage: `Upstox returned HTTP ${res.status}` };
    }

    if (!res.ok) {
      const errorMessage =
        parsed.errors?.[0]?.message || parsed.message || `Upstox request failed (HTTP ${res.status})`;
      return { ok: false, status: res.status, data: null, errorMessage };
    }

    return {
      ok: true,
      status: res.status,
      data: parsed.data ?? null,
      metadata: parsed.metadata,
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchUpstoxGet<T>(
  baseUrl: string,
  endpointPath: string,
  accessToken: string
): Promise<T | null> {
  const res = await fetchUpstoxJson<T>(baseUrl, endpointPath, accessToken);
  return res.ok ? res.data : null;
}

interface UpstoxProfileData {
  email?: string;
  exchanges?: string[];
  products?: string[];
  broker?: string;
  user_id?: string;
  user_name?: string;
  order_types?: string[];
  poa?: boolean;
  ddpi?: boolean;
  is_active?: boolean;
}

interface UpstoxFundsSegment {
  available_margin?: number;
  used_margin?: number;
  payin_amount?: number;
  notional_cash?: number;
  span_margin?: number;
  exposure_margin?: number;
}

interface UpstoxFundsData {
  equity?: UpstoxFundsSegment;
  commodity?: UpstoxFundsSegment;
}

interface UpstoxRawHolding {
  isin?: string;
  instrument_token?: string;
  company_name?: string;
  tradingsymbol?: string;
  trading_symbol?: string;
  exchange?: string;
  quantity?: number;
  t1_quantity?: number;
  average_price?: number;
  last_price?: number;
  pnl?: number;
  day_change_percentage?: number;
}

interface UpstoxRawPosition {
  tradingsymbol?: string;
  trading_symbol?: string;
  instrument_token?: string;
  exchange?: string;
  product?: string;
  quantity?: number;
  buy_price?: number;
  sell_price?: number;
  last_price?: number;
  pnl?: number;
  unrealised?: number;
  realised?: number;
}

interface UpstoxRawMtfPosition {
  exchange?: string;
  instrument_token?: string;
  trading_symbol?: string;
  tradingsymbol?: string;
  quantity?: number;
  overnight_quantity?: number;
  average_price?: number;
  last_price?: number;
  buy_value?: number;
  pnl?: number;
  unrealised?: number;
  realised?: number;
}

interface UpstoxRawOrder {
  order_id?: string;
  tradingsymbol?: string;
  trading_symbol?: string;
  exchange?: string;
  transaction_type?: string;
  order_type?: string;
  product?: string;
  quantity?: number;
  filled_quantity?: number;
  price?: number;
  average_price?: number;
  status?: string;
  status_message?: string;
  order_timestamp?: string;
}

interface UpstoxRawTrade {
  trade_id?: string;
  order_id?: string;
  exchange_order_id?: string;
  trading_symbol?: string;
  tradingsymbol?: string;
  exchange?: string;
  transaction_type?: string;
  order_type?: string;
  product?: string;
  quantity?: number;
  average_price?: number;
  exchange_timestamp?: string;
  order_timestamp?: string;
}

interface UpstoxMarketStatusData {
  exchange?: string;
  status?: string;
  last_updated?: number;
}

export async function fetchUpstoxPortfolio(
  session: UpstoxSessionEntry
): Promise<UpstoxPortfolioPayload> {
  const [
    profileData,
    fundsData,
    rawHoldings,
    rawPositions,
    rawMtfPositions,
    rawOrders,
    rawTrades,
    nseStatus,
    bseStatus,
  ] = await Promise.all([
    fetchUpstoxGet<UpstoxProfileData>(UPSTOX_API_V2, '/user/profile', session.accessToken),
    fetchUpstoxGet<UpstoxFundsData>(UPSTOX_API_V2, '/user/get-funds-and-margin', session.accessToken),
    fetchUpstoxGet<UpstoxRawHolding[]>(UPSTOX_API_V2, '/portfolio/long-term-holdings', session.accessToken),
    fetchUpstoxGet<UpstoxRawPosition[]>(UPSTOX_API_V2, '/portfolio/short-term-positions', session.accessToken),
    fetchUpstoxGet<UpstoxRawMtfPosition[]>(UPSTOX_API_V3, '/portfolio/mtf-positions', session.accessToken),
    fetchUpstoxGet<UpstoxRawOrder[]>(UPSTOX_API_V2, '/order/retrieve-all', session.accessToken),
    fetchUpstoxGet<UpstoxRawTrade[]>(UPSTOX_API_V2, '/order/trades/get-trades-for-day', session.accessToken),
    fetchUpstoxGet<UpstoxMarketStatusData>(UPSTOX_API_V2, '/market/status/NSE', session.accessToken),
    fetchUpstoxGet<UpstoxMarketStatusData>(UPSTOX_API_V2, '/market/status/BSE', session.accessToken),
  ]);

  const eq = fundsData?.equity;
  const com = fundsData?.commodity;
  const round2 = (n: unknown) => Math.round((Number(n) || 0) * 100) / 100;

  const holdings: UpstoxHolding[] = (rawHoldings ?? []).map((h) => {
    const qty = Number(h.quantity || 0) + Number(h.t1_quantity || 0);
    const avg = Number(h.average_price || 0);
    const ltp = Number(h.last_price || avg);
    const currentValue = Math.round(qty * ltp * 100) / 100;
    const investedValue = Math.round(qty * avg * 100) / 100;
    const pnl =
      h.pnl !== undefined && Number.isFinite(Number(h.pnl))
        ? round2(h.pnl)
        : Math.round((currentValue - investedValue) * 100) / 100;
    const pnlPercent =
      investedValue > 0 ? Math.round((pnl / investedValue) * 10000) / 100 : 0;

    return {
      symbol: (h.trading_symbol || h.tradingsymbol || '').toUpperCase(),
      companyName: h.company_name || h.trading_symbol || h.tradingsymbol || 'Equity',
      exchange: (h.exchange || 'NSE').toUpperCase(),
      isin: h.isin || '',
      instrumentToken: h.instrument_token || '',
      quantity: qty,
      averagePrice: round2(avg),
      lastPrice: round2(ltp),
      investedValue,
      currentValue,
      pnl,
      pnlPercent,
      dayChangePercent: round2(h.day_change_percentage),
    };
  });

  const positions: UpstoxPosition[] = (rawPositions ?? []).map((p) => ({
    symbol: (p.trading_symbol || p.tradingsymbol || '').toUpperCase(),
    exchange: (p.exchange || 'NSE').toUpperCase(),
    product: (p.product || 'I').toUpperCase(),
    instrumentToken: p.instrument_token || '',
    quantity: Number(p.quantity || 0),
    buyPrice: round2(p.buy_price),
    sellPrice: round2(p.sell_price),
    lastPrice: round2(p.last_price),
    pnl: round2(p.pnl),
    unrealised: round2(p.unrealised),
    realised: round2(p.realised),
  }));

  const mtfPositions: UpstoxMtfPosition[] = (rawMtfPositions ?? []).map((m) => ({
    symbol: (m.trading_symbol || m.tradingsymbol || '').toUpperCase(),
    exchange: (m.exchange || 'NSE').toUpperCase(),
    instrumentToken: m.instrument_token || '',
    quantity: Number(m.quantity || 0),
    overnightQuantity: Number(m.overnight_quantity || 0),
    averagePrice: round2(m.average_price),
    lastPrice: round2(m.last_price),
    buyValue: round2(m.buy_value),
    pnl: round2(m.pnl),
    unrealised: round2(m.unrealised),
    realised: round2(m.realised),
  }));

  const orders: UpstoxOrder[] = (rawOrders ?? []).map((o) => ({
    orderId: o.order_id || '',
    symbol: (o.trading_symbol || o.tradingsymbol || '').toUpperCase(),
    exchange: (o.exchange || 'NSE').toUpperCase(),
    side: (o.transaction_type || 'BUY').toUpperCase(),
    orderType: (o.order_type || 'MARKET').toUpperCase(),
    product: (o.product || 'D').toUpperCase(),
    quantity: Number(o.quantity || 0),
    filledQuantity: Number(o.filled_quantity || 0),
    price: round2(Number(o.average_price) || Number(o.price) || 0),
    status: (o.status || 'UNKNOWN').toUpperCase(),
    statusMessage: o.status_message || '',
    timestamp: o.order_timestamp || '',
  }));

  const trades: UpstoxDayTrade[] = (rawTrades ?? []).map((t) => ({
    tradeId: t.trade_id || '',
    orderId: t.order_id || '',
    exchangeOrderId: t.exchange_order_id || '',
    symbol: (t.trading_symbol || t.tradingsymbol || '').toUpperCase(),
    exchange: (t.exchange || 'NSE').toUpperCase(),
    side: (t.transaction_type || 'BUY').toUpperCase(),
    product: (t.product || 'D').toUpperCase(),
    orderType: (t.order_type || 'MARKET').toUpperCase(),
    quantity: Number(t.quantity || 0),
    averagePrice: round2(t.average_price),
    exchangeTimestamp: t.exchange_timestamp || t.order_timestamp || '',
  }));

  const marketStatus: UpstoxMarketStatus[] = [];
  if (nseStatus?.status) {
    marketStatus.push({
      exchange: nseStatus.exchange || 'NSE',
      status: nseStatus.status,
      lastUpdated: typeof nseStatus.last_updated === 'number' ? nseStatus.last_updated : null,
    });
  }
  if (bseStatus?.status) {
    marketStatus.push({
      exchange: bseStatus.exchange || 'BSE',
      status: bseStatus.status,
      lastUpdated: typeof bseStatus.last_updated === 'number' ? bseStatus.last_updated : null,
    });
  }

  const totalInvested = holdings.reduce((s, h) => s + h.investedValue, 0);
  const totalCurrentValue = holdings.reduce((s, h) => s + h.currentValue, 0);
  const totalHoldingsPnl = holdings.reduce((s, h) => s + h.pnl, 0);
  const totalPositionsPnl = positions.reduce((s, p) => s + p.pnl, 0);
  const totalMtfPnl = mtfPositions.reduce((s, m) => s + m.pnl, 0);

  return {
    profile: {
      userId: profileData?.user_id || session.userId,
      userName: profileData?.user_name || session.userName,
      email: profileData?.email || session.email,
      exchanges: Array.isArray(profileData?.exchanges) ? profileData.exchanges : session.exchanges,
      broker: profileData?.broker || 'UPSTOX',
      products: Array.isArray(profileData?.products) ? profileData.products : ['D', 'I'],
      orderTypes: Array.isArray(profileData?.order_types)
        ? profileData.order_types
        : ['MARKET', 'LIMIT', 'SL', 'SL-M'],
      poa: Boolean(profileData?.poa),
      ddpi: Boolean(profileData?.ddpi),
      isActive: profileData?.is_active !== undefined ? Boolean(profileData.is_active) : true,
    },
    funds: {
      availableMargin: round2(eq?.available_margin),
      usedMargin: round2(eq?.used_margin),
      payinAmount: round2(eq?.payin_amount),
      notionalCash: round2(eq?.notional_cash),
      spanMargin: round2(eq?.span_margin),
      exposureMargin: round2(eq?.exposure_margin),
      commodityAvailableMargin: round2(com?.available_margin),
    },
    summary: {
      totalInvested: round2(totalInvested),
      totalCurrentValue: round2(totalCurrentValue),
      totalHoldingsPnl: round2(totalHoldingsPnl),
      totalPositionsPnl: round2(totalPositionsPnl),
      totalMtfPnl: round2(totalMtfPnl),
    },
    holdings,
    positions,
    mtfPositions,
    orders,
    trades,
    marketStatus,
    fetchedAt: new Date().toISOString(),
  };
}

interface UpstoxInstrumentSearchItem {
  instrument_key?: string;
  trading_symbol?: string;
  short_name?: string;
  exchange?: string;
  segment?: string;
  instrument_type?: string;
}

export async function resolveUpstoxInstrumentKey(
  symbol: string,
  exchange: Exchange,
  accessToken: string
): Promise<string> {
  const cleanSym = symbol.trim().toUpperCase();
  const cacheKey = `${cleanSym}:${exchange}`;
  const now = Date.now();
  const cached = instrumentKeyCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.instrumentKey;
  }

  const qs = new URLSearchParams({
    query: cleanSym,
    exchanges: exchange,
    segments: 'EQ',
    records: '15',
  });

  const res = await fetchUpstoxJson<UpstoxInstrumentSearchItem[]>(
    UPSTOX_API_V2,
    `/instruments/search?${qs.toString()}`,
    accessToken
  );

  if (!res.ok || !Array.isArray(res.data) || res.data.length === 0) {
    throw new Error(res.errorMessage || `Could not find Upstox instrument key for ${cleanSym} (${exchange}).`);
  }

  const targetSegment = exchange === 'BSE' ? 'BSE_EQ' : 'NSE_EQ';
  const match =
    res.data.find(
      (i) =>
        i.trading_symbol?.toUpperCase() === cleanSym &&
        i.segment?.toUpperCase() === targetSegment
    ) ||
    res.data.find((i) => i.trading_symbol?.toUpperCase() === cleanSym) ||
    res.data.find((i) => i.short_name?.toUpperCase() === cleanSym) ||
    res.data[0];

  if (!match?.instrument_key) {
    throw new Error(`Instrument key missing in Upstox search for ${cleanSym} (${exchange}).`);
  }

  while (instrumentKeyCache.size >= MAX_INSTRUMENT_CACHE) {
    const oldest = instrumentKeyCache.keys().next().value;
    if (!oldest) break;
    instrumentKeyCache.delete(oldest);
  }
  instrumentKeyCache.set(cacheKey, {
    instrumentKey: match.instrument_key,
    expiresAt: now + INSTRUMENT_CACHE_TTL_MS,
  });

  return match.instrument_key;
}

interface UpstoxRawQuoteEntry {
  instrument_token?: string;
  symbol?: string;
  last_price?: number;
  average_price?: number;
  volume?: number;
  net_change?: number;
  oi?: number;
  total_buy_quantity?: number | string;
  total_sell_quantity?: number | string;
  ohlc?: {
    open?: number;
    high?: number;
    low?: number;
    close?: number;
  };
  depth?: {
    buy?: Array<{ quantity?: number; price?: number; orders?: number }>;
    sell?: Array<{ quantity?: number; price?: number; orders?: number }>;
  };
}

export async function fetchUpstoxLiveQuote(
  symbol: string,
  exchange: Exchange,
  accessToken: string
): Promise<UpstoxQuoteDepthPayload> {
  const instrumentKey = await resolveUpstoxInstrumentKey(symbol, exchange, accessToken);
  const res = await fetchUpstoxJson<Record<string, UpstoxRawQuoteEntry>>(
    UPSTOX_API_V2,
    `/market-quote/quotes?instrument_key=${encodeURIComponent(instrumentKey)}`,
    accessToken
  );

  if (!res.ok || !res.data) {
    throw new Error(res.errorMessage || 'Failed to fetch Upstox live quote');
  }

  const entries = Object.values(res.data);
  const entry = entries[0];
  if (!entry) {
    throw new Error(`No Upstox market quote returned for ${symbol} (${exchange}).`);
  }

  const mapDepth = (arr?: Array<{ quantity?: number; price?: number; orders?: number }>): UpstoxDepthLevel[] =>
    (arr ?? []).slice(0, 5).map((lvl) => ({
      quantity: Number(lvl.quantity || 0),
      price: Number(lvl.price || 0),
      orders: Number(lvl.orders || 0),
    }));

  return {
    instrumentKey: entry.instrument_token || instrumentKey,
    symbol: symbol.toUpperCase(),
    exchange,
    lastPrice: Number(entry.last_price || 0),
    averagePrice: Number(entry.average_price || 0),
    volume: Number(entry.volume || 0),
    netChange: Number(entry.net_change || 0),
    oi: Number(entry.oi || 0),
    totalBuyQuantity: Number(entry.total_buy_quantity || 0),
    totalSellQuantity: Number(entry.total_sell_quantity || 0),
    ohlc: {
      open: Number(entry.ohlc?.open || 0),
      high: Number(entry.ohlc?.high || 0),
      low: Number(entry.ohlc?.low || 0),
      close: Number(entry.ohlc?.close || 0),
    },
    depth: {
      buy: mapDepth(entry.depth?.buy),
      sell: mapDepth(entry.depth?.sell),
    },
  };
}

interface UpstoxChargesData {
  charges?: {
    total?: number;
    brokerage?: number;
    taxes?: {
      gst?: number;
      stt?: number;
      stamp_duty?: number;
    };
    other_charges?: {
      transaction?: number;
      clearing?: number;
      ipft?: number;
      sebi_turnover?: number;
    };
    dp_plan?: {
      name?: string;
      min_expense?: number;
    };
  };
}

export async function fetchUpstoxBrokerage(
  params: {
    symbol: string;
    exchange: Exchange;
    quantity: number;
    product: 'D' | 'I' | 'MTF';
    transactionType: 'BUY' | 'SELL';
    price: number;
  },
  accessToken: string
): Promise<UpstoxBrokeragePayload> {
  const instrumentKey = await resolveUpstoxInstrumentKey(
    params.symbol,
    params.exchange,
    accessToken
  );

  const qs = new URLSearchParams({
    instrument_token: instrumentKey,
    quantity: String(Math.max(1, Math.round(params.quantity))),
    product: params.product,
    transaction_type: params.transactionType,
    price: String(Math.max(0.05, Number(params.price.toFixed(2)))),
  });

  const res = await fetchUpstoxJson<UpstoxChargesData>(
    UPSTOX_API_V2,
    `/charges/brokerage?${qs.toString()}`,
    accessToken
  );

  if (!res.ok || !res.data?.charges) {
    throw new Error(res.errorMessage || 'Failed to compute Upstox brokerage charges');
  }

  const c = res.data.charges;
  return {
    instrumentKey,
    total: Number(c.total || 0),
    brokerage: Number(c.brokerage || 0),
    taxes: {
      gst: Number(c.taxes?.gst || 0),
      stt: Number(c.taxes?.stt || 0),
      stampDuty: Number(c.taxes?.stamp_duty || 0),
    },
    otherCharges: {
      transaction: Number(c.other_charges?.transaction || 0),
      clearing: Number(c.other_charges?.clearing || 0),
      ipft: Number(c.other_charges?.ipft || 0),
      sebiTurnover: Number(c.other_charges?.sebi_turnover || 0),
    },
    dpPlanName: c.dp_plan?.name,
    dpMinExpense: c.dp_plan?.min_expense,
  };
}

export async function placeUpstoxOrderV3(
  params: {
    symbol: string;
    exchange: Exchange;
    quantity: number;
    product: 'D' | 'I' | 'MTF';
    orderType: 'MARKET' | 'LIMIT' | 'SL' | 'SL-M';
    transactionType: 'BUY' | 'SELL';
    price?: number;
    triggerPrice?: number;
    isAmo?: boolean;
    slice?: boolean;
    tag?: string;
  },
  accessToken: string
): Promise<UpstoxOrderResponsePayload> {
  const instrumentKey = await resolveUpstoxInstrumentKey(
    params.symbol,
    params.exchange,
    accessToken
  );

  const body = JSON.stringify({
    quantity: Math.max(1, Math.round(params.quantity)),
    product: params.product,
    validity: 'DAY',
    price: params.orderType === 'MARKET' || params.orderType === 'SL-M' ? 0 : Number((params.price || 0).toFixed(2)),
    tag: (params.tag || 'DALALDESK').slice(0, 20),
    instrument_token: instrumentKey,
    order_type: params.orderType,
    transaction_type: params.transactionType,
    disclosed_quantity: 0,
    trigger_price:
      params.orderType === 'SL' || params.orderType === 'SL-M'
        ? Number((params.triggerPrice || 0).toFixed(2))
        : 0,
    is_amo: Boolean(params.isAmo),
    slice: params.slice !== false,
  });

  let res: {
    ok: boolean;
    status: number;
    data: { order_id?: string } | null;
    metadata?: { latency?: number };
    errorMessage?: string;
  };
  try {
    res = await fetchUpstoxJson<{ order_id?: string }>(
      UPSTOX_HFT_V3,
      '/order/place',
      accessToken,
      { method: 'POST', body }
    );
  } catch (err) {
    if (err instanceof Error && err.message === 'UPSTOX_TOKEN_EXPIRED') throw err;
    res = await fetchUpstoxJson<{ order_id?: string }>(
      UPSTOX_API_V3,
      '/order/place',
      accessToken,
      { method: 'POST', body }
    );
  }

  if (!res.ok || !res.data?.order_id) {
    throw new Error(res.errorMessage || 'Upstox V3 order placement failed');
  }

  return {
    orderId: res.data.order_id,
    latencyMs: res.metadata?.latency,
    status: 'SUBMITTED',
  };
}

export async function cancelUpstoxOrderV3(
  orderId: string,
  accessToken: string
): Promise<UpstoxOrderResponsePayload> {
  const cleanId = orderId.trim();
  if (!/^[A-Za-z0-9_-]{4,40}$/.test(cleanId)) {
    throw new Error('Invalid Upstox order ID format.');
  }

  let res: {
    ok: boolean;
    status: number;
    data: { order_id?: string } | null;
    metadata?: { latency?: number };
    errorMessage?: string;
  };
  try {
    res = await fetchUpstoxJson<{ order_id?: string }>(
      UPSTOX_HFT_V3,
      `/order/cancel?order_id=${encodeURIComponent(cleanId)}`,
      accessToken,
      { method: 'DELETE' }
    );
  } catch (err) {
    if (err instanceof Error && err.message === 'UPSTOX_TOKEN_EXPIRED') throw err;
    res = await fetchUpstoxJson<{ order_id?: string }>(
      UPSTOX_API_V3,
      `/order/cancel?order_id=${encodeURIComponent(cleanId)}`,
      accessToken,
      { method: 'DELETE' }
    );
  }

  if (!res.ok || !res.data?.order_id) {
    throw new Error(res.errorMessage || 'Failed to cancel Upstox order');
  }

  return {
    orderId: res.data.order_id,
    latencyMs: res.metadata?.latency,
    status: 'CANCELLED',
  };
}

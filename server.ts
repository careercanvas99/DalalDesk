import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'path';
import { fileURLToPath } from 'url';
import type { Exchange, TickwireStrategyId, Timeframe } from './src/types/trading.ts';
import {
  getBenchmarkIndices,
  getFiftyTwoWeekHighStocks,
  getMarketScanner,
  getPythonMarketTrendOverview,
  getStockAnalysis,
  normalizeBaseSymbol,
  searchIndianEquities,
} from './server/marketData.ts';
import { runTickwireBacktest } from './server/tickwireEngine.ts';
import {
  generateIndianMarketPulse,
  generateStockSuperTraderBrief,
} from './server/analyst.ts';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteUpstoxSession,
  getRedirectUri,
  getUpstoxSession,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveUpstoxSession,
} from './server/oauthHelpers.ts';
import {
  buildUpstoxAuthUrl,
  cancelUpstoxOrderV3,
  exchangeUpstoxAuthCode,
  fetchUpstoxBrokerage,
  fetchUpstoxLiveQuote,
  fetchUpstoxPortfolio,
  isUpstoxConfigured,
  placeUpstoxOrderV3,
  revokeUpstoxSession,
} from './server/upstox.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const VALID_EXCHANGES = new Set<Exchange>(['NSE', 'BSE']);
const VALID_TIMEFRAMES = new Set<Timeframe>(['1D', '1W', '1M', '3M', '6M', '1Y']);
const VALID_STRATEGIES = new Set<TickwireStrategyId>([
  'ema_crossover',
  'sma_swing',
  'rsi_pullback',
  'bollinger_breakout',
]);

function parseExchange(val: unknown): Exchange {
  if (typeof val === 'string' && VALID_EXCHANGES.has(val.toUpperCase() as Exchange)) {
    return val.toUpperCase() as Exchange;
  }
  return 'NSE';
}

function parseTimeframe(val: unknown): Timeframe {
  if (typeof val === 'string' && VALID_TIMEFRAMES.has(val.toUpperCase() as Timeframe)) {
    return val.toUpperCase() as Timeframe;
  }
  return '6M';
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  const BASE_COOKIE_OPTIONS = {
    httpOnly: true,
    secure: true,
    sameSite: 'none' as const,
    path: '/',
  };

  const STATE_COOKIE_BASE = {
    httpOnly: true,
    secure: true,
    sameSite: 'none' as const,
    path: '/auth/callback',
  };

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.get('/api/upstox/status', (req, res) => {
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const session = getUpstoxSession(sid);
    res.json({
      configured: isUpstoxConfigured(),
      connected: Boolean(session),
      redirectUri: getRedirectUri('/auth/callback'),
      profile: session
        ? {
            userId: session.userId,
            userName: session.userName,
            email: session.email,
            exchanges: session.exchanges,
          }
        : null,
    });
  });

  app.get('/api/upstox/url', (_req, res) => {
    if (!isUpstoxConfigured()) {
      res.status(400).json({
        error:
          'UPSTOX_API_KEY and UPSTOX_API_SECRET must be set in AI Studio Settings > Secrets.',
      });
      return;
    }

    const { state, nonce } = createOAuthState();
    res.cookie(STATE_COOKIE_NAME, nonce, {
      ...STATE_COOKIE_BASE,
      maxAge: 10 * 60 * 1000,
    });

    res.json({ url: buildUpstoxAuthUrl(state) });
  });

  app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

    res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

    if (error || !code || !consumeOAuthState(state, stateNonce)) {
      res
        .status(400)
        .type('html')
        .send(renderOAuthCallbackHtml(false, error || 'Invalid or expired Upstox OAuth state'));
      return;
    }

    try {
      const tokenResult = await exchangeUpstoxAuthCode(code);
      const sessionId = crypto.randomBytes(32).toString('hex');
      saveUpstoxSession(sessionId, tokenResult);
      res.cookie(SESSION_COOKIE_NAME, sessionId, {
        ...BASE_COOKIE_OPTIONS,
        maxAge: 24 * 60 * 60 * 1000,
      });
      res.type('html').send(renderOAuthCallbackHtml(true));
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Upstox authorization token exchange failed';
      res.status(500).type('html').send(renderOAuthCallbackHtml(false, message));
    }
  });

  app.post('/api/upstox/logout', async (req, res) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const session = getUpstoxSession(sid);
    if (session) {
      await revokeUpstoxSession(session.accessToken);
    }
    deleteUpstoxSession(sid);
    res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
    res.json({ ok: true });
  });

  app.get('/api/upstox/portfolio', async (req, res) => {
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const session = getUpstoxSession(sid);
    if (!session) {
      res.status(401).json({ error: 'Upstox account is not connected.' });
      return;
    }

    try {
      const portfolio = await fetchUpstoxPortfolio(session);
      res.json(portfolio);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upstox portfolio fetch failed';
      if (message === 'UPSTOX_TOKEN_EXPIRED') {
        deleteUpstoxSession(sid);
        res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
        res.status(401).json({ error: 'Upstox session expired. Please reconnect your account.' });
        return;
      }
      res.status(502).json({ error: message });
    }
  });

  app.get('/api/upstox/quote', async (req, res) => {
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const session = getUpstoxSession(sid);
    if (!session) {
      res.status(401).json({ error: 'Upstox account is not connected.' });
      return;
    }
    const symbol = normalizeBaseSymbol(
      typeof req.query.symbol === 'string' ? req.query.symbol : ''
    );
    if (!symbol || symbol.length > 20) {
      res.status(400).json({ error: 'Valid NSE/BSE symbol is required.' });
      return;
    }
    const exchange = parseExchange(req.query.exchange);
    try {
      const quote = await fetchUpstoxLiveQuote(symbol, exchange, session.accessToken);
      res.json(quote);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upstox quote fetch failed';
      if (message === 'UPSTOX_TOKEN_EXPIRED') {
        deleteUpstoxSession(sid);
        res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
        res.status(401).json({ error: 'Upstox session expired. Please reconnect your account.' });
        return;
      }
      res.status(502).json({ error: message });
    }
  });

  app.get('/api/upstox/brokerage', async (req, res) => {
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const session = getUpstoxSession(sid);
    if (!session) {
      res.status(401).json({ error: 'Upstox account is not connected.' });
      return;
    }

    const symbol = normalizeBaseSymbol(
      typeof req.query.symbol === 'string' ? req.query.symbol : ''
    );
    if (!symbol || symbol.length > 20) {
      res.status(400).json({ error: 'Valid NSE/BSE symbol is required.' });
      return;
    }
    const exchange = parseExchange(req.query.exchange);
    const quantity = Math.max(1, Math.min(100000, Math.round(Number(req.query.quantity) || 1)));
    const price = Math.max(0.05, Number(req.query.price) || 100);
    const rawProduct = typeof req.query.product === 'string' ? req.query.product.toUpperCase() : 'D';
    const product: 'D' | 'I' | 'MTF' =
      rawProduct === 'I' || rawProduct === 'MTF' ? rawProduct : 'D';
    const rawSide = typeof req.query.side === 'string' ? req.query.side.toUpperCase() : 'BUY';
    const transactionType: 'BUY' | 'SELL' = rawSide === 'SELL' ? 'SELL' : 'BUY';

    try {
      const charges = await fetchUpstoxBrokerage(
        { symbol, exchange, quantity, product, transactionType, price },
        session.accessToken
      );
      res.json(charges);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Brokerage calculation failed';
      if (message === 'UPSTOX_TOKEN_EXPIRED') {
        deleteUpstoxSession(sid);
        res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
        res.status(401).json({ error: 'Upstox session expired. Please reconnect your account.' });
        return;
      }
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/upstox/order', async (req, res) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const session = getUpstoxSession(sid);
    if (!session) {
      res.status(401).json({ error: 'Upstox account is not connected.' });
      return;
    }

    if (req.body?.confirmed !== true) {
      res.status(400).json({ error: 'Explicit user confirmation is required before placing a live order.' });
      return;
    }

    const symbol = normalizeBaseSymbol(
      typeof req.body?.symbol === 'string' ? req.body.symbol : ''
    );
    if (!symbol || symbol.length > 20) {
      res.status(400).json({ error: 'Invalid ticker symbol.' });
      return;
    }
    const exchange = parseExchange(req.body?.exchange);
    const quantity = Number(req.body?.quantity);
    if (!Number.isFinite(quantity) || quantity < 1 || quantity > 100000) {
      res.status(400).json({ error: 'Quantity must be between 1 and 100,000 shares.' });
      return;
    }

    const rawProduct = typeof req.body?.product === 'string' ? req.body.product.toUpperCase() : 'D';
    const product: 'D' | 'I' | 'MTF' =
      rawProduct === 'I' || rawProduct === 'MTF' ? rawProduct : 'D';
    const rawOrderType = typeof req.body?.orderType === 'string' ? req.body.orderType.toUpperCase() : 'MARKET';
    const orderType: 'MARKET' | 'LIMIT' | 'SL' | 'SL-M' =
      rawOrderType === 'LIMIT' || rawOrderType === 'SL' || rawOrderType === 'SL-M'
        ? rawOrderType
        : 'MARKET';
    const rawSide = typeof req.body?.side === 'string' ? req.body.side.toUpperCase() : 'BUY';
    const transactionType: 'BUY' | 'SELL' = rawSide === 'SELL' ? 'SELL' : 'BUY';

    const price = Number(req.body?.price) || 0;
    const triggerPrice = Number(req.body?.triggerPrice) || 0;
    if ((orderType === 'LIMIT' || orderType === 'SL') && price <= 0) {
      res.status(400).json({ error: 'Limit orders require a valid positive price.' });
      return;
    }
    if ((orderType === 'SL' || orderType === 'SL-M') && triggerPrice <= 0) {
      res.status(400).json({ error: 'Stop-loss orders require a valid trigger price.' });
      return;
    }

    try {
      const orderRes = await placeUpstoxOrderV3(
        {
          symbol,
          exchange,
          quantity: Math.round(quantity),
          product,
          orderType,
          transactionType,
          price,
          triggerPrice,
          isAmo: Boolean(req.body?.isAmo),
          slice: req.body?.slice !== false,
        },
        session.accessToken
      );
      res.json(orderRes);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upstox order placement failed';
      if (message === 'UPSTOX_TOKEN_EXPIRED') {
        deleteUpstoxSession(sid);
        res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
        res.status(401).json({ error: 'Upstox session expired. Please reconnect your account.' });
        return;
      }
      res.status(502).json({ error: message });
    }
  });

  app.delete('/api/upstox/order/:orderId', async (req, res) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const session = getUpstoxSession(sid);
    if (!session) {
      res.status(401).json({ error: 'Upstox account is not connected.' });
      return;
    }

    try {
      const cancelRes = await cancelUpstoxOrderV3(req.params.orderId, session.accessToken);
      res.json(cancelRes);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Order cancellation failed';
      if (message === 'UPSTOX_TOKEN_EXPIRED') {
        deleteUpstoxSession(sid);
        res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
        res.status(401).json({ error: 'Upstox session expired. Please reconnect your account.' });
        return;
      }
      res.status(502).json({ error: message });
    }
  });

  app.get('/api/market/indices', async (_req, res) => {
    try {
      const indices = await getBenchmarkIndices();
      res.json({ indices });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to fetch benchmark indices';
      res.status(502).json({ error: message });
    }
  });

  app.get('/api/market/search', async (req, res) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 40) : '';
      const results = await searchIndianEquities(q);
      res.json({ results });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Search failed';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/market/stock/:symbol', async (req, res) => {
    try {
      const symbol = normalizeBaseSymbol(req.params.symbol);
      if (!symbol || symbol.length > 20) {
        res.status(400).json({ error: 'Invalid NSE/BSE ticker symbol' });
        return;
      }
      const exchange = parseExchange(req.query.exchange);
      const timeframe = parseTimeframe(req.query.timeframe);
      const payload = await getStockAnalysis(symbol, exchange, timeframe);
      res.json(payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to fetch stock data';
      res.status(502).json({ error: message });
    }
  });

  app.get('/api/market/scanner', async (req, res) => {
    try {
      const exchange = parseExchange(req.query.exchange);
      const rows = await getMarketScanner(exchange);
      res.json({ rows, exchange, generatedAt: new Date().toISOString() });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Market scanner failed';
      res.status(502).json({ error: message });
    }
  });

  app.get('/api/market/52-week-high', async (req, res) => {
    try {
      const rawLimit = Number(req.query.limit);
      const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : 100;
      const payload = await getFiftyTwoWeekHighStocks(limit);
      res.json(payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : '52-Week High feed failed';
      res.status(502).json({ error: message });
    }
  });

  app.get('/api/market/python-trend', async (req, res) => {
    try {
      const exchange = parseExchange(req.query.exchange);
      const payload = await getPythonMarketTrendOverview(exchange);
      res.json(payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Python market trend engine failed';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/market/tickwire/backtest', async (req, res) => {
    try {
      const rawSymbol = typeof req.body?.symbol === 'string' ? req.body.symbol : '';
      const symbol = normalizeBaseSymbol(rawSymbol);
      if (!symbol || symbol.length > 20) {
        res.status(400).json({ error: 'Please provide a valid NSE/BSE ticker symbol.' });
        return;
      }

      const exchange = parseExchange(req.body?.exchange);
      const rawStrategy = typeof req.body?.strategyId === 'string' ? req.body.strategyId : 'ema_crossover';
      const strategyId: TickwireStrategyId = VALID_STRATEGIES.has(rawStrategy as TickwireStrategyId)
        ? (rawStrategy as TickwireStrategyId)
        : 'ema_crossover';

      const rawCash = Number(req.body?.initialCash);
      const initialCash =
        Number.isFinite(rawCash) && rawCash >= 10_000 && rawCash <= 100_000_000
          ? rawCash
          : 500_000;

      const rawFast = Number(req.body?.fastPeriod);
      const fastPeriod =
        Number.isFinite(rawFast) && rawFast >= 3 && rawFast <= 60 ? Math.round(rawFast) : 20;

      const rawSlow = Number(req.body?.slowPeriod);
      const slowPeriodRaw =
        Number.isFinite(rawSlow) && rawSlow >= 10 && rawSlow <= 200 ? Math.round(rawSlow) : 50;
      const slowPeriod = Math.max(fastPeriod + 3, slowPeriodRaw);

      const rawRsiBuy = Number(req.body?.rsiBuyBelow);
      const rsiBuyBelow =
        Number.isFinite(rawRsiBuy) && rawRsiBuy >= 15 && rawRsiBuy <= 60 ? Math.round(rawRsiBuy) : 42;

      const rawRsiSell = Number(req.body?.rsiSellAbove);
      const rsiSellAbove =
        Number.isFinite(rawRsiSell) && rawRsiSell >= 55 && rawRsiSell <= 90 ? Math.round(rawRsiSell) : 72;

      const payload = await runTickwireBacktest({
        symbol,
        exchange,
        strategyId,
        initialCash,
        fastPeriod,
        slowPeriod,
        rsiBuyBelow,
        rsiSellAbove,
      });

      res.json(payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'TickWire strategy backtest failed';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/analyst/stock', async (req, res) => {
    try {
      const rawSymbol = typeof req.body?.symbol === 'string' ? req.body.symbol : '';
      const symbol = normalizeBaseSymbol(rawSymbol);
      if (!symbol || symbol.length > 20) {
        res.status(400).json({ error: 'Please provide a valid NSE/BSE ticker symbol.' });
        return;
      }
      const exchange = parseExchange(req.body?.exchange);
      const [stock, indices] = await Promise.all([
        getStockAnalysis(symbol, exchange, '6M'),
        getBenchmarkIndices(),
      ]);
      const brief = await generateStockSuperTraderBrief(stock, indices);
      res.json({ brief });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to generate AI trader brief';
      const status = message.includes('GEMINI_API_KEY') ? 400 : 502;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/analyst/market-pulse', async (_req, res) => {
    try {
      const indices = await getBenchmarkIndices();
      const pulse = await generateIndianMarketPulse(indices);
      res.json({ pulse });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to generate market pulse';
      const status = message.includes('GEMINI_API_KEY') ? 400 : 502;
      res.status(status).json({ error: message });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  const port = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV !== 'production') {
    let viteHandler: express.RequestHandler | null = null;
    app.use((req, res, next) => {
      if (viteHandler) {
        viteHandler(req, res, next);
        return;
      }
      res.status(503).send('<!doctype html><html><body style="font-family:sans-serif;padding:2rem">Starting DalalDesk... <script>setTimeout(()=>location.reload(),800)</script></body></html>');
    });

    app.listen(port, '0.0.0.0', () => {
      console.log(`DalalDesk server listening on http://0.0.0.0:${port}`);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    viteHandler = vite.middlewares;
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
    app.listen(port, '0.0.0.0', () => {
      console.log(`DalalDesk server listening on http://0.0.0.0:${port}`);
    });
  }
}

startServer().catch((err) => {
  console.error('Server startup error:', err);
  process.exit(1);
});

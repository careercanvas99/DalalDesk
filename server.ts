import 'dotenv/config';
import express from 'express';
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
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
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

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`DalalDesk server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup error:', err);
  process.exit(1);
});

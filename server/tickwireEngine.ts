import {
  ATR,
  BollingerBands,
  EMA,
  MACD,
  RSI,
  SMA,
  backtest,
  checkCandles,
  createProvider,
  defineProvider,
  hasProvider,
  instrument,
  registerProvider,
  type BacktestResult,
  type Candle,
  type Strategy,
  type Timeframe as TickwireTimeframe,
} from 'tickwire';
import type {
  Exchange,
  TickwireBacktestPayload,
  TickwireBacktestTrade,
  TickwireEquityPoint,
  TickwireStrategyId,
  TickwireStrategySummary,
} from '../src/types/trading.ts';
import {
  fetchGrowwCandles,
  fetchGrowwLiveQuote,
  normalizeBaseSymbol,
  resolveEquityScrip,
} from './marketData.ts';

const STRATEGY_META: Record<
  TickwireStrategyId,
  { label: string; description: string }
> = {
  ema_crossover: {
    label: 'EMA Trend Crossover',
    description:
      'Buys when fast EMA crosses above slow EMA; exits when fast EMA crosses below slow EMA.',
  },
  sma_swing: {
    label: 'SMA Momentum Swing',
    description:
      'Captures medium-term swings on fast SMA / slow SMA crossovers with low whipsaw noise.',
  },
  rsi_pullback: {
    label: 'Uptrend RSI Pullback',
    description:
      'Buys oversold RSI pullbacks while price holds above the slow EMA trend filter; trims on overbought RSI.',
  },
  bollinger_breakout: {
    label: 'Bollinger Volatility Breakout',
    description:
      'Enters on upper Bollinger Band expansion breakouts and exits when price closes back below the 20-DMA midline.',
  },
};

function buildGrowwTickwireProvider(exchange: Exchange) {
  const providerId = exchange === 'BSE' ? 'bse-groww' : 'nse-groww';
  if (hasProvider(providerId)) {
    return createProvider(providerId);
  }

  const definition = defineProvider({
    id: providerId,
    timeframes: ['5m', '15m', '1d'],
    async getCandles(inst, tf) {
      const symbol = normalizeBaseSymbol(inst.symbol);
      const resolved = await resolveEquityScrip(symbol);
      const effectiveExchange: Exchange =
        exchange === 'BSE' && resolved.bseCode ? 'BSE' : 'NSE';
      const scripCode =
        effectiveExchange === 'BSE' && resolved.bseCode
          ? resolved.bseCode
          : resolved.nseCode;

      const period = tf === '5m' ? 'daily' : tf === '15m' ? 'weekly' : '1y';
      const bars = await fetchGrowwCandles(effectiveExchange, scripCode, period);
      const nowMs = Date.now();
      const oneDayMs = 86_400_000;

      return bars.map((b, idx) => {
        const timeMs = b.time * 1000;
        const isLast = idx === bars.length - 1;
        const closed =
          tf === '1d'
            ? !isLast || nowMs - timeMs > oneDayMs * 0.7
            : !isLast;
        return {
          time: timeMs,
          open: b.open,
          high: b.high,
          low: b.low,
          close: b.close,
          volume: b.volume,
          closed,
        };
      });
    },
    async getQuote(inst) {
      const symbol = normalizeBaseSymbol(inst.symbol);
      const resolved = await resolveEquityScrip(symbol);
      const effectiveExchange: Exchange =
        exchange === 'BSE' && resolved.bseCode ? 'BSE' : 'NSE';
      const scripCode =
        effectiveExchange === 'BSE' && resolved.bseCode
          ? resolved.bseCode
          : resolved.nseCode;
      const quote = await fetchGrowwLiveQuote(effectiveExchange, scripCode);
      const ltp = quote?.ltp ?? quote?.close ?? 0;
      return {
        instrument: inst,
        time: Date.now(),
        bid: ltp,
        ask: ltp,
        bidSize: 0,
        askSize: 0,
        last: ltp,
      };
    },
  });

  registerProvider(definition);
  return createProvider(providerId);
}

function formatIstShortDate(ms: number): string {
  return new Date(ms).toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: '2-digit',
  });
}

function createStrategy(
  strategyId: TickwireStrategyId,
  params: {
    fastPeriod: number;
    slowPeriod: number;
    rsiBuyBelow: number;
    rsiSellAbove: number;
  }
): Strategy {
  const { fastPeriod, slowPeriod, rsiBuyBelow, rsiSellAbove } = params;

  if (strategyId === 'ema_crossover') {
    const fast = new EMA(fastPeriod);
    const slow = new EMA(slowPeriod);
    let prevDiff: number | null = null;

    return (ctx) => {
      const f = fast.next(ctx.candle.close);
      const s = slow.next(ctx.candle.close);
      if (f === undefined || s === undefined) return;
      const diff = f - s;
      if (prevDiff !== null) {
        if (prevDiff <= 0 && diff > 0 && ctx.position === 0) {
          ctx.buy();
        } else if (prevDiff >= 0 && diff < 0 && ctx.position > 0) {
          ctx.sell();
        }
      }
      prevDiff = diff;
    };
  }

  if (strategyId === 'sma_swing') {
    const fast = new SMA(fastPeriod);
    const slow = new SMA(slowPeriod);
    let prevDiff: number | null = null;

    return (ctx) => {
      const f = fast.next(ctx.candle.close);
      const s = slow.next(ctx.candle.close);
      if (f === undefined || s === undefined) return;
      const diff = f - s;
      if (prevDiff !== null) {
        if (prevDiff <= 0 && diff > 0 && ctx.position === 0) {
          ctx.buy();
        } else if (prevDiff >= 0 && diff < 0 && ctx.position > 0) {
          ctx.sell();
        }
      }
      prevDiff = diff;
    };
  }

  if (strategyId === 'rsi_pullback') {
    const trendEma = new EMA(slowPeriod);
    const rsi = new RSI(14);

    return (ctx) => {
      const t = trendEma.next(ctx.candle.close);
      const r = rsi.next(ctx.candle.close);
      if (t === undefined || r === undefined) return;
      if (ctx.position === 0 && ctx.candle.close > t && r <= rsiBuyBelow) {
        ctx.buy();
      } else if (
        ctx.position > 0 &&
        (r >= rsiSellAbove || ctx.candle.close < t * 0.975)
      ) {
        ctx.sell();
      }
    };
  }

  // bollinger_breakout
  const bb = new BollingerBands({ period: 20, stdDev: 2 });
  return (ctx) => {
    const b = bb.next(ctx.candle.close);
    if (b === undefined) return;
    if (ctx.position === 0 && ctx.candle.close > b.upper) {
      ctx.buy();
    } else if (ctx.position > 0 && ctx.candle.close < b.middle) {
      ctx.sell();
    }
  };
}

function summarizeResult(
  strategyId: TickwireStrategyId,
  res: BacktestResult
): TickwireStrategySummary {
  return {
    strategyId,
    label: STRATEGY_META[strategyId].label,
    totalReturnPercent: Math.round(res.metrics.totalReturn * 10000) / 100,
    finalEquity: Math.round(res.metrics.finalEquity * 100) / 100,
    winRatePercent: Math.round(res.metrics.winRate * 1000) / 10,
    maxDrawdownPercent: Math.round(res.metrics.maxDrawdown * 10000) / 100,
    sharpe: Number.isFinite(res.metrics.sharpe)
      ? Math.round(res.metrics.sharpe * 100) / 100
      : 0,
    trades: res.metrics.trades,
    totalFees: Math.round(res.metrics.totalFees * 100) / 100,
    exposurePercent: Math.round(res.metrics.exposure * 1000) / 10,
  };
}

function computeLiveTickwireSignal(
  candles: readonly Candle[],
  strategyId: TickwireStrategyId,
  params: {
    fastPeriod: number;
    slowPeriod: number;
    rsiBuyBelow: number;
    rsiSellAbove: number;
  }
): TickwireBacktestPayload['liveSignal'] {
  const emaFast = new EMA(params.fastPeriod);
  const emaSlow = new EMA(params.slowPeriod);
  const smaFast = new SMA(params.fastPeriod);
  const smaSlow = new SMA(params.slowPeriod);
  const rsi = new RSI(14);
  const macd = new MACD({ fast: 12, slow: 26, signal: 9 });
  const bb = new BollingerBands({ period: 20, stdDev: 2 });
  const atr = new ATR(14);

  let lastEmaF: number | undefined;
  let lastEmaS: number | undefined;
  let prevEmaDiff: number | null = null;
  let lastEmaDiff: number | null = null;
  let lastSmaDiff: number | null = null;
  let prevSmaDiff: number | null = null;
  let lastRsi: number | undefined;
  let lastMacd: ReturnType<MACD['next']>;
  let lastBb: ReturnType<BollingerBands['next']>;
  let lastAtr: number | undefined;
  let lastClose = 0;

  for (const c of candles) {
    lastClose = c.close;
    const ef = emaFast.next(c.close);
    const es = emaSlow.next(c.close);
    if (ef !== undefined && es !== undefined) {
      prevEmaDiff = lastEmaDiff;
      lastEmaDiff = ef - es;
      lastEmaF = ef;
      lastEmaS = es;
    }

    const sf = smaFast.next(c.close);
    const smas = smaSlow.next(c.close);
    if (sf !== undefined && smas !== undefined) {
      prevSmaDiff = lastSmaDiff;
      lastSmaDiff = sf - smas;
    }

    lastRsi = rsi.next(c.close);
    lastMacd = macd.next(c.close);
    lastBb = bb.next(c.close);
    lastAtr = atr.next({ high: c.high, low: c.low, close: c.close });
  }

  let action: 'BUY' | 'SELL' | 'HOLD' = 'HOLD';
  let reason = 'No fresh crossover or extreme trigger on the latest close.';

  if (strategyId === 'ema_crossover' && lastEmaDiff !== null) {
    if ((prevEmaDiff ?? 0) <= 0 && lastEmaDiff > 0) {
      action = 'BUY';
      reason = `Fresh bullish EMA(${params.fastPeriod}) crossover above EMA(${params.slowPeriod}).`;
    } else if ((prevEmaDiff ?? 0) >= 0 && lastEmaDiff < 0) {
      action = 'SELL';
      reason = `Bearish EMA(${params.fastPeriod}) cross below EMA(${params.slowPeriod}).`;
    } else if (lastEmaDiff > 0) {
      action = 'BUY';
      reason = `EMA(${params.fastPeriod}) remains above EMA(${params.slowPeriod}) — bullish trend active.`;
    } else {
      action = 'SELL';
      reason = `EMA(${params.fastPeriod}) remains below EMA(${params.slowPeriod}) — trend defensive.`;
    }
  } else if (strategyId === 'sma_swing' && lastSmaDiff !== null) {
    if ((prevSmaDiff ?? 0) <= 0 && lastSmaDiff > 0) {
      action = 'BUY';
      reason = `Fresh SMA(${params.fastPeriod}) bullish swing crossover above SMA(${params.slowPeriod}).`;
    } else if (lastSmaDiff > 0) {
      action = 'BUY';
      reason = `SMA(${params.fastPeriod}) holds above SMA(${params.slowPeriod}).`;
    } else {
      action = 'SELL';
      reason = `SMA(${params.fastPeriod}) trading below SMA(${params.slowPeriod}).`;
    }
  } else if (strategyId === 'rsi_pullback' && lastEmaS !== undefined && lastRsi !== undefined) {
    if (lastClose > lastEmaS && lastRsi <= params.rsiBuyBelow) {
      action = 'BUY';
      reason = `Price above EMA(${params.slowPeriod}) with oversold pullback RSI ${lastRsi.toFixed(1)}.`;
    } else if (lastRsi >= params.rsiSellAbove || lastClose < lastEmaS * 0.975) {
      action = 'SELL';
      reason = `RSI ${lastRsi.toFixed(1)} or trend support breakdown signals profit taking.`;
    } else {
      action = 'HOLD';
      reason = `RSI at ${lastRsi.toFixed(1)} — waiting for pullback <= ${params.rsiBuyBelow} or exit >= ${params.rsiSellAbove}.`;
    }
  } else if (strategyId === 'bollinger_breakout' && lastBb !== undefined) {
    if (lastClose > lastBb.upper) {
      action = 'BUY';
      reason = `Close ₹${lastClose.toFixed(1)} broke out above upper Bollinger Band ₹${lastBb.upper.toFixed(1)}.`;
    } else if (lastClose < lastBb.middle) {
      action = 'SELL';
      reason = `Close ₹${lastClose.toFixed(1)} slipped below 20-DMA midline ₹${lastBb.middle.toFixed(1)}.`;
    } else {
      action = 'HOLD';
      reason = `Consolidating inside upper half of Bollinger Bands (Mid ₹${lastBb.middle.toFixed(1)}).`;
    }
  }

  return {
    action,
    reason,
    emaFast: lastEmaF !== undefined ? Math.round(lastEmaF * 100) / 100 : null,
    emaSlow: lastEmaS !== undefined ? Math.round(lastEmaS * 100) / 100 : null,
    rsi14: lastRsi !== undefined ? Math.round(lastRsi * 100) / 100 : null,
    macdHistogram:
      lastMacd?.histogram !== undefined
        ? Math.round(lastMacd.histogram * 100) / 100
        : null,
    bollingerUpper:
      lastBb?.upper !== undefined ? Math.round(lastBb.upper * 100) / 100 : null,
    bollingerMiddle:
      lastBb?.middle !== undefined ? Math.round(lastBb.middle * 100) / 100 : null,
    bollingerLower:
      lastBb?.lower !== undefined ? Math.round(lastBb.lower * 100) / 100 : null,
    atr14: lastAtr !== undefined ? Math.round(lastAtr * 100) / 100 : null,
  };
}

export async function runTickwireBacktest(options: {
  symbol: string;
  exchange: Exchange;
  strategyId: TickwireStrategyId;
  initialCash: number;
  fastPeriod: number;
  slowPeriod: number;
  rsiBuyBelow: number;
  rsiSellAbove: number;
}): Promise<TickwireBacktestPayload> {
  const cleanSymbol = normalizeBaseSymbol(options.symbol) || 'RELIANCE';
  const provider = buildGrowwTickwireProvider(options.exchange);
  const inst = instrument(cleanSymbol, { assetClass: 'stock', quote: 'INR' });
  const tf: TickwireTimeframe = '1d';

  const rawCandles = await provider.getCandles(inst, tf, { limit: 260 });
  const closedCandles = rawCandles.filter((c) => c.closed);

  if (closedCandles.length < 40) {
    throw new Error(
      `Insufficient closed historical candles (${closedCandles.length}) for TickWire backtest on ${cleanSymbol}`
    );
  }

  const qualityReport = checkCandles(closedCandles, tf);

  const runSingle = (strategyId: TickwireStrategyId) =>
    backtest({
      candles: closedCandles,
      strategy: createStrategy(strategyId, {
        fastPeriod: options.fastPeriod,
        slowPeriod: options.slowPeriod,
        rsiBuyBelow: options.rsiBuyBelow,
        rsiSellAbove: options.rsiSellAbove,
      }),
      initialCash: options.initialCash,
      feeRate: 0.001, // 0.1% brokerage + STT + exchange charges
      slippage: 0.0005, // 0.05% impact cost
      periodsPerYear: 252, // NSE/BSE trading sessions per year
      closeAtEnd: true,
    });

  const activeResult = runSingle(options.strategyId);
  const allStrategyIds: TickwireStrategyId[] = [
    'ema_crossover',
    'sma_swing',
    'rsi_pullback',
    'bollinger_breakout',
  ];

  const strategiesComparison: TickwireStrategySummary[] = allStrategyIds.map(
    (id) =>
      id === options.strategyId
        ? summarizeResult(id, activeResult)
        : summarizeResult(id, runSingle(id))
  );

  const activeSummary = summarizeResult(options.strategyId, activeResult);

  const equityCurve: TickwireEquityPoint[] = activeResult.equity.map((pt) => ({
    dateLabel: formatIstShortDate(pt.time),
    equity: Math.round(pt.equity * 100) / 100,
    returnPercent:
      Math.round(
        ((pt.equity - options.initialCash) / options.initialCash) * 10000
      ) / 100,
  }));

  const trades: TickwireBacktestTrade[] = activeResult.trades
    .slice()
    .reverse()
    .map((t) => ({
      entryDate: formatIstShortDate(t.entryTime),
      exitDate: formatIstShortDate(t.exitTime),
      entryPrice: Math.round(t.entryPrice * 100) / 100,
      exitPrice: Math.round(t.exitPrice * 100) / 100,
      quantity: Math.round(t.quantity * 100) / 100,
      pnl: Math.round(t.pnl * 100) / 100,
      returnPercent: Math.round(t.return * 10000) / 100,
    }));

  const liveSignal = computeLiveTickwireSignal(closedCandles, options.strategyId, {
    fastPeriod: options.fastPeriod,
    slowPeriod: options.slowPeriod,
    rsiBuyBelow: options.rsiBuyBelow,
    rsiSellAbove: options.rsiSellAbove,
  });

  return {
    providerId: provider.id,
    symbol: cleanSymbol,
    exchange: options.exchange,
    strategyId: options.strategyId,
    strategyLabel: STRATEGY_META[options.strategyId].label,
    strategyDescription: STRATEGY_META[options.strategyId].description,
    generatedAt: new Date().toISOString(),
    candleCount: closedCandles.length,
    dataQuality: {
      gaps: qualityReport.gaps.length,
      duplicates: qualityReport.duplicates.length,
      timeframe: tf,
    },
    liveSignal,
    metrics: {
      initialCash: options.initialCash,
      finalEquity: activeSummary.finalEquity,
      totalReturnPercent: activeSummary.totalReturnPercent,
      maxDrawdownPercent: activeSummary.maxDrawdownPercent,
      sharpe: activeSummary.sharpe,
      winRatePercent: activeSummary.winRatePercent,
      trades: activeSummary.trades,
      totalFees: activeSummary.totalFees,
      exposurePercent: activeSummary.exposurePercent,
    },
    params: {
      fastPeriod: options.fastPeriod,
      slowPeriod: options.slowPeriod,
      rsiBuyBelow: options.rsiBuyBelow,
      rsiSellAbove: options.rsiSellAbove,
    },
    equityCurve,
    trades,
    strategiesComparison,
  };
}

import type {
  CandleBar,
  TechnicalAnalysis,
  TechnicalChecklistItem,
  TradeVerdict,
} from '../src/types/trading.ts';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function computeEmaSeries(values: number[], period: number): Array<number | null> {
  const result: Array<number | null> = new Array(values.length).fill(null);
  if (values.length < period) return result;

  let sum = 0;
  for (let i = 0; i < period; i++) {
    sum += values[i];
  }
  let ema = sum / period;
  result[period - 1] = round2(ema);

  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    result[i] = round2(ema);
  }
  return result;
}

export function computeRsiSeries(closes: number[], period = 14): Array<number | null> {
  const result: Array<number | null> = new Array(closes.length).fill(null);
  if (closes.length <= period) return result;

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum += Math.abs(diff);
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  result[period] = avgLoss === 0 ? 100 : round2(100 - 100 / (1 + avgGain / avgLoss));

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    if (avgLoss === 0) {
      result[i] = 100;
    } else {
      const rs = avgGain / avgLoss;
      result[i] = round2(100 - 100 / (1 + rs));
    }
  }
  return result;
}

export function computeAtrSeries(bars: CandleBar[], period = 14): Array<number | null> {
  const result: Array<number | null> = new Array(bars.length).fill(null);
  if (bars.length <= period) return result;

  const trs: number[] = [bars[0].high - bars[0].low];
  for (let i = 1; i < bars.length; i++) {
    const prevClose = bars[i - 1].close;
    const tr = Math.max(
      bars[i].high - bars[i].low,
      Math.abs(bars[i].high - prevClose),
      Math.abs(bars[i].low - prevClose)
    );
    trs.push(tr);
  }

  let atrSum = 0;
  for (let i = 0; i < period; i++) {
    atrSum += trs[i];
  }
  let atr = atrSum / period;
  result[period - 1] = round2(atr);

  for (let i = period; i < bars.length; i++) {
    atr = (atr * (period - 1) + trs[i]) / period;
    result[i] = round2(atr);
  }
  return result;
}

export function computeSuperTrend(
  bars: CandleBar[],
  period = 10,
  multiplier = 3
): { values: Array<number | null>; dirs: Array<'BULLISH' | 'BEARISH' | null> } {
  const values: Array<number | null> = new Array(bars.length).fill(null);
  const dirs: Array<'BULLISH' | 'BEARISH' | null> = new Array(bars.length).fill(null);
  const atrSeries = computeAtrSeries(bars, period);

  let finalUpper = 0;
  let finalLower = 0;
  let prevSuperTrend = 0;
  let isBullish = true;

  for (let i = 0; i < bars.length; i++) {
    const atr = atrSeries[i];
    if (atr === null) continue;

    const hl2 = (bars[i].high + bars[i].low) / 2;
    const basicUpper = hl2 + multiplier * atr;
    const basicLower = hl2 - multiplier * atr;

    if (i === period - 1 || finalUpper === 0) {
      finalUpper = basicUpper;
      finalLower = basicLower;
      isBullish = bars[i].close >= hl2;
      prevSuperTrend = isBullish ? finalLower : finalUpper;
      values[i] = round2(prevSuperTrend);
      dirs[i] = isBullish ? 'BULLISH' : 'BEARISH';
      continue;
    }

    const prevClose = bars[i - 1].close;
    finalUpper =
      basicUpper < finalUpper || prevClose > finalUpper ? basicUpper : finalUpper;
    finalLower =
      basicLower > finalLower || prevClose < finalLower ? basicLower : finalLower;

    if (prevSuperTrend === finalUpper) {
      if (bars[i].close <= finalUpper) {
        isBullish = false;
        prevSuperTrend = finalUpper;
      } else {
        isBullish = true;
        prevSuperTrend = finalLower;
      }
    } else {
      if (bars[i].close >= finalLower) {
        isBullish = true;
        prevSuperTrend = finalLower;
      } else {
        isBullish = false;
        prevSuperTrend = finalUpper;
      }
    }

    // Re-sync cleanly on trend flip
    if (isBullish) {
      prevSuperTrend = finalLower;
    } else {
      prevSuperTrend = finalUpper;
    }

    values[i] = round2(prevSuperTrend);
    dirs[i] = isBullish ? 'BULLISH' : 'BEARISH';
  }

  return { values, dirs };
}

export function attachChartIndicators(bars: CandleBar[]): CandleBar[] {
  const closes = bars.map((b) => b.close);
  const ema20 = computeEmaSeries(closes, 20);
  const ema50 = computeEmaSeries(closes, 50);
  const ema200 = computeEmaSeries(closes, 200);
  const rsi14 = computeRsiSeries(closes, 14);
  const st = computeSuperTrend(bars, 10, 3);

  return bars.map((b, i) => ({
    ...b,
    ema20: ema20[i],
    ema50: ema50[i],
    ema200: ema200[i],
    rsi14: rsi14[i],
    superTrend: st.values[i],
    superTrendDir: st.dirs[i],
  }));
}

export function analyzeDailyTechnicals(
  dailyBars: CandleBar[],
  meta: {
    regularMarketPrice?: number;
    chartPreviousClose?: number;
    fiftyTwoWeekHigh?: number;
    fiftyTwoWeekLow?: number;
  }
): TechnicalAnalysis {
  const bars = dailyBars.filter((b) => b.close > 0);
  if (bars.length < 5) {
    throw new Error('Insufficient historical bars for technical analysis');
  }

  const closes = bars.map((b) => b.close);
  const last = bars[bars.length - 1];
  const prev = bars[bars.length - 2] ?? last;

  const cmp = round2(meta.regularMarketPrice ?? last.close);
  const previousClose = round2(prev.close ?? meta.chartPreviousClose ?? cmp);
  const change = round2(cmp - previousClose);
  const changePercent = previousClose > 0 ? round2((change / previousClose) * 100) : 0;

  const ema20Series = computeEmaSeries(closes, 20);
  const ema50Series = computeEmaSeries(closes, 50);
  const ema200Series = computeEmaSeries(closes, 200);
  const rsiSeries = computeRsiSeries(closes, 14);
  const atrSeries = computeAtrSeries(bars, 14);
  const st = computeSuperTrend(bars, 10, 3);

  // MACD (12, 26, 9)
  const ema12 = computeEmaSeries(closes, 12);
  const ema26 = computeEmaSeries(closes, 26);
  const macdRaw: number[] = [];
  const macdIndices: number[] = [];
  for (let i = 0; i < closes.length; i++) {
    if (ema12[i] !== null && ema26[i] !== null) {
      macdRaw.push((ema12[i] as number) - (ema26[i] as number));
      macdIndices.push(i);
    }
  }
  const signalSub = computeEmaSeries(macdRaw, 9);
  const macdLine = macdRaw.length > 0 ? round2(macdRaw[macdRaw.length - 1]) : null;
  const macdSignal =
    signalSub.length > 0 && signalSub[signalSub.length - 1] !== null
      ? round2(signalSub[signalSub.length - 1] as number)
      : null;
  const macdHist =
    macdLine !== null && macdSignal !== null ? round2(macdLine - macdSignal) : null;

  let crossover: 'BULLISH' | 'BEARISH' | 'NONE' = 'NONE';
  if (macdRaw.length >= 2 && signalSub.length >= 2) {
    const prevM = macdRaw[macdRaw.length - 2];
    const prevS = signalSub[signalSub.length - 2];
    if (prevS !== null && macdLine !== null && macdSignal !== null) {
      if (prevM <= prevS && macdLine > macdSignal) crossover = 'BULLISH';
      else if (prevM >= prevS && macdLine < macdSignal) crossover = 'BEARISH';
    }
  }

  const ema20 = ema20Series[bars.length - 1];
  const ema50 = ema50Series[bars.length - 1];
  const ema200 = ema200Series[bars.length - 1];
  const ema200Past =
    bars.length > 21 ? ema200Series[bars.length - 21] : ema200Series[0];
  const rsi14 = rsiSeries[bars.length - 1];
  const atr14 = atrSeries[bars.length - 1] ?? round2(cmp * 0.02);
  const stValue = st.values[bars.length - 1];
  const stDir = st.dirs[bars.length - 1] ?? 'BULLISH';

  // Volume 20D avg (excluding partial zero volume bars if market just opened)
  const volLookback = bars.slice(-21, -1).filter((b) => b.volume > 0);
  const avgVolume20 =
    volLookback.length > 0
      ? Math.round(volLookback.reduce((acc, b) => acc + b.volume, 0) / volLookback.length)
      : last.volume || 1;
  const volumeRatio = avgVolume20 > 0 ? round2(last.volume / avgVolume20) : 1;

  // 52W High / Low
  const allHighs = bars.map((b) => b.high);
  const allLows = bars.map((b) => b.low);
  const fiftyTwoWeekHigh = round2(
    Math.max(meta.fiftyTwoWeekHigh ?? 0, ...allHighs)
  );
  const fiftyTwoWeekLow = round2(
    meta.fiftyTwoWeekLow && meta.fiftyTwoWeekLow > 0
      ? Math.min(meta.fiftyTwoWeekLow, ...allLows)
      : Math.min(...allLows)
  );

  // 20-day swing high & low
  const recent20 = bars.slice(-20);
  const swingHigh20 = round2(Math.max(...recent20.map((b) => b.high)));
  const swingLow20 = round2(Math.min(...recent20.map((b) => b.low)));

  // Floor Pivots from previous completed session
  const p = round2((prev.high + prev.low + prev.close) / 3);
  const r1 = round2(2 * p - prev.low);
  const s1 = round2(2 * p - prev.high);
  const r2 = round2(p + (prev.high - prev.low));
  const s2 = round2(p - (prev.high - prev.low));

  // Build Super Trader Checklist (7 objective rules)
  const checklist: TechnicalChecklistItem[] = [];
  let bullishPoints = 0;
  let bearishPoints = 0;

  // Rule 1: Long-Term Stage 2 Trend (EMA 200)
  if (ema200 !== null) {
    const ema200Rising = ema200Past !== null ? ema200 >= ema200Past : true;
    if (cmp > ema200 && ema200Rising) {
      bullishPoints += 1;
      checklist.push({
        label: 'Primary Trend (200 EMA)',
        status: 'bullish',
        detail: `Trading ${( ((cmp - ema200) / ema200) * 100 ).toFixed(1)}% above rising 200 EMA (₹${ema200.toLocaleString('en-IN')})`,
      });
    } else if (cmp < ema200) {
      bearishPoints += 1;
      checklist.push({
        label: 'Primary Trend (200 EMA)',
        status: 'bearish',
        detail: `Below 200 EMA (₹${ema200.toLocaleString('en-IN')}) — institutional headwind`,
      });
    } else {
      checklist.push({
        label: 'Primary Trend (200 EMA)',
        status: 'neutral',
        detail: `Above 200 EMA (₹${ema200.toLocaleString('en-IN')}), long-term slope flattening`,
      });
    }
  }

  // Rule 2: Medium-Term Structure (EMA 50 & EMA 20 stack)
  if (ema20 !== null && ema50 !== null) {
    if (cmp > ema20 && ema20 > ema50) {
      bullishPoints += 1;
      checklist.push({
        label: 'Moving Average Stack',
        status: 'bullish',
        detail: `Bullish stack: Price > 20 EMA (₹${ema20.toLocaleString('en-IN')}) > 50 EMA (₹${ema50.toLocaleString('en-IN')})`,
      });
    } else if (cmp < ema20 && cmp < ema50) {
      bearishPoints += 1;
      checklist.push({
        label: 'Moving Average Stack',
        status: 'bearish',
        detail: `Weak structure: Price below both 20 EMA & 50 EMA`,
      });
    } else {
      checklist.push({
        label: 'Moving Average Stack',
        status: 'neutral',
        detail: `Consolidating around 20/50 EMA zone (₹${ema20.toLocaleString('en-IN')} / ₹${ema50.toLocaleString('en-IN')})`,
      });
    }
  }

  // Rule 3: SuperTrend (10, 3)
  if (stDir === 'BULLISH') {
    bullishPoints += 1;
    checklist.push({
      label: 'SuperTrend (10, 3)',
      status: 'bullish',
      detail: `Active Buy regime with trailing support at ₹${(stValue ?? cmp).toLocaleString('en-IN')}`,
    });
  } else {
    bearishPoints += 1;
    checklist.push({
      label: 'SuperTrend (10, 3)',
      status: 'bearish',
      detail: `Active Sell regime with overhead resistance at ₹${(stValue ?? cmp).toLocaleString('en-IN')}`,
    });
  }

  // Rule 4: RSI (14) Momentum Sweet Spot
  if (rsi14 !== null) {
    if (rsi14 >= 55 && rsi14 <= 72) {
      bullishPoints += 1;
      checklist.push({
        label: 'RSI (14) Momentum',
        status: 'bullish',
        detail: `RSI at ${rsi14.toFixed(1)} — institutional momentum zone (55–72)`,
      });
    } else if (rsi14 > 72) {
      checklist.push({
        label: 'RSI (14) Momentum',
        status: 'neutral',
        detail: `RSI overextended at ${rsi14.toFixed(1)} (>72) — avoid chasing, wait for pullback`,
      });
    } else if (rsi14 < 40) {
      bearishPoints += 1;
      checklist.push({
        label: 'RSI (14) Momentum',
        status: 'bearish',
        detail: `RSI weak at ${rsi14.toFixed(1)} (<40) — sellers in control`,
      });
    } else {
      checklist.push({
        label: 'RSI (14) Momentum',
        status: 'neutral',
        detail: `RSI neutral at ${rsi14.toFixed(1)} — awaiting directional impulse`,
      });
    }
  }

  // Rule 5: MACD Histogram & Impulse
  if (macdLine !== null && macdSignal !== null) {
    if (macdLine > macdSignal && (macdHist ?? 0) > 0) {
      bullishPoints += 1;
      checklist.push({
        label: 'MACD (12, 26, 9)',
        status: 'bullish',
        detail:
          crossover === 'BULLISH'
            ? `Fresh bullish crossover (${macdLine.toFixed(1)} > ${macdSignal.toFixed(1)})`
            : `Positive momentum spread (+${(macdHist ?? 0).toFixed(1)})`,
      });
    } else {
      bearishPoints += 1;
      checklist.push({
        label: 'MACD (12, 26, 9)',
        status: 'bearish',
        detail:
          crossover === 'BEARISH'
            ? `Fresh bearish crossover (${macdLine.toFixed(1)} < ${macdSignal.toFixed(1)})`
            : `Negative MACD spread (${(macdHist ?? 0).toFixed(1)})`,
      });
    }
  }

  // Rule 6: Volume Confirmation
  if (volumeRatio >= 1.3 && changePercent > 0) {
    bullishPoints += 1;
    checklist.push({
      label: 'Volume Footprint',
      status: 'bullish',
      detail: `${volumeRatio.toFixed(2)}x 20D avg volume on up-move — accumulation confirmed`,
    });
  } else if (volumeRatio >= 1.3 && changePercent < -0.5) {
    bearishPoints += 1;
    checklist.push({
      label: 'Volume Footprint',
      status: 'bearish',
      detail: `${volumeRatio.toFixed(2)}x heavy volume on decline — distribution warning`,
    });
  } else {
    checklist.push({
      label: 'Volume Footprint',
      status: 'neutral',
      detail: `${volumeRatio.toFixed(2)}x vs 20D average (${avgVolume20.toLocaleString('en-IN')} sh)`,
    });
  }

  // Rule 7: 52-Week High Proximity (Minervini Leadership Rule)
  const distFrom52High = fiftyTwoWeekHigh > 0 ? ((fiftyTwoWeekHigh - cmp) / fiftyTwoWeekHigh) * 100 : 0;
  if (distFrom52High <= 12) {
    bullishPoints += 1;
    checklist.push({
      label: '52-Week Leadership',
      status: 'bullish',
      detail: `Within ${distFrom52High.toFixed(1)}% of 52W High (₹${fiftyTwoWeekHigh.toLocaleString('en-IN')})`,
    });
  } else if (distFrom52High >= 30) {
    bearishPoints += 1;
    checklist.push({
      label: '52-Week Leadership',
      status: 'bearish',
      detail: `Lagging ${distFrom52High.toFixed(1)}% below 52W High — heavy overhead supply`,
    });
  } else {
    checklist.push({
      label: '52-Week Leadership',
      status: 'neutral',
      detail: `${distFrom52High.toFixed(1)}% off 52W High (₹${fiftyTwoWeekHigh.toLocaleString('en-IN')})`,
    });
  }

  const totalRules = checklist.length;

  // Stage classification
  let trendStage = 'Stage 1 · Basing';
  if (ema50 !== null && ema200 !== null) {
    if (cmp > ema50 && ema50 > ema200) trendStage = 'Stage 2 · Advancing';
    else if (cmp < ema50 && cmp > ema200) trendStage = 'Stage 3 · Topping / Pullback';
    else if (cmp < ema50 && ema50 < ema200) trendStage = 'Stage 4 · Declining';
  }

  // Determine Verdict & Setup Type
  let verdict: TradeVerdict = 'HOLD / WAIT';
  let setupType = 'Range Consolidation';

  if (bullishPoints >= 5 && stDir === 'BULLISH' && (rsi14 ?? 50) <= 74) {
    verdict = 'STRONG BUY';
    setupType =
      distFrom52High <= 5
        ? 'Stage 2 Breakout Leadership'
        : 'Aligned Momentum Continuation';
  } else if (bullishPoints >= 4 && (rsi14 ?? 50) <= 72) {
    verdict = 'ACCUMULATE';
    setupType =
      ema20 !== null && Math.abs(cmp - ema20) / cmp <= 0.025
        ? 'EMA 20 Pullback Entry'
        : 'Constructive Stage 2 Setup';
  } else if (bullishPoints >= 3 && (rsi14 ?? 50) > 74) {
    verdict = 'TRIM / SELL';
    setupType = 'Overextended Momentum · Book Partial';
  } else if (bearishPoints >= 5 && stDir === 'BEARISH') {
    verdict = 'AVOID / SHORT';
    setupType = 'Stage 4 Distribution Breakdown';
  } else if (bearishPoints >= 4) {
    verdict = 'TRIM / SELL';
    setupType = 'Momentum Breakdown Warning';
  } else if ((rsi14 ?? 50) < 32 && ema200 !== null && cmp > ema200 * 0.95) {
    verdict = 'HOLD / WAIT';
    setupType = 'Oversold Support Watch';
  }

  // Compute exact Entry Zone, Stop Loss, and Targets
  const safeAtr = Math.max(atr14, cmp * 0.012);
  let entryLow = round2(ema20 !== null && cmp > ema20 ? Math.max(ema20, cmp - safeAtr * 0.6) : cmp - safeAtr * 0.4);
  let entryHigh = round2(cmp + safeAtr * 0.25);
  let triggerText = `Buy on strength above ₹${round2(cmp).toLocaleString('en-IN')} or pullback to ₹${entryLow.toLocaleString('en-IN')}`;

  if (verdict === 'STRONG BUY') {
    entryLow = round2(Math.min(cmp, cmp - safeAtr * 0.35));
    entryHigh = round2(Math.max(cmp * 1.01, swingHigh20));
    triggerText = `Enter between ₹${entryLow.toLocaleString('en-IN')}–₹${entryHigh.toLocaleString('en-IN')} with volume above 1.3x`;
  } else if (verdict === 'ACCUMULATE') {
    const anchor = ema20 !== null ? Math.min(cmp, ema20 * 1.01) : cmp * 0.985;
    entryLow = round2(anchor - safeAtr * 0.35);
    entryHigh = round2(cmp);
    triggerText = `Accumulate dips toward 20 EMA (₹${(ema20 ?? cmp).toLocaleString('en-IN')})`;
  } else if (verdict === 'TRIM / SELL' || verdict === 'AVOID / SHORT') {
    entryLow = round2(s1);
    entryHigh = round2(ema20 ?? cmp);
    triggerText =
      verdict === 'TRIM / SELL'
        ? `Book gains / trail stop tight below ₹${round2(cmp - safeAtr * 0.8).toLocaleString('en-IN')}`
        : `Avoid longs until close back above ₹${round2(ema50 ?? r1).toLocaleString('en-IN')}`;
  }

  // Stop Loss: tighter of SuperTrend / 1.5x ATR / 20D Swing Low (capped reasonably between 2.5% and 8% for swing trades)
  const rawSl =
    stDir === 'BULLISH' && stValue !== null && stValue < cmp
      ? Math.max(stValue, cmp - safeAtr * 2.2)
      : cmp - safeAtr * 1.6;
  const maxAllowedLoss = cmp * 0.92; // max 8% stop
  const minAllowedLoss = cmp * 0.975; // at least 2.5% breathing room
  const stopLossPrice =
    verdict === 'AVOID / SHORT'
      ? round2(Math.min(cmp * 1.06, Math.max(cmp * 1.025, stValue ?? cmp + safeAtr * 1.5)))
      : round2(Math.min(minAllowedLoss, Math.max(maxAllowedLoss, rawSl)));

  const slPercent = round2(Math.abs((cmp - stopLossPrice) / cmp) * 100);
  const riskPerShare = Math.max(cmp * 0.015, Math.abs(cmp - stopLossPrice));

  const t1 =
    verdict === 'AVOID / SHORT'
      ? round2(cmp - riskPerShare * 2)
      : round2(Math.max(cmp + riskPerShare * 2, r1));
  const t2 =
    verdict === 'AVOID / SHORT'
      ? round2(cmp - riskPerShare * 3.5)
      : round2(Math.max(t1 + riskPerShare * 1.2, cmp + riskPerShare * 3.2));

  const t1Percent = round2(((t1 - cmp) / cmp) * 100);
  const t2Percent = round2(((t2 - cmp) / cmp) * 100);
  const riskReward = round2(Math.abs(t1 - cmp) / riskPerShare);

  return {
    cmp,
    previousClose,
    change,
    changePercent,
    dayHigh: round2(last.high),
    dayLow: round2(last.low),
    fiftyTwoWeekHigh,
    fiftyTwoWeekLow,
    volume: Math.round(last.volume),
    avgVolume20,
    volumeRatio,
    ema20,
    ema50,
    ema200,
    rsi14,
    macd: {
      line: macdLine,
      signal: macdSignal,
      histogram: macdHist,
      crossover,
    },
    superTrend: {
      value: stValue,
      direction: stDir,
    },
    atr14: round2(safeAtr),
    pivots: {
      pivot: p,
      r1,
      r2,
      s1,
      s2,
    },
    swingHigh20,
    swingLow20,
    trendStage,
    setupType,
    verdict,
    bullishCount: bullishPoints,
    totalRules,
    entryZone: {
      low: entryLow,
      high: entryHigh,
      trigger: triggerText,
    },
    stopLoss: {
      price: stopLossPrice,
      percentFromCmp: slPercent,
      rationale:
        stDir === 'BULLISH'
          ? `Below SuperTrend & ${round2(safeAtr * 1.5)} ATR volatility buffer`
          : `Capital protection stop (${slPercent.toFixed(1)}% risk threshold)`,
    },
    targets: {
      t1,
      t2,
      t1Percent,
      t2Percent,
      riskReward,
    },
    checklist,
  };
}

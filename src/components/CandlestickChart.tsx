import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CandlestickChart as CandleIcon, TrendingUp } from 'lucide-react';
import type { CandleBar, TechnicalAnalysis } from '../types/trading';
import { formatIndianVolume, formatINR } from '../utils/format';

interface CandlestickChartProps {
  candles: CandleBar[];
  technicals: TechnicalAnalysis;
  symbol: string;
  isDark: boolean;
}

type ChartMode = 'candles' | 'area';
type ZoomWindow = 'ALL' | '60' | '30';

function formatCandleDateTime(bar: CandleBar): string {
  if (bar.dateTimeLabel) return bar.dateTimeLabel;
  const d = new Date(bar.time * 1000);
  const hasIntradayTime = bar.dateLabel.includes(':');
  if (hasIntradayTime) {
    return `${d.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })} IST`;
  }
  return `${d.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })} · 15:30 IST`;
}

function formatCompactAxisDateTime(bar: CandleBar): string {
  const d = new Date(bar.time * 1000);
  if (bar.dateLabel.includes(':')) {
    return d.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }
  return d.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: '2-digit',
  });
}

export const CandlestickChart: React.FC<CandlestickChartProps> = ({
  candles,
  technicals,
  symbol,
  isDark,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(840);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [pointerY, setPointerY] = useState<number | null>(null);

  const [chartMode, setChartMode] = useState<ChartMode>('candles');
  const [zoomWindow, setZoomWindow] = useState<ZoomWindow>('ALL');
  const [showEma20, setShowEma20] = useState(true);
  const [showEma50, setShowEma50] = useState(true);
  const [showEma200, setShowEma200] = useState(true);
  const [showSuperTrend, setShowSuperTrend] = useState(true);
  const [showTradeLevels, setShowTradeLevels] = useState(true);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 200) setWidth(w);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const visibleCandles = useMemo(() => {
    if (zoomWindow === '30' && candles.length > 30) {
      return candles.slice(-30);
    }
    if (zoomWindow === '60' && candles.length > 60) {
      return candles.slice(-60);
    }
    return candles;
  }, [candles, zoomWindow]);

  const height = 468;
  const paddingLeft = 14;
  const paddingRight = 84;
  const topPad = 18;
  const priceHeight = 272;
  const volTop = topPad + priceHeight + 14;
  const volHeight = 52;
  const rsiTop = volTop + volHeight + 16;
  const rsiHeight = 64;
  const plotWidth = Math.max(200, width - paddingLeft - paddingRight);

  const chartMath = useMemo(() => {
    if (visibleCandles.length === 0) return null;

    let minPrice = Infinity;
    let maxPrice = -Infinity;
    let maxVol = 1;

    for (const c of visibleCandles) {
      if (c.low < minPrice) minPrice = c.low;
      if (c.high > maxPrice) maxPrice = c.high;
      if (showEma20 && c.ema20) {
        minPrice = Math.min(minPrice, c.ema20);
        maxPrice = Math.max(maxPrice, c.ema20);
      }
      if (showEma50 && c.ema50) {
        minPrice = Math.min(minPrice, c.ema50);
        maxPrice = Math.max(maxPrice, c.ema50);
      }
      if (showEma200 && c.ema200) {
        minPrice = Math.min(minPrice, c.ema200);
        maxPrice = Math.max(maxPrice, c.ema200);
      }
      if (showSuperTrend && c.superTrend) {
        minPrice = Math.min(minPrice, c.superTrend);
        maxPrice = Math.max(maxPrice, c.superTrend);
      }
      if (c.volume > maxVol) maxVol = c.volume;
    }

    if (showTradeLevels) {
      const span = maxPrice - minPrice || technicals.cmp * 0.1;
      if (technicals.stopLoss.price > minPrice - span * 0.4) {
        minPrice = Math.min(minPrice, technicals.stopLoss.price);
      }
      if (technicals.targets.t1 < maxPrice + span * 0.4) {
        maxPrice = Math.max(maxPrice, technicals.targets.t1);
      }
    }

    const rawRange = Math.max(0.01, maxPrice - minPrice);
    minPrice -= rawRange * 0.07;
    maxPrice += rawRange * 0.07;
    const priceSpan = maxPrice - minPrice;

    const yForPrice = (p: number) =>
      topPad + ((maxPrice - p) / priceSpan) * priceHeight;
    const priceForY = (y: number) =>
      maxPrice - ((y - topPad) / priceHeight) * priceSpan;
    const xForIndex = (i: number) =>
      paddingLeft + ((i + 0.5) / visibleCandles.length) * plotWidth;
    const yForRsi = (r: number) =>
      rsiTop + ((100 - Math.max(0, Math.min(100, r))) / 100) * rsiHeight;

    const step = plotWidth / visibleCandles.length;
    const candleWidth = Math.max(2.2, Math.min(12, step * 0.66));

    const buildLinePath = (getter: (c: CandleBar) => number | null | undefined) => {
      let d = '';
      let started = false;
      visibleCandles.forEach((c, idx) => {
        const val = getter(c);
        if (val === null || val === undefined) {
          started = false;
          return;
        }
        const x = xForIndex(idx).toFixed(1);
        const y = yForPrice(val).toFixed(1);
        d += started ? ` L ${x} ${y}` : `M ${x} ${y}`;
        started = true;
      });
      return d;
    };

    const closeLinePath = buildLinePath((c) => c.close);
    const firstX = xForIndex(0).toFixed(1);
    const lastX = xForIndex(visibleCandles.length - 1).toFixed(1);
    const baseBottomY = (topPad + priceHeight).toFixed(1);
    const closeAreaPath = closeLinePath
      ? `${closeLinePath} L ${lastX} ${baseBottomY} L ${firstX} ${baseBottomY} Z`
      : '';

    const buildSuperTrendSegments = () => {
      const segs: Array<{ d: string; dir: 'BULLISH' | 'BEARISH' }> = [];
      let curDir: 'BULLISH' | 'BEARISH' | null = null;
      let curPath = '';
      visibleCandles.forEach((c, idx) => {
        if (!c.superTrend || !c.superTrendDir) {
          if (curPath && curDir) segs.push({ d: curPath, dir: curDir });
          curDir = null;
          curPath = '';
          return;
        }
        const x = xForIndex(idx).toFixed(1);
        const y = yForPrice(c.superTrend).toFixed(1);
        if (c.superTrendDir !== curDir) {
          if (curPath && curDir) segs.push({ d: curPath, dir: curDir });
          curDir = c.superTrendDir;
          curPath = `M ${x} ${y}`;
        } else {
          curPath += ` L ${x} ${y}`;
        }
      });
      if (curPath && curDir) segs.push({ d: curPath, dir: curDir });
      return segs;
    };

    const signalMarkers: Array<{ idx: number; type: 'BUY' | 'SELL'; price: number }> = [];
    for (let i = 1; i < visibleCandles.length; i++) {
      const prev = visibleCandles[i - 1];
      const cur = visibleCandles[i];
      if (prev.superTrendDir && cur.superTrendDir && prev.superTrendDir !== cur.superTrendDir) {
        signalMarkers.push({
          idx: i,
          type: cur.superTrendDir === 'BULLISH' ? 'BUY' : 'SELL',
          price: cur.superTrendDir === 'BULLISH' ? cur.low : cur.high,
        });
      }
    }

    const buildRsiPath = () => {
      let d = '';
      let started = false;
      visibleCandles.forEach((c, idx) => {
        if (c.rsi14 === null || c.rsi14 === undefined) {
          started = false;
          return;
        }
        const x = xForIndex(idx).toFixed(1);
        const y = yForRsi(c.rsi14).toFixed(1);
        d += started ? ` L ${x} ${y}` : `M ${x} ${y}`;
        started = true;
      });
      return d;
    };

    const priceTicks: number[] = [];
    for (let i = 0; i <= 5; i++) {
      priceTicks.push(minPrice + (priceSpan * i) / 5);
    }

    const xTickIndices: number[] = [];
    const tickCount = Math.min(6, visibleCandles.length);
    for (let i = 0; i < tickCount; i++) {
      const idx = Math.round((i * (visibleCandles.length - 1)) / Math.max(1, tickCount - 1));
      if (!xTickIndices.includes(idx)) xTickIndices.push(idx);
    }

    const firstClose = visibleCandles[0].close;
    const lastClose = visibleCandles[visibleCandles.length - 1].close;
    const periodPositive = lastClose >= firstClose;

    return {
      minPrice,
      maxPrice,
      maxVol,
      step,
      candleWidth,
      yForPrice,
      priceForY,
      xForIndex,
      yForRsi,
      closeLinePath,
      closeAreaPath,
      periodPositive,
      ema20Path: buildLinePath((c) => c.ema20),
      ema50Path: buildLinePath((c) => c.ema50),
      ema200Path: buildLinePath((c) => c.ema200),
      superTrendSegs: buildSuperTrendSegments(),
      signalMarkers,
      rsiPath: buildRsiPath(),
      priceTicks,
      xTickIndices,
    };
  }, [
    visibleCandles,
    technicals,
    plotWidth,
    showEma20,
    showEma50,
    showEma200,
    showSuperTrend,
    showTradeLevels,
  ]);

  const activeIdx =
    hoverIdx !== null && visibleCandles[hoverIdx]
      ? hoverIdx
      : visibleCandles.length - 1;
  const activeBar = visibleCandles[activeIdx];
  const prevBar = activeIdx > 0 ? visibleCandles[activeIdx - 1] : activeBar;
  const barChange = activeBar && prevBar ? activeBar.close - prevBar.close : 0;
  const barChangePct =
    activeBar && prevBar && prevBar.close > 0 ? (barChange / prevBar.close) * 100 : 0;

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!chartMath || visibleCandles.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const scaleX = width / Math.max(1, rect.width);
    const scaleY = height / Math.max(1, rect.height);
    const x = (e.clientX - rect.left) * scaleX - paddingLeft;
    const y = (e.clientY - rect.top) * scaleY;
    if (x < 0 || x > plotWidth) {
      setHoverIdx(null);
      setPointerY(null);
      return;
    }
    const idx = Math.max(0, Math.min(visibleCandles.length - 1, Math.floor(x / chartMath.step)));
    setHoverIdx(idx);
    if (y >= topPad && y <= topPad + priceHeight) {
      setPointerY(y);
    } else {
      setPointerY(null);
    }
  };

  const gridStroke = isDark ? '#1E293B' : '#E2E8F0';
  const axisText = isDark ? '#94A3B8' : '#64748B';
  const bullColor = '#16A34A';
  const bearColor = '#DC2626';

  const hoverPriceValue =
    hoverIdx !== null && chartMath && activeBar
      ? pointerY !== null
        ? chartMath.priceForY(pointerY)
        : activeBar.close
      : null;

  return (
    <div className="flex flex-col">
      {/* Chart Header Strip: Live Price + Date & Time + Chart Mode + Indicator Toggles */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-900 dark:text-slate-100">{symbol}</span>
            <span className="text-slate-400">·</span>
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {activeBar ? formatCandleDateTime(activeBar) : '—'}
            </span>
          </div>

          {activeBar && (
            <>
              <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {formatINR(activeBar.close)}
              </span>
              <span
                className={`font-semibold ${
                  barChange >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {barChange >= 0 ? '+' : ''}
                {barChange.toFixed(2)} ({barChangePct >= 0 ? '+' : ''}
                {barChangePct.toFixed(2)}%)
              </span>
              <span className="hidden sm:inline">
                O <strong className="text-slate-900 dark:text-slate-100">{formatINR(activeBar.open)}</strong>
              </span>
              <span className="hidden sm:inline">
                H <strong className="text-slate-900 dark:text-slate-100">{formatINR(activeBar.high)}</strong>
              </span>
              <span className="hidden sm:inline">
                L <strong className="text-slate-900 dark:text-slate-100">{formatINR(activeBar.low)}</strong>
              </span>
              <span>
                Vol <strong className="text-slate-900 dark:text-slate-100">{formatIndianVolume(activeBar.volume)}</strong>
              </span>
              {activeBar.rsi14 !== null && activeBar.rsi14 !== undefined && (
                <span>
                  RSI <strong className="text-slate-900 dark:text-slate-100">{activeBar.rsi14.toFixed(1)}</strong>
                </span>
              )}
            </>
          )}
        </div>

        {/* Mode, Zoom & Indicator toggles */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded border border-slate-200 dark:border-slate-700 mr-1">
            <button
              type="button"
              onClick={() => setChartMode('candles')}
              className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                chartMode === 'candles'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <CandleIcon className="w-3.5 h-3.5" />
              Candles
            </button>
            <button
              type="button"
              onClick={() => setChartMode('area')}
              className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                chartMode === 'area'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              Price Trend
            </button>
          </div>

          {candles.length > 35 && (
            <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded border border-slate-200 dark:border-slate-700 mr-1">
              {(['ALL', '60', '30'] as const).map((zw) => (
                <button
                  key={zw}
                  type="button"
                  onClick={() => setZoomWindow(zw)}
                  className={`px-2 py-1 text-[11px] font-mono font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    zoomWindow === zw
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {zw === 'ALL' ? 'Fit' : `${zw}B`}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowEma20((v) => !v)}
            className={`px-2 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
              showEma20
                ? 'bg-sky-50 border-sky-300 text-sky-800 dark:bg-sky-950/50 dark:border-sky-700 dark:text-sky-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
            }`}
          >
            EMA 20
          </button>
          <button
            type="button"
            onClick={() => setShowEma50((v) => !v)}
            className={`px-2 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
              showEma50
                ? 'bg-amber-50 border-amber-300 text-amber-800 dark:bg-amber-950/50 dark:border-amber-700 dark:text-amber-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
            }`}
          >
            EMA 50
          </button>
          <button
            type="button"
            onClick={() => setShowEma200((v) => !v)}
            className={`px-2 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
              showEma200
                ? 'bg-indigo-50 border-indigo-300 text-indigo-800 dark:bg-indigo-950/50 dark:border-indigo-700 dark:text-indigo-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
            }`}
          >
            EMA 200
          </button>
          <button
            type="button"
            onClick={() => setShowSuperTrend((v) => !v)}
            className={`px-2 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
              showSuperTrend
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-950/50 dark:border-emerald-700 dark:text-emerald-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
            }`}
          >
            SuperTrend
          </button>
          <button
            type="button"
            onClick={() => setShowTradeLevels((v) => !v)}
            className={`px-2 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
              showTradeLevels
                ? 'bg-slate-900 border-slate-900 text-white dark:bg-slate-100 dark:border-slate-100 dark:text-slate-900'
                : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
            }`}
          >
            SL / Target
          </button>
        </div>
      </div>

      {/* Interactive SVG Chart Canvas */}
      <div ref={containerRef} className="relative w-full select-none">
        {chartMath ? (
          <svg
            width={width}
            height={height}
            viewBox={`0 0 ${width} ${height}`}
            className="block w-full cursor-crosshair"
            onPointerMove={handlePointerMove}
            onPointerLeave={() => {
              setHoverIdx(null);
              setPointerY(null);
            }}
          >
            <defs>
              <linearGradient id="priceAreaFill" x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="0%"
                  stopColor={chartMath.periodPositive ? '#16A34A' : '#DC2626'}
                  stopOpacity={isDark ? 0.28 : 0.2}
                />
                <stop
                  offset="100%"
                  stopColor={chartMath.periodPositive ? '#16A34A' : '#DC2626'}
                  stopOpacity={0.01}
                />
              </linearGradient>
            </defs>

            {/* Vertical Date/Time Grid Lines */}
            {chartMath.xTickIndices.map((idx) => {
              const x = chartMath.xForIndex(idx);
              return (
                <line
                  key={`vx-${idx}`}
                  x1={x}
                  x2={x}
                  y1={topPad}
                  y2={rsiTop + rsiHeight}
                  stroke={gridStroke}
                  strokeWidth={0.75}
                  opacity={0.55}
                />
              );
            })}

            {/* Horizontal Price Grid */}
            {chartMath.priceTicks.map((tick, idx) => {
              const y = chartMath.yForPrice(tick);
              return (
                <g key={idx}>
                  <line
                    x1={paddingLeft}
                    x2={paddingLeft + plotWidth}
                    y1={y}
                    y2={y}
                    stroke={gridStroke}
                    strokeDasharray="3 3"
                  />
                  <text
                    x={paddingLeft + plotWidth + 8}
                    y={y + 4}
                    fill={axisText}
                    fontSize={11}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    ₹{tick.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </text>
                </g>
              );
            })}

            {/* Shaded Super Trader Entry Zone */}
            {showTradeLevels &&
              technicals.entryZone.high >= chartMath.minPrice &&
              technicals.entryZone.low <= chartMath.maxPrice && (
                <rect
                  x={paddingLeft}
                  y={Math.max(topPad, chartMath.yForPrice(technicals.entryZone.high))}
                  width={plotWidth}
                  height={Math.max(
                    3,
                    Math.min(topPad + priceHeight, chartMath.yForPrice(technicals.entryZone.low)) -
                      Math.max(topPad, chartMath.yForPrice(technicals.entryZone.high))
                  )}
                  fill="#0284C7"
                  opacity={isDark ? 0.1 : 0.08}
                />
              )}

            {/* Trade Level Lines (Stop Loss & Target 1) */}
            {showTradeLevels && (
              <>
                {technicals.stopLoss.price >= chartMath.minPrice &&
                  technicals.stopLoss.price <= chartMath.maxPrice && (
                    <g>
                      <line
                        x1={paddingLeft}
                        x2={paddingLeft + plotWidth}
                        y1={chartMath.yForPrice(technicals.stopLoss.price)}
                        y2={chartMath.yForPrice(technicals.stopLoss.price)}
                        stroke="#DC2626"
                        strokeWidth={1.25}
                        strokeDasharray="5 4"
                      />
                      <rect
                        x={paddingLeft + plotWidth + 4}
                        y={chartMath.yForPrice(technicals.stopLoss.price) - 9}
                        width={76}
                        height={18}
                        rx={3}
                        fill="#DC2626"
                      />
                      <text
                        x={paddingLeft + plotWidth + 9}
                        y={chartMath.yForPrice(technicals.stopLoss.price) + 4}
                        fill="#FFFFFF"
                        fontSize={10}
                        fontWeight={600}
                        fontFamily="JetBrains Mono, monospace"
                      >
                        SL ₹{technicals.stopLoss.price.toFixed(0)}
                      </text>
                    </g>
                  )}

                {technicals.targets.t1 >= chartMath.minPrice &&
                  technicals.targets.t1 <= chartMath.maxPrice && (
                    <g>
                      <line
                        x1={paddingLeft}
                        x2={paddingLeft + plotWidth}
                        y1={chartMath.yForPrice(technicals.targets.t1)}
                        y2={chartMath.yForPrice(technicals.targets.t1)}
                        stroke="#16A34A"
                        strokeWidth={1.25}
                        strokeDasharray="5 4"
                      />
                      <rect
                        x={paddingLeft + plotWidth + 4}
                        y={chartMath.yForPrice(technicals.targets.t1) - 9}
                        width={76}
                        height={18}
                        rx={3}
                        fill="#16A34A"
                      />
                      <text
                        x={paddingLeft + plotWidth + 9}
                        y={chartMath.yForPrice(technicals.targets.t1) + 4}
                        fill="#FFFFFF"
                        fontSize={10}
                        fontWeight={600}
                        fontFamily="JetBrains Mono, monospace"
                      >
                        T1 ₹{technicals.targets.t1.toFixed(0)}
                      </text>
                    </g>
                  )}
              </>
            )}

            {/* Price Curve (Area Mode) OR Candlesticks (Candle Mode) */}
            {chartMode === 'area' ? (
              <>
                {chartMath.closeAreaPath && (
                  <path d={chartMath.closeAreaPath} fill="url(#priceAreaFill)" />
                )}
                {chartMath.closeLinePath && (
                  <path
                    d={chartMath.closeLinePath}
                    fill="none"
                    stroke={chartMath.periodPositive ? bullColor : bearColor}
                    strokeWidth={2.2}
                  />
                )}
              </>
            ) : null}

            {visibleCandles.map((c, idx) => {
              const cx = chartMath.xForIndex(idx);
              const isUp = c.close >= c.open;
              const color = isUp ? bullColor : bearColor;
              const yHigh = chartMath.yForPrice(c.high);
              const yLow = chartMath.yForPrice(c.low);
              const yOpen = chartMath.yForPrice(c.open);
              const yClose = chartMath.yForPrice(c.close);
              const bodyTop = Math.min(yOpen, yClose);
              const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));

              const volH = Math.max(1, (c.volume / chartMath.maxVol) * volHeight);
              const volY = volTop + volHeight - volH;
              const isHovered = hoverIdx === idx;

              return (
                <g key={c.time + '-' + idx}>
                  {chartMode === 'candles' && (
                    <>
                      <line
                        x1={cx}
                        x2={cx}
                        y1={yHigh}
                        y2={yLow}
                        stroke={color}
                        strokeWidth={isHovered ? 1.8 : 1.2}
                      />
                      <rect
                        x={cx - chartMath.candleWidth / 2}
                        y={bodyTop}
                        width={chartMath.candleWidth}
                        height={bodyH}
                        fill={color}
                        rx={0.5}
                      />
                    </>
                  )}
                  <rect
                    x={cx - chartMath.candleWidth / 2}
                    y={volY}
                    width={chartMath.candleWidth}
                    height={volH}
                    fill={color}
                    opacity={isHovered ? 0.8 : 0.38}
                  />
                </g>
              );
            })}

            {/* Moving Averages & SuperTrend */}
            {showEma200 && chartMath.ema200Path && (
              <path
                d={chartMath.ema200Path}
                fill="none"
                stroke="#6366F1"
                strokeWidth={1.6}
              />
            )}
            {showEma50 && chartMath.ema50Path && (
              <path
                d={chartMath.ema50Path}
                fill="none"
                stroke="#D97706"
                strokeWidth={1.5}
              />
            )}
            {showEma20 && chartMath.ema20Path && (
              <path
                d={chartMath.ema20Path}
                fill="none"
                stroke="#0284C7"
                strokeWidth={1.5}
              />
            )}
            {showSuperTrend &&
              chartMath.superTrendSegs.map((seg, idx) => (
                <path
                  key={idx}
                  d={seg.d}
                  fill="none"
                  stroke={seg.dir === 'BULLISH' ? '#16A34A' : '#DC2626'}
                  strokeWidth={1.6}
                  strokeDasharray="2 2"
                />
              ))}

            {/* SuperTrend Buy / Sell Crossover Arrows */}
            {showSuperTrend &&
              chartMath.signalMarkers.map((m, idx) => {
                const cx = chartMath.xForIndex(m.idx);
                const baseY = chartMath.yForPrice(m.price);
                const isBuy = m.type === 'BUY';
                const cy = isBuy
                  ? Math.min(topPad + priceHeight - 10, baseY + 14)
                  : Math.max(topPad + 10, baseY - 14);
                return (
                  <g key={`sig-${idx}`} pointerEvents="none">
                    <circle
                      cx={cx}
                      cy={cy}
                      r={7}
                      fill={isBuy ? '#16A34A' : '#DC2626'}
                      opacity={0.92}
                    />
                    <text
                      x={cx}
                      y={cy + 3.5}
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize={9}
                      fontWeight={700}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {isBuy ? 'B' : 'S'}
                    </text>
                  </g>
                );
              })}

            {/* Current Market Price Tag */}
            {technicals.cmp >= chartMath.minPrice && technicals.cmp <= chartMath.maxPrice && (
              <g>
                <line
                  x1={paddingLeft}
                  x2={paddingLeft + plotWidth}
                  y1={chartMath.yForPrice(technicals.cmp)}
                  y2={chartMath.yForPrice(technicals.cmp)}
                  stroke={isDark ? '#E2E8F0' : '#0F172A'}
                  strokeWidth={1}
                  strokeDasharray="2 2"
                  opacity={0.65}
                />
                <rect
                  x={paddingLeft + plotWidth + 4}
                  y={chartMath.yForPrice(technicals.cmp) - 10}
                  width={76}
                  height={20}
                  rx={3}
                  fill={isDark ? '#F8FAFC' : '#0F172A'}
                />
                <text
                  x={paddingLeft + plotWidth + 9}
                  y={chartMath.yForPrice(technicals.cmp) + 4}
                  fill={isDark ? '#0F172A' : '#FFFFFF'}
                  fontSize={10.5}
                  fontWeight={700}
                  fontFamily="JetBrains Mono, monospace"
                >
                  ₹{technicals.cmp.toFixed(1)}
                </text>
              </g>
            )}

            {/* Volume Pane */}
            <line
              x1={paddingLeft}
              x2={paddingLeft + plotWidth}
              y1={volTop}
              y2={volTop}
              stroke={gridStroke}
            />
            <text
              x={paddingLeft + 4}
              y={volTop + 12}
              fill={axisText}
              fontSize={10}
              fontFamily="JetBrains Mono, monospace"
            >
              VOL
            </text>

            {/* RSI Sub-Pane */}
            <line
              x1={paddingLeft}
              x2={paddingLeft + plotWidth}
              y1={rsiTop}
              y2={rsiTop}
              stroke={gridStroke}
            />
            <line
              x1={paddingLeft}
              x2={paddingLeft + plotWidth}
              y1={chartMath.yForRsi(70)}
              y2={chartMath.yForRsi(70)}
              stroke="#DC2626"
              strokeDasharray="3 3"
              opacity={0.45}
            />
            <line
              x1={paddingLeft}
              x2={paddingLeft + plotWidth}
              y1={chartMath.yForRsi(30)}
              y2={chartMath.yForRsi(30)}
              stroke="#16A34A"
              strokeDasharray="3 3"
              opacity={0.45}
            />
            {chartMath.rsiPath && (
              <path
                d={chartMath.rsiPath}
                fill="none"
                stroke="#0284C7"
                strokeWidth={1.5}
              />
            )}
            <text
              x={paddingLeft + 4}
              y={rsiTop + 12}
              fill={axisText}
              fontSize={10}
              fontFamily="JetBrains Mono, monospace"
            >
              RSI(14)
            </text>
            <text
              x={paddingLeft + plotWidth + 8}
              y={chartMath.yForRsi(70) + 4}
              fill={axisText}
              fontSize={10}
              fontFamily="JetBrains Mono, monospace"
            >
              70
            </text>
            <text
              x={paddingLeft + plotWidth + 8}
              y={chartMath.yForRsi(30) + 4}
              fill={axisText}
              fontSize={10}
              fontFamily="JetBrains Mono, monospace"
            >
              30
            </text>

            {/* X-axis Dates & Times */}
            {chartMath.xTickIndices.map((idx) => {
              const x = chartMath.xForIndex(idx);
              return (
                <text
                  key={idx}
                  x={x}
                  y={height - 10}
                  textAnchor="middle"
                  fill={axisText}
                  fontSize={10.5}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {formatCompactAxisDateTime(visibleCandles[idx])}
                </text>
              );
            })}

            {/* Interactive Crosshair + Dynamic Price & Date/Time Axis Badges */}
            {hoverIdx !== null && activeBar && (
              <g pointerEvents="none">
                <line
                  x1={chartMath.xForIndex(hoverIdx)}
                  x2={chartMath.xForIndex(hoverIdx)}
                  y1={topPad}
                  y2={rsiTop + rsiHeight}
                  stroke={isDark ? '#94A3B8' : '#475569'}
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
                {hoverPriceValue !== null && (
                  <>
                    <line
                      x1={paddingLeft}
                      x2={paddingLeft + plotWidth}
                      y1={pointerY ?? chartMath.yForPrice(activeBar.close)}
                      y2={pointerY ?? chartMath.yForPrice(activeBar.close)}
                      stroke={isDark ? '#94A3B8' : '#475569'}
                      strokeWidth={1}
                      strokeDasharray="3 3"
                    />
                    <rect
                      x={paddingLeft + plotWidth + 4}
                      y={(pointerY ?? chartMath.yForPrice(activeBar.close)) - 10}
                      width={76}
                      height={20}
                      rx={3}
                      fill={isDark ? '#334155' : '#334155'}
                    />
                    <text
                      x={paddingLeft + plotWidth + 9}
                      y={(pointerY ?? chartMath.yForPrice(activeBar.close)) + 4}
                      fill="#FFFFFF"
                      fontSize={10}
                      fontWeight={600}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      ₹{hoverPriceValue.toFixed(1)}
                    </text>
                  </>
                )}

                {/* Highlight dot on close price */}
                <circle
                  cx={chartMath.xForIndex(hoverIdx)}
                  cy={chartMath.yForPrice(activeBar.close)}
                  r={4}
                  fill={activeBar.close >= activeBar.open ? bullColor : bearColor}
                  stroke={isDark ? '#0F172A' : '#FFFFFF'}
                  strokeWidth={2}
                />

                {/* Bottom X-axis Date & Time Pill Callout */}
                {(() => {
                  const cx = chartMath.xForIndex(hoverIdx);
                  const label = formatCompactAxisDateTime(activeBar);
                  const boxW = Math.max(88, label.length * 7.2 + 14);
                  const boxX = Math.max(
                    paddingLeft,
                    Math.min(paddingLeft + plotWidth - boxW, cx - boxW / 2)
                  );
                  return (
                    <g>
                      <rect
                        x={boxX}
                        y={height - 23}
                        width={boxW}
                        height={19}
                        rx={3}
                        fill={isDark ? '#334155' : '#0F172A'}
                      />
                      <text
                        x={boxX + boxW / 2}
                        y={height - 10}
                        textAnchor="middle"
                        fill="#FFFFFF"
                        fontSize={10}
                        fontWeight={600}
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {label}
                      </text>
                    </g>
                  );
                })()}
              </g>
            )}
          </svg>
        ) : (
          <div className="h-[468px] flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
            No price bars available for this timeframe.
          </div>
        )}

        {/* Floating Price & Date/Time Tooltip Card */}
        {hoverIdx !== null && chartMath && activeBar && (
          <div
            className="pointer-events-none absolute top-3 z-20 w-56 rounded-md border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 shadow-md p-2.5 text-[11px] font-mono tabular-nums"
            style={{
              left:
                chartMath.xForIndex(hoverIdx) > width * 0.55
                  ? `${paddingLeft + 10}px`
                  : undefined,
              right:
                chartMath.xForIndex(hoverIdx) <= width * 0.55
                  ? `${paddingRight + 10}px`
                  : undefined,
            }}
          >
            <div className="font-semibold text-slate-900 dark:text-slate-100 pb-1.5 mb-1.5 border-b border-slate-200 dark:border-slate-800">
              {formatCandleDateTime(activeBar)}
            </div>
            <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-slate-600 dark:text-slate-300">
              <span>Open</span>
              <span className="text-right font-semibold text-slate-900 dark:text-slate-100">
                {formatINR(activeBar.open)}
              </span>
              <span>High</span>
              <span className="text-right font-semibold text-emerald-700 dark:text-emerald-400">
                {formatINR(activeBar.high)}
              </span>
              <span>Low</span>
              <span className="text-right font-semibold text-rose-700 dark:text-rose-400">
                {formatINR(activeBar.low)}
              </span>
              <span>Close</span>
              <span className="text-right font-bold text-slate-900 dark:text-slate-100">
                {formatINR(activeBar.close)}
              </span>
              <span>Volume</span>
              <span className="text-right text-slate-900 dark:text-slate-100">
                {formatIndianVolume(activeBar.volume)}
              </span>
              {activeBar.ema20 ? (
                <>
                  <span>EMA 20</span>
                  <span className="text-right text-sky-700 dark:text-sky-400">
                    {formatINR(activeBar.ema20)}
                  </span>
                </>
              ) : null}
              {activeBar.rsi14 !== null && activeBar.rsi14 !== undefined && (
                <>
                  <span>RSI (14)</span>
                  <span className="text-right text-slate-900 dark:text-slate-100">
                    {activeBar.rsi14.toFixed(1)}
                  </span>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

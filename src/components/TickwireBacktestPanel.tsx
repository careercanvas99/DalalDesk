import React, { useMemo, useState } from 'react';
import { Activity, ArrowDownRight, ArrowUpRight, Play, TrendingUp } from 'lucide-react';
import type {
  Exchange,
  TickwireBacktestPayload,
  TickwireStrategyId,
} from '../types/trading';
import { formatINR, formatPlainNumber } from '../utils/format';

interface TickwireBacktestPanelProps {
  symbol: string;
  exchange: Exchange;
  capital: number;
  data: TickwireBacktestPayload | null;
  loading: boolean;
  error: string | null;
  strategyId: TickwireStrategyId;
  fastPeriod: number;
  slowPeriod: number;
  onStrategyChange: (strategyId: TickwireStrategyId) => void;
  onFastPeriodChange: (val: number) => void;
  onSlowPeriodChange: (val: number) => void;
  onRunBacktest: (overrideStrategy?: TickwireStrategyId) => void;
  isDark: boolean;
}

const STRATEGIES: Array<{ id: TickwireStrategyId; label: string }> = [
  { id: 'ema_crossover', label: 'EMA Trend' },
  { id: 'sma_swing', label: 'SMA Swing' },
  { id: 'rsi_pullback', label: 'RSI Pullback' },
  { id: 'bollinger_breakout', label: 'Bollinger Breakout' },
];

export const TickwireBacktestPanel: React.FC<TickwireBacktestPanelProps> = ({
  symbol,
  exchange,
  capital,
  data,
  loading,
  error,
  strategyId,
  fastPeriod,
  slowPeriod,
  onStrategyChange,
  onFastPeriodChange,
  onSlowPeriodChange,
  onRunBacktest,
  isDark,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const chartGeom = useMemo(() => {
    const pts = data?.equityCurve ?? [];
    if (pts.length < 2 || !data) return null;

    const width = 760;
    const height = 190;
    const padL = 58;
    const padR = 16;
    const padT = 16;
    const padB = 26;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;

    const initial = data.metrics.initialCash;
    const values = pts.map((p) => p.equity);
    const minVal = Math.min(initial, ...values);
    const maxVal = Math.max(initial, ...values);
    const span = Math.max(maxVal - minVal, initial * 0.02);
    const lo = minVal - span * 0.08;
    const hi = maxVal + span * 0.08;

    const xAt = (i: number) => padL + (i / (pts.length - 1)) * plotW;
    const yAt = (v: number) => padT + ((hi - v) / (hi - lo)) * plotH;

    const linePath = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(p.equity).toFixed(1)}`)
      .join(' ');
    const areaPath = `${linePath} L ${xAt(pts.length - 1).toFixed(1)} ${(
      padT + plotH
    ).toFixed(1)} L ${xAt(0).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

    const baselineY = yAt(initial);

    return {
      width,
      height,
      padL,
      padR,
      padT,
      padB,
      plotW,
      plotH,
      pts,
      xAt,
      yAt,
      linePath,
      areaPath,
      baselineY,
      lo,
      hi,
    };
  }, [data]);

  const activePoint =
    hoverIdx !== null && chartGeom && chartGeom.pts[hoverIdx]
      ? chartGeom.pts[hoverIdx]
      : chartGeom
      ? chartGeom.pts[chartGeom.pts.length - 1]
      : null;

  const isPositiveReturn = (data?.metrics.totalReturnPercent ?? 0) >= 0;

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-slate-700 dark:text-slate-300" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              TickWire Strategy Backtester ({symbol} · {exchange})
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Event-driven simulation on 1Y closed {exchange} daily bars with 0.10% NSE/BSE brokerage/STT &amp; 0.05% slippage.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onRunBacktest()}
          disabled={loading}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
        >
          <Play className="w-3.5 h-3.5" />
          {loading ? 'Running Backtest...' : 'Run TickWire Backtest'}
        </button>
      </div>

      {/* Strategy Switcher & Parameters */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
          {STRATEGIES.map((s) => {
            const active = strategyId === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  onStrategyChange(s.id);
                  onRunBacktest(s.id);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {s.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
            <span>Fast</span>
            <input
              type="number"
              min={3}
              max={60}
              value={fastPeriod}
              onChange={(e) => onFastPeriodChange(Math.max(3, Math.min(60, Number(e.target.value) || 20)))}
              className="w-14 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono tabular-nums"
            />
          </label>
          <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
            <span>Slow</span>
            <input
              type="number"
              min={10}
              max={200}
              value={slowPeriod}
              onChange={(e) => onSlowPeriodChange(Math.max(10, Math.min(200, Number(e.target.value) || 50)))}
              className="w-14 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono tabular-nums"
            />
          </label>
          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
            Capital: {formatINR(capital, 0)}
          </span>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-md px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200">
          {error}
        </div>
      )}

      {loading && !data && (
        <div className="animate-pulse space-y-3 py-4">
          <div className="h-12 bg-slate-100 dark:bg-slate-800 rounded" />
          <div className="h-44 bg-slate-100 dark:bg-slate-800 rounded" />
        </div>
      )}

      {data && (
        <>
          {/* Live TickWire Signal Callout */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-3.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
            <div className="flex items-start gap-2.5">
              {data.liveSignal.action === 'BUY' ? (
                <ArrowUpRight className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
              ) : data.liveSignal.action === 'SELL' ? (
                <ArrowDownRight className="w-4 h-4 text-rose-600 dark:text-rose-400 mt-0.5 shrink-0" />
              ) : (
                <TrendingUp className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
              )}
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`font-mono font-bold ${
                      data.liveSignal.action === 'BUY'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : data.liveSignal.action === 'SELL'
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    TICKWIRE SIGNAL: {data.liveSignal.action}
                  </span>
                  <span className="text-slate-400">·</span>
                  <span className="text-slate-700 dark:text-slate-300 font-medium">
                    {data.strategyLabel}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                  {data.liveSignal.reason}
                </p>
              </div>
            </div>

            <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {data.candleCount} bars · {data.dataQuality.gaps} gaps · RSI{' '}
              {data.liveSignal.rsi14 !== null ? data.liveSignal.rsi14.toFixed(1) : '—'}
            </div>
          </div>

          {/* 6 KPI Summary Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="p-3 rounded-md border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Net Return</div>
              <div
                className={`mt-1 text-base font-mono tabular-nums font-bold ${
                  isPositiveReturn
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {isPositiveReturn ? '+' : ''}
                {data.metrics.totalReturnPercent.toFixed(2)}%
              </div>
            </div>

            <div className="p-3 rounded-md border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Final Equity</div>
              <div className="mt-1 text-base font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                {formatINR(data.metrics.finalEquity, 0)}
              </div>
            </div>

            <div className="p-3 rounded-md border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Win Rate</div>
              <div className="mt-1 text-base font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                {data.metrics.winRatePercent.toFixed(1)}%
              </div>
            </div>

            <div className="p-3 rounded-md border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Max Drawdown</div>
              <div className="mt-1 text-base font-mono tabular-nums font-bold text-rose-700 dark:text-rose-400">
                -{data.metrics.maxDrawdownPercent.toFixed(2)}%
              </div>
            </div>

            <div className="p-3 rounded-md border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Sharpe Ratio</div>
              <div className="mt-1 text-base font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                {data.metrics.sharpe.toFixed(2)}
              </div>
            </div>

            <div className="p-3 rounded-md border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Round Trips</div>
              <div className="mt-1 text-base font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                {data.metrics.trades}{' '}
                <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                  ({data.metrics.exposurePercent.toFixed(0)}% exp)
                </span>
              </div>
            </div>
          </div>

          {/* Equity Curve SVG */}
          {chartGeom && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-md p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  1-Year Strategy Equity Curve
                </span>
                {activePoint && (
                  <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    {activePoint.dateLabel} · {formatINR(activePoint.equity, 0)} (
                    {activePoint.returnPercent >= 0 ? '+' : ''}
                    {activePoint.returnPercent.toFixed(2)}%)
                  </span>
                )}
              </div>

              <svg
                viewBox={`0 0 ${chartGeom.width} ${chartGeom.height}`}
                className="w-full h-44 select-none overflow-visible"
                onMouseLeave={() => setHoverIdx(null)}
                onMouseMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const relX = ((e.clientX - rect.left) / rect.width) * chartGeom.width;
                  const ratio = Math.max(
                    0,
                    Math.min(1, (relX - chartGeom.padL) / chartGeom.plotW)
                  );
                  const idx = Math.round(ratio * (chartGeom.pts.length - 1));
                  setHoverIdx(idx);
                }}
              >
                <defs>
                  <linearGradient id="twEquityFill" x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="0%"
                      stopColor={isPositiveReturn ? '#059669' : '#e11d48'}
                      stopOpacity="0.22"
                    />
                    <stop
                      offset="100%"
                      stopColor={isPositiveReturn ? '#059669' : '#e11d48'}
                      stopOpacity="0.01"
                    />
                  </linearGradient>
                </defs>

                {/* Horizontal reference grid */}
                {[0, 0.5, 1].map((frac) => {
                  const val = chartGeom.lo + (chartGeom.hi - chartGeom.lo) * frac;
                  const y = chartGeom.yAt(val);
                  return (
                    <g key={frac}>
                      <line
                        x1={chartGeom.padL}
                        x2={chartGeom.width - chartGeom.padR}
                        y1={y}
                        y2={y}
                        stroke={isDark ? '#1e293b' : '#e2e8f0'}
                        strokeWidth="1"
                      />
                      <text
                        x={chartGeom.padL - 6}
                        y={y + 3}
                        textAnchor="end"
                        className="fill-slate-400 text-[10px] font-mono"
                      >
                        {formatPlainNumber(val / 100000, 2)}L
                      </text>
                    </g>
                  );
                })}

                {/* Initial Capital Baseline */}
                <line
                  x1={chartGeom.padL}
                  x2={chartGeom.width - chartGeom.padR}
                  y1={chartGeom.baselineY}
                  y2={chartGeom.baselineY}
                  stroke={isDark ? '#475569' : '#94a3b8'}
                  strokeDasharray="4 4"
                  strokeWidth="1"
                />

                {/* Area & Line */}
                <path d={chartGeom.areaPath} fill="url(#twEquityFill)" />
                <path
                  d={chartGeom.linePath}
                  fill="none"
                  stroke={isPositiveReturn ? '#10b981' : '#f43f5e'}
                  strokeWidth="2"
                />

                {/* Start & End Date labels */}
                <text
                  x={chartGeom.padL}
                  y={chartGeom.height - 6}
                  className="fill-slate-400 text-[10px] font-mono"
                >
                  {chartGeom.pts[0]?.dateLabel}
                </text>
                <text
                  x={chartGeom.width - chartGeom.padR}
                  y={chartGeom.height - 6}
                  textAnchor="end"
                  className="fill-slate-400 text-[10px] font-mono"
                >
                  {chartGeom.pts[chartGeom.pts.length - 1]?.dateLabel}
                </text>

                {/* Hover Crosshair */}
                {hoverIdx !== null && chartGeom.pts[hoverIdx] && (
                  <g>
                    <line
                      x1={chartGeom.xAt(hoverIdx)}
                      x2={chartGeom.xAt(hoverIdx)}
                      y1={chartGeom.padT}
                      y2={chartGeom.padT + chartGeom.plotH}
                      stroke={isDark ? '#64748b' : '#475569'}
                      strokeDasharray="3 3"
                      strokeWidth="1"
                    />
                    <circle
                      cx={chartGeom.xAt(hoverIdx)}
                      cy={chartGeom.yAt(chartGeom.pts[hoverIdx].equity)}
                      r="4"
                      fill={isPositiveReturn ? '#10b981' : '#f43f5e'}
                      stroke={isDark ? '#0f172a' : '#ffffff'}
                      strokeWidth="2"
                    />
                  </g>
                )}
              </svg>
            </div>
          )}

          {/* 4-Strategy Comparison & Round-Trip Ledger */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {/* Strategy Comparison Table */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
              <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200">
                All 4 TickWire Strategies on {symbol}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="py-2 px-3 text-left font-medium">Strategy</th>
                      <th className="py-2 px-2 text-right font-medium">Return</th>
                      <th className="py-2 px-2 text-right font-medium">Win%</th>
                      <th className="py-2 px-2 text-right font-medium">MaxDD</th>
                      <th className="py-2 px-3 text-right font-medium">Trades</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
                    {data.strategiesComparison.map((row) => {
                      const selected = row.strategyId === data.strategyId;
                      return (
                        <tr
                          key={row.strategyId}
                          onClick={() => {
                            onStrategyChange(row.strategyId);
                            onRunBacktest(row.strategyId);
                          }}
                          className={`cursor-pointer transition-colors ${
                            selected
                              ? 'bg-slate-100 dark:bg-slate-800/80'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <td className="py-2 px-3 font-sans font-medium text-slate-900 dark:text-slate-100">
                            {row.label}
                          </td>
                          <td
                            className={`py-2 px-2 text-right font-semibold ${
                              row.totalReturnPercent >= 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-700 dark:text-rose-400'
                            }`}
                          >
                            {row.totalReturnPercent >= 0 ? '+' : ''}
                            {row.totalReturnPercent.toFixed(1)}%
                          </td>
                          <td className="py-2 px-2 text-right text-slate-700 dark:text-slate-300">
                            {row.winRatePercent.toFixed(0)}%
                          </td>
                          <td className="py-2 px-2 text-right text-rose-700 dark:text-rose-400">
                            -{row.maxDrawdownPercent.toFixed(1)}%
                          </td>
                          <td className="py-2 px-3 text-right text-slate-600 dark:text-slate-400">
                            {row.trades}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Simulated Buy/Sell Round-Trips */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
              <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  Simulated Buy / Sell Round Trips
                </span>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Fees: {formatINR(data.metrics.totalFees, 0)}
                </span>
              </div>

              {data.trades.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No completed round-trip trades triggered under these parameters.
                </div>
              ) : (
                <div className="overflow-x-auto max-h-56 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 sticky top-0 bg-white dark:bg-slate-900">
                      <tr>
                        <th className="py-2 px-3 text-left font-medium">Entry</th>
                        <th className="py-2 px-2 text-left font-medium">Exit</th>
                        <th className="py-2 px-2 text-right font-medium">Buy → Sell</th>
                        <th className="py-2 px-3 text-right font-medium">P&amp;L</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
                      {data.trades.slice(0, 12).map((t, i) => (
                        <tr key={`${t.entryDate}-${i}`}>
                          <td className="py-2 px-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {t.entryDate}
                          </td>
                          <td className="py-2 px-2 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {t.exitDate}
                          </td>
                          <td className="py-2 px-2 text-right text-slate-600 dark:text-slate-400 whitespace-nowrap">
                            {formatPlainNumber(t.entryPrice, 0)} → {formatPlainNumber(t.exitPrice, 0)}
                          </td>
                          <td
                            className={`py-2 px-3 text-right font-semibold whitespace-nowrap ${
                              t.pnl >= 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-700 dark:text-rose-400'
                            }`}
                          >
                            {t.returnPercent >= 0 ? '+' : ''}
                            {t.returnPercent.toFixed(1)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
};

import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import type {
  AiMarketPulse,
  Exchange,
  IndexQuote,
  PythonMarketTrendPayload,
} from '../types/trading';
import { formatINR, formatPlainNumber, getVerdictStyle } from '../utils/format';

interface MarketPulseViewProps {
  indices: IndexQuote[];
  exchange: Exchange;
  pythonTrend: PythonMarketTrendPayload | null;
  pythonLoading: boolean;
  pythonError: string | null;
  onRefreshPythonTrend: () => void;
  onSelectStock: (symbol: string) => void;
  pulse: AiMarketPulse | null;
  loading: boolean;
  error: string | null;
  onGeneratePulse: () => void;
}

export const MarketPulseView: React.FC<MarketPulseViewProps> = ({
  indices,
  exchange,
  pythonTrend,
  pythonLoading,
  pythonError,
  onRefreshPythonTrend,
  onSelectStock,
  pulse,
  loading,
  error,
  onGeneratePulse,
}) => {
  const vix = indices.find((i) => i.id === 'INDIAVIX');
  const vixReading =
    vix && vix.price < 14
      ? 'Low volatility (<14) — favors clean Stage 2 breakouts and full position sizing.'
      : vix && vix.price <= 19
      ? 'Moderate volatility (14–19) — selective pullbacks & strict ATR stops recommended.'
      : vix
      ? 'Elevated fear (>19) — reduce position size by 30–50% and protect cash.'
      : 'Monitoring India VIX volatility regime.';

  return (
    <div className="space-y-6">
      {/* Live Benchmark Indices Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {indices.length === 0 ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 animate-pulse h-28"
            />
          ))
        ) : (
          indices.map((idx) => {
            const isUp = idx.change >= 0;
            const isVix = idx.id === 'INDIAVIX';
            return (
              <div
                key={idx.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {idx.name}
                  </span>
                  <span
                    className={`inline-flex items-center gap-0.5 text-xs font-mono tabular-nums font-semibold ${
                      isVix
                        ? isUp
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                        : isUp
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {isUp ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />}
                    {isUp ? '+' : ''}
                    {idx.changePercent.toFixed(2)}%
                  </span>
                </div>
                <div className="mt-2 text-2xl font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {formatPlainNumber(idx.price, 2)}
                </div>
                <div className="mt-2 flex items-center justify-between text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  <span>L {formatPlainNumber(idx.low, 0)}</span>
                  <span>
                    {isUp ? '+' : ''}
                    {formatPlainNumber(idx.change, 2)} pts
                  </span>
                  <span>H {formatPlainNumber(idx.high, 0)}</span>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Python Quantitative Market Trend & Buy/Sell Desk */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Python 3.11 Quantitative Trend Engine · {exchange} Breadth &amp; Signals
            </div>
            <h2 className="mt-1 text-lg font-semibold text-slate-900 dark:text-slate-100">
              {pythonTrend ? pythonTrend.regime : `Scanning ${exchange} Market Trend...`}
            </h2>
            {pythonTrend && (
              <p className="mt-0.5 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
                Buy Breadth: {pythonTrend.breadthBuyPct.toFixed(1)}% · {pythonTrend.buyCount} Buy · {pythonTrend.holdCount} Hold · {pythonTrend.sellCount} Sell/Avoid
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onRefreshPythonTrend}
            disabled={pythonLoading}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${pythonLoading ? 'animate-spin' : ''}`} />
            {pythonLoading ? 'Running Python Scan...' : `Recalculate ${exchange} Trend`}
          </button>
        </div>

        {pythonError && (
          <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-md px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200">
            {pythonError}
          </div>
        )}

        {pythonLoading && !pythonTrend && (
          <div className="space-y-3 animate-pulse">
            <div className="h-24 bg-slate-100 dark:bg-slate-800 rounded" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="h-44 bg-slate-100 dark:bg-slate-800 rounded" />
              <div className="h-44 bg-slate-100 dark:bg-slate-800 rounded" />
            </div>
          </div>
        )}

        {pythonTrend && (
          <>
            {/* Benchmark Index Technical Matrix */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-3 font-medium">Index</th>
                    <th className="py-2 px-3 text-right font-medium">Level</th>
                    <th className="py-2 px-3 text-right font-medium">20 EMA</th>
                    <th className="py-2 px-3 text-right font-medium">50 EMA</th>
                    <th className="py-2 px-3 text-right font-medium">200 EMA</th>
                    <th className="py-2 px-3 text-right font-medium">RSI(14)</th>
                    <th className="py-2 px-3 text-right font-medium">ADX(14)</th>
                    <th className="py-2 px-3 font-medium">SuperTrend</th>
                    <th className="py-2 pl-3 text-right font-medium">Trend Call</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {pythonTrend.indices.map((idx) => {
                    const style = getVerdictStyle(idx.verdict);
                    return (
                      <tr key={idx.id}>
                        <td className="py-2.5 pr-3 font-semibold text-slate-900 dark:text-slate-100">
                          <div>{idx.name}</div>
                          <div className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                            {idx.trendStage}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                          {formatPlainNumber(idx.cmp, 2)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {formatPlainNumber(idx.ema20, 0)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {formatPlainNumber(idx.ema50, 0)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {formatPlainNumber(idx.ema200, 0)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                          {idx.rsi14 !== null ? idx.rsi14.toFixed(1) : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                          {idx.adx14 !== null ? idx.adx14.toFixed(1) : '—'}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-semibold">
                          <span
                            className={
                              idx.superTrendDir === 'BULLISH'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-700 dark:text-rose-400'
                            }
                          >
                            {idx.superTrendDir}
                          </span>
                        </td>
                        <td className="py-2.5 pl-3 text-right">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded border text-[11px] font-semibold ${style.surfaceClass} ${style.textClass}`}
                          >
                            {idx.verdict}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Buy vs Sell Actionable Columns */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-3 border-t border-slate-200 dark:border-slate-800">
              {/* Stocks to Buy */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                    Stocks to Buy ({pythonTrend.buyList.length})
                  </h3>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Stage 2 · SuperTrend Bullish
                  </span>
                </div>

                {pythonTrend.buyList.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                    No strong Buy setups cleared Python filters right now. Protect cash.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {pythonTrend.buyList.map((item) => (
                      <button
                        key={item.symbol}
                        type="button"
                        onClick={() => onSelectStock(item.symbol)}
                        className="w-full py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors flex items-start justify-between gap-3 px-2 rounded"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {item.symbol}
                            </span>
                            <span className="text-xs font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                              {item.verdict}
                            </span>
                            <span className="text-xs font-mono text-slate-400">
                              {item.bullishCount}/{item.totalRules}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {item.reason}
                          </div>
                        </div>

                        <div className="text-right font-mono tabular-nums text-xs shrink-0">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {formatINR(item.cmp)}
                          </div>
                          <div className="text-slate-500 dark:text-slate-400">
                            SL {formatINR(item.stopLoss, 0)} · T1 {formatINR(item.target1, 0)}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Stocks to Sell / Avoid */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-semibold text-rose-700 dark:text-rose-400">
                    Stocks to Sell / Avoid ({pythonTrend.sellList.length})
                  </h3>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Distribution · Overextended · Breakdown
                  </span>
                </div>

                {pythonTrend.sellList.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                    No active Sell or breakdown warnings across tracked leaders.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {pythonTrend.sellList.map((item) => (
                      <button
                        key={item.symbol}
                        type="button"
                        onClick={() => onSelectStock(item.symbol)}
                        className="w-full py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors flex items-start justify-between gap-3 px-2 rounded"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {item.symbol}
                            </span>
                            <span className="text-xs font-mono font-semibold text-rose-700 dark:text-rose-400">
                              {item.verdict}
                            </span>
                            <span className="text-xs font-mono text-slate-400">
                              RSI {item.rsi14 !== null ? item.rsi14.toFixed(0) : '—'}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {item.reason}
                          </div>
                        </div>

                        <div className="text-right font-mono tabular-nums text-xs shrink-0">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {formatINR(item.cmp)}
                          </div>
                          <div
                            className={
                              item.changePercent >= 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-700 dark:text-rose-400'
                            }
                          >
                            {item.changePercent >= 0 ? '+' : ''}
                            {item.changePercent.toFixed(2)}%
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* VIX Volatility Guidance & AI Macro Brief */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Institutional Flow &amp; Macro Commentary
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{vixReading}</p>
        </div>

        <button
          type="button"
          onClick={onGeneratePulse}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          {loading ? 'Analyzing Market...' : pulse ? 'Refresh AI Brief' : 'Run AI Macro Brief'}
        </button>
      </div>

      {error && (
        <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-lg px-4 py-3 text-sm text-rose-800 dark:text-rose-200">
          {error}
        </div>
      )}

      {!pulse && !loading && !error && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-8 text-center">
          <TrendingUp className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Optional AI Macro &amp; Sector Rotation Brief
          </h3>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-xl mx-auto">
            Click &ldquo;Run AI Macro Brief&rdquo; to overlay FII/DII institutional commentary and sector rotation notes onto the live Python trend signals above.
          </p>
        </div>
      )}

      {loading && !pulse && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4 animate-pulse">
          <div className="h-6 bg-slate-100 dark:bg-slate-800 rounded w-1/3" />
          <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded w-full" />
          <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded w-5/6" />
        </div>
      )}

      {pulse && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Market Posture · Updated {new Date(pulse.generatedAt).toLocaleTimeString('en-IN')}
                </div>
                <h3 className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-100">
                  {pulse.regime}
                </h3>
              </div>
            </div>

            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Trend &amp; Breadth Read
              </h4>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                {pulse.summary}
              </p>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                FII / DII Institutional Flow &amp; Macro Cues
              </h4>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                {pulse.fiiDiiInsight}
              </p>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5" />
                Tactical Execution Playbook
              </h4>
              <ul className="mt-2.5 space-y-2">
                {pulse.tacticalPlaybook.map((rule, idx) => (
                  <li
                    key={idx}
                    className="text-sm text-slate-700 dark:text-slate-300 flex items-start gap-2.5"
                  >
                    <span className="font-mono text-xs text-slate-400 mt-0.5">
                      0{idx + 1}.
                    </span>
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
            </div>

            {pulse.sources.length > 0 && (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                  Verified Market Sources
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                  {pulse.sources.map((src) => (
                    <a
                      key={src.uri}
                      href={src.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-sky-700 dark:text-sky-400 hover:underline"
                    >
                      <span className="truncate max-w-[240px]">{src.title}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 pb-3 border-b border-slate-200 dark:border-slate-800">
              Sector Rotation Map
            </h3>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {pulse.sectorLeaders.map((sec, idx) => {
                const isBull =
                  sec.bias.includes('ACCUMULATE') || sec.bias.includes('ROTATE');
                const isBear = sec.bias.includes('UNDERWEIGHT');
                return (
                  <div key={idx} className="py-3.5 first:pt-3 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {sec.sector}
                      </span>
                      <span
                        className={`text-xs font-mono font-semibold ${
                          isBull
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : isBear
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {sec.bias}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {sec.reason}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

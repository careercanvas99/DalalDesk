import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  RefreshCw,
  Search,
} from 'lucide-react';
import type { FiftyTwoWeekHighPayload, HighBreakoutSignal } from '../types/trading';
import { formatINR } from '../utils/format';

interface FiftyTwoWeekHighViewProps {
  data: FiftyTwoWeekHighPayload | null;
  loading: boolean;
  error: string | null;
  onRefresh: (limit: number) => void;
  onSelectStock: (symbol: string) => void;
}

type HighFilter = 'ALL' | 'BUY_ONLY' | 'FRESH_BREAKOUT' | 'EQ_ONLY';
type SortField = 'rank' | 'ltp' | 'pChange' | 'new52WHigh' | 'pctBelowHigh' | 'pctAbove52WLow';

function getSignalStyle(signal: HighBreakoutSignal): string {
  switch (signal) {
    case 'BREAKOUT BUY':
      return 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/40 dark:border-emerald-800/60 dark:text-emerald-400';
    case 'MOMENTUM BUY':
      return 'bg-emerald-50/70 border-emerald-200/80 text-emerald-700 dark:bg-emerald-950/25 dark:border-emerald-800/40 dark:text-emerald-400';
    case 'EXTENDED / WAIT':
      return 'bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-950/40 dark:border-amber-800/60 dark:text-amber-400';
    case 'PULLBACK WATCH':
    default:
      return 'bg-slate-100 border-slate-200 text-slate-700 dark:bg-slate-800/60 dark:border-slate-700 dark:text-slate-300';
  }
}

export const FiftyTwoWeekHighView: React.FC<FiftyTwoWeekHighViewProps> = ({
  data,
  loading,
  error,
  onRefresh,
  onSelectStock,
}) => {
  const [filter, setFilter] = useState<HighFilter>('ALL');
  const [query, setQuery] = useState('');
  const [sortField, setSortField] = useState<SortField>('rank');
  const [sortAsc, setSortAsc] = useState(true);

  const rows = data?.rows ?? [];

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc((v) => !v);
    } else {
      setSortField(field);
      setSortAsc(field === 'rank' || field === 'pctBelowHigh');
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows
      .filter((r) => {
        if (
          filter === 'BUY_ONLY' &&
          r.signal !== 'BREAKOUT BUY' &&
          r.signal !== 'MOMENTUM BUY'
        ) {
          return false;
        }
        if (filter === 'FRESH_BREAKOUT' && !r.isFreshBreakout) {
          return false;
        }
        if (filter === 'EQ_ONLY' && r.series !== 'EQ') {
          return false;
        }
        if (!q) return true;
        return (
          r.symbol.toLowerCase().includes(q) ||
          r.companyName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const av = a[sortField];
        const bv = b[sortField];
        return sortAsc ? av - bv : bv - av;
      });
  }, [rows, filter, query, sortField, sortAsc]);

  const breakoutBuyCount = rows.filter((r) => r.signal === 'BREAKOUT BUY').length;
  const momentumBuyCount = rows.filter((r) => r.signal === 'MOMENTUM BUY').length;
  const avgDistFromHigh =
    rows.length > 0
      ? rows.reduce((sum, r) => sum + r.pctBelowHigh, 0) / rows.length
      : 0;

  const handleExportCsv = () => {
    if (filtered.length === 0) return;
    const headers = [
      'Rank',
      'Symbol',
      'Company',
      'Series',
      'LTP',
      '1D %',
      'New 52W High',
      'Prev 52W High',
      '% Off High',
      '% Above 52W Low',
      'Signal',
      'Buy Zone Low',
      'Buy Zone High',
      '6% Stop Loss',
    ];
    const lines = filtered.map((r) => [
      r.rank,
      r.symbol,
      `"${r.companyName.replace(/"/g, '""')}"`,
      r.series,
      r.ltp,
      r.pChange,
      r.new52WHigh,
      r.prev52WHigh,
      r.pctBelowHigh,
      r.pctAbove52WLow,
      `"${r.signal}"`,
      r.buyZoneLow,
      r.buyZoneHigh,
      r.stopLossRef,
    ]);
    const csv = [headers.join(','), ...lines.map((l) => l.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nse_52w_high_top_${filtered.length}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">52-Week High Universe</div>
          <div className="mt-1.5 text-2xl font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
            {rows.length}
            {data?.totalAvailable ? (
              <span className="ml-1.5 text-xs font-normal text-slate-500 dark:text-slate-400">
                of {data.totalAvailable} live
              </span>
            ) : null}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Fresh Breakout Buys</div>
          <div className="mt-1.5 text-2xl font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
            {breakoutBuyCount}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Momentum Buy Leaders</div>
          <div className="mt-1.5 text-2xl font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
            {momentumBuyCount}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Avg Pullback Off Peak</div>
          <div className="mt-1.5 text-2xl font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
            {avgDistFromHigh.toFixed(2)}%
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              NSE 52-Week High Leaders (Top {rows.length || 100})
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Stocks hitting fresh 52-week highs ranked by breakout quality, EQ liquidity, and tight pullback proximity. Click any row to open full chart, EMA stack &amp; AI brief.
              {data?.timestamp && (
                <span className="ml-2 font-mono text-xs text-slate-500 dark:text-slate-400">
                  Feed: {data.timestamp}
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search symbol or company..."
                className="pl-9 pr-3 py-1.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-slate-400 w-52"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
              {(
                [
                  { id: 'ALL', label: `All (${rows.length})` },
                  { id: 'BUY_ONLY', label: `Buy List (${breakoutBuyCount + momentumBuyCount})` },
                  { id: 'FRESH_BREAKOUT', label: 'Fresh Highs' },
                  { id: 'EQ_ONLY', label: 'EQ Only' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    filter === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>

            <button
              type="button"
              onClick={() => onRefresh(100)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh 100
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-lg px-4 py-3 text-sm text-rose-800 dark:text-rose-200 flex items-center justify-between gap-4">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => onRefresh(100)}
            className="px-3 py-1.5 text-xs font-medium bg-rose-700 text-white rounded hover:bg-rose-800 whitespace-nowrap shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* 100-Stock Data Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4 w-12">
                  <button
                    type="button"
                    onClick={() => handleSort('rank')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    #
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3">Stock</th>
                <th className="py-3 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('ltp')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    LTP
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('pChange')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    1D %
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('new52WHigh')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    52W High (Prev)
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('pctBelowHigh')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    Off High
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('pctAbove52WLow')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    From 52W Low
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3 text-right">Buy Zone / 6% SL</th>
                <th className="py-3 px-4 text-right">Super Trader Signal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {loading && rows.length === 0 ? (
                Array.from({ length: 12 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="py-3 px-4" colSpan={9}>
                      <div className="h-5 bg-slate-100 dark:bg-slate-800 rounded w-full" />
                    </td>
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="py-10 px-4 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    No 52-week high stocks match the current filter.
                  </td>
                </tr>
              ) : (
                filtered.map((row) => {
                  const isUp = row.pChange >= 0;
                  return (
                    <tr
                      key={row.symbol}
                      onClick={() => onSelectStock(row.symbol)}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer transition-colors"
                    >
                      <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
                        {row.rank}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-baseline gap-2">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {row.symbol}
                          </span>
                          <span className="text-xs font-mono text-slate-400">
                            {row.series}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[230px]">
                          {row.companyName}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                        {formatINR(row.ltp)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums font-medium ${
                          isUp
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        <span className="inline-flex items-center justify-end gap-0.5">
                          {isUp ? (
                            <ArrowUp className="w-3 h-3" />
                          ) : (
                            <ArrowDown className="w-3 h-3" />
                          )}
                          {isUp ? '+' : ''}
                          {row.pChange.toFixed(2)}%
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {formatINR(row.new52WHigh)}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400">
                          Prev {formatINR(row.prev52WHigh)}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300">
                        -{row.pctBelowHigh.toFixed(2)}%
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs font-medium text-emerald-700 dark:text-emerald-400">
                        +{row.pctAbove52WLow.toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs">
                        <div className="text-slate-800 dark:text-slate-200">
                          {formatINR(row.buyZoneLow, 0)}–{formatINR(row.buyZoneHigh, 0)}
                        </div>
                        <div className="text-rose-700 dark:text-rose-400">
                          SL {formatINR(row.stopLossRef, 0)}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded border text-xs font-semibold whitespace-nowrap ${getSignalStyle(
                            row.signal
                          )}`}
                        >
                          {row.signal}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

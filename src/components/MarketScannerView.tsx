import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BookmarkPlus,
  Check,
  Download,
  RefreshCw,
  Search,
} from 'lucide-react';
import type { Exchange, ScannerRow, TradePlanEntry } from '../types/trading';
import { formatINR, getVerdictStyle } from '../utils/format';

interface MarketScannerViewProps {
  rows: ScannerRow[];
  loading: boolean;
  error: string | null;
  exchange: Exchange;
  capital: number;
  onRefresh: () => void;
  onSelectStock: (symbol: string) => void;
  onLogTradePlan: (entry: Omit<TradePlanEntry, 'id' | 'createdAt'>) => void;
}

type SignalFilter = 'ALL' | 'BUY' | 'WAIT' | 'SELL';
type SortField =
  | 'bullishCount'
  | 'changePercent'
  | 'volumeRatio'
  | 'rsi14'
  | 'riskReward'
  | 'distFrom52WHighPct';

const MiniSparkline: React.FC<{ values: number[]; positive: boolean }> = ({
  values,
  positive,
}) => {
  if (!values || values.length < 2) {
    return <span className="text-xs text-slate-400 font-mono">—</span>;
  }
  const w = 78;
  const h = 24;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(0.01, max - min);
  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = h - 3 - ((v - min) / span) * (h - 6);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const stroke = positive ? '#16A34A' : '#DC2626';

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="inline-block overflow-visible">
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
};

export const MarketScannerView: React.FC<MarketScannerViewProps> = ({
  rows,
  loading,
  error,
  exchange,
  capital,
  onRefresh,
  onSelectStock,
  onLogTradePlan,
}) => {
  const [filter, setFilter] = useState<SignalFilter>('ALL');
  const [sectorFilter, setSectorFilter] = useState<string>('ALL');
  const [onlyVolSurge, setOnlyVolSurge] = useState(false);
  const [onlyAbove200, setOnlyAbove200] = useState(false);
  const [onlyNearHigh, setOnlyNearHigh] = useState(false);
  const [query, setQuery] = useState('');
  const [sortField, setSortField] = useState<SortField>('bullishCount');
  const [sortAsc, setSortAsc] = useState(false);
  const [loggedSymbols, setLoggedSymbols] = useState<Record<string, boolean>>({});

  const sectors = useMemo(() => {
    const set = new Set<string>();
    rows.forEach((r) => {
      if (r.sector) set.add(r.sector);
    });
    return ['ALL', ...Array.from(set).sort()];
  }, [rows]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc((v) => !v);
    } else {
      setSortField(field);
      setSortAsc(field === 'distFrom52WHighPct');
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows
      .filter((r) => {
        if (filter === 'BUY' && r.verdict !== 'STRONG BUY' && r.verdict !== 'ACCUMULATE') {
          return false;
        }
        if (filter === 'WAIT' && r.verdict !== 'HOLD / WAIT') {
          return false;
        }
        if (filter === 'SELL' && r.verdict !== 'TRIM / SELL' && r.verdict !== 'AVOID / SHORT') {
          return false;
        }
        if (sectorFilter !== 'ALL' && r.sector !== sectorFilter) {
          return false;
        }
        if (onlyVolSurge && r.volumeRatio < 1.3) {
          return false;
        }
        if (onlyAbove200 && !r.aboveEma200) {
          return false;
        }
        if (onlyNearHigh && r.distFrom52WHighPct > 5) {
          return false;
        }
        if (!q) return true;
        return (
          r.symbol.toLowerCase().includes(q) ||
          r.name.toLowerCase().includes(q) ||
          r.sector.toLowerCase().includes(q) ||
          r.setupType.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const av = a[sortField] ?? -999;
        const bv = b[sortField] ?? -999;
        return sortAsc ? Number(av) - Number(bv) : Number(bv) - Number(av);
      });
  }, [
    rows,
    filter,
    sectorFilter,
    onlyVolSurge,
    onlyAbove200,
    onlyNearHigh,
    query,
    sortField,
    sortAsc,
  ]);

  const buyRows = rows.filter(
    (r) => r.verdict === 'STRONG BUY' || r.verdict === 'ACCUMULATE'
  );
  const sellRows = rows.filter(
    (r) => r.verdict === 'TRIM / SELL' || r.verdict === 'AVOID / SHORT'
  );
  const highConvictionCount = buyRows.filter(
    (r) => r.bullishCount >= 5 && r.aboveEma200
  ).length;
  const topVolLeader = rows.reduce<ScannerRow | null>(
    (best, cur) => (!best || cur.volumeRatio > best.volumeRatio ? cur : best),
    null
  );

  const handleQuickLog = (e: React.MouseEvent, row: ScannerRow) => {
    e.stopPropagation();
    const isShort = row.verdict === 'AVOID / SHORT';
    const riskRupees = Math.max(1000, capital * 0.01);
    const riskPerShare = Math.max(0.5, Math.abs(row.cmp - row.stopLoss));
    const qty = Math.max(1, Math.floor(riskRupees / riskPerShare));

    onLogTradePlan({
      symbol: row.symbol,
      exchange: row.exchange,
      name: row.name,
      side: isShort ? 'SHORT' : 'LONG',
      status: 'WATCHING',
      entryPrice: row.cmp,
      stopLoss: row.stopLoss,
      target1: row.target1,
      target2: row.target2,
      quantity: qty,
      setupType: row.setupType,
      notes: `Scanner ${row.verdict} (${row.bullishCount}/${row.totalRules} bullish · Vol ${row.volumeRatio.toFixed(2)}x)`,
    });
    setLoggedSymbols((prev) => ({ ...prev, [row.symbol]: true }));
    setTimeout(() => {
      setLoggedSymbols((prev) => ({ ...prev, [row.symbol]: false }));
    }, 2200);
  };

  const handleExportCsv = () => {
    const header = [
      'Symbol',
      'Name',
      'Sector',
      'Exchange',
      'CMP',
      '1D %',
      'Vol Ratio',
      'RSI 14',
      'ADX 14',
      'SuperTrend',
      'Setup',
      'Verdict',
      'Entry Low',
      'Entry High',
      'Stop Loss',
      'Target 1',
      'Target 2',
      'R:R',
    ];
    const lines = [
      header.join(','),
      ...filtered.map((r) =>
        [
          r.symbol,
          `"${r.name.replace(/"/g, '""')}"`,
          `"${r.sector}"`,
          r.exchange,
          r.cmp,
          r.changePercent,
          r.volumeRatio,
          r.rsi14 ?? '',
          r.adx14 ?? '',
          r.superTrendDir,
          `"${r.setupType}"`,
          `"${r.verdict}"`,
          r.entryLow,
          r.entryHigh,
          r.stopLoss,
          r.target1,
          r.target2,
          r.riskReward,
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dalaldesk_${exchange.toLowerCase()}_scanner.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* 4-Card Scanner KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Stocks Scanned ({exchange})</div>
          <div className="mt-1 text-2xl font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
            {rows.length || '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Showing {filtered.length} matching filter
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Buy / Accumulate Setups</div>
          <div className="mt-1 text-2xl font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
            {buyRows.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {highConvictionCount} Stage 2 above 200 EMA
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Sell / Trim Warnings</div>
          <div className="mt-1 text-2xl font-mono tabular-nums font-bold text-rose-700 dark:text-rose-400">
            {sellRows.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Weak momentum or breakdown
          </div>
        </div>

        <button
          type="button"
          onClick={() => topVolLeader && onSelectStock(topVolLeader.symbol)}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
        >
          <div className="text-xs text-slate-500 dark:text-slate-400">Top Institutional Volume</div>
          <div className="mt-1 text-2xl font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
            {topVolLeader ? topVolLeader.symbol : '—'}
          </div>
          <div className="mt-1 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
            {topVolLeader
              ? `${topVolLeader.volumeRatio.toFixed(2)}x avg · ${topVolLeader.changePercent >= 0 ? '+' : ''}${topVolLeader.changePercent.toFixed(2)}%`
              : 'Waiting for scan'}
          </div>
        </button>
      </div>

      {/* Scanner Controls & Filters */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              {exchange} Super Trader Opportunity Scanner
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Python trend screening across {rows.length || 32} liquid {exchange} leaders — click any row to chart or log straight into your Trade Book.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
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
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Rescan {exchange}
            </button>
          </div>
        </div>

        {/* Filter Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter ticker, sector, setup..."
                className="pl-9 pr-3 py-1.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-slate-400 w-52"
              />
            </div>

            <select
              value={sectorFilter}
              onChange={(e) => setSectorFilter(e.target.value)}
              aria-label="Filter by sector"
              className="px-3 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              {sectors.map((sec) => (
                <option key={sec} value={sec}>
                  {sec === 'ALL' ? 'All Sectors' : sec}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md">
              {(
                [
                  { id: 'ALL', label: 'All' },
                  { id: 'BUY', label: 'Buy' },
                  { id: 'WAIT', label: 'Wait' },
                  { id: 'SELL', label: 'Sell' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    filter === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setOnlyAbove200((v) => !v)}
              className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
                onlyAbove200
                  ? 'bg-slate-900 border-slate-900 text-white dark:bg-slate-100 dark:border-slate-100 dark:text-slate-900'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              Above 200 EMA
            </button>
            <button
              type="button"
              onClick={() => setOnlyVolSurge((v) => !v)}
              className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
                onlyVolSurge
                  ? 'bg-slate-900 border-slate-900 text-white dark:bg-slate-100 dark:border-slate-100 dark:text-slate-900'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              Vol &ge; 1.3x
            </button>
            <button
              type="button"
              onClick={() => setOnlyNearHigh((v) => !v)}
              className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
                onlyNearHigh
                  ? 'bg-slate-900 border-slate-900 text-white dark:bg-slate-100 dark:border-slate-100 dark:text-slate-900'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              Within 5% 52W High
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-lg px-4 py-3 text-sm text-rose-800 dark:text-rose-200 flex items-center justify-between gap-4">
          <span>{error}</span>
          <button
            type="button"
            onClick={onRefresh}
            className="px-3 py-1.5 text-xs font-medium bg-rose-700 text-white rounded hover:bg-rose-800 whitespace-nowrap shrink-0"
          >
            Retry Scan
          </button>
        </div>
      )}

      {/* Scanner Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Ticker &amp; Setup</th>
                <th className="py-3 px-2 text-center">20D Trend</th>
                <th className="py-3 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('distFrom52WHighPct')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    CMP / 52W
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('changePercent')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    1D %
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('volumeRatio')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    Vol
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('rsi14')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    RSI / ADX
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3">Regime</th>
                <th className="py-3 px-3 text-right">Entry / SL / T1</th>
                <th className="py-3 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('riskReward')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    R:R
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('bullishCount')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    Verdict
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4 text-right">Plan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {loading && rows.length === 0 ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="py-3.5 px-4" colSpan={11}>
                      <div className="h-5 bg-slate-100 dark:bg-slate-800 rounded w-full" />
                    </td>
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={11}
                    className="py-10 px-4 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    No stocks match the active filters. Reset filters or rescan {exchange}.
                  </td>
                </tr>
              ) : (
                filtered.map((row) => {
                  const style = getVerdictStyle(row.verdict);
                  const isUp = row.changePercent >= 0;
                  const sparkUp =
                    row.sparkline && row.sparkline.length >= 2
                      ? row.sparkline[row.sparkline.length - 1] >= row.sparkline[0]
                      : isUp;
                  const justLogged = Boolean(loggedSymbols[row.symbol]);

                  return (
                    <tr
                      key={row.symbol}
                      onClick={() => onSelectStock(row.symbol)}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {row.symbol}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                          {row.sector} · {row.setupType}
                        </div>
                      </td>

                      <td className="py-3 px-2 text-center">
                        <MiniSparkline values={row.sparkline} positive={sparkUp} />
                      </td>

                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {formatINR(row.cmp)}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {row.distFrom52WHighPct <= 1.5
                            ? 'At 52W High'
                            : `-${row.distFrom52WHighPct.toFixed(1)}% 52WH`}
                        </div>
                      </td>

                      <td
                        className={`py-3 px-3 text-right font-mono tabular-nums font-medium ${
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
                          {row.changePercent.toFixed(2)}%
                        </span>
                      </td>

                      <td
                        className={`py-3 px-3 text-right font-mono tabular-nums ${
                          row.volumeRatio >= 1.3
                            ? 'font-semibold text-slate-900 dark:text-slate-100'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {row.volumeRatio.toFixed(2)}x
                      </td>

                      <td className="py-3 px-3 text-right font-mono tabular-nums text-xs">
                        <div className="text-slate-800 dark:text-slate-200">
                          {row.rsi14 !== null ? row.rsi14.toFixed(1) : '—'}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400">
                          ADX {row.adx14 !== null ? row.adx14.toFixed(0) : '—'}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-300">
                        <div>
                          ST:{' '}
                          <span
                            className={
                              row.superTrendDir === 'BULLISH'
                                ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                                : 'font-semibold text-rose-700 dark:text-rose-400'
                            }
                          >
                            {row.superTrendDir === 'BULLISH' ? 'Buy' : 'Sell'}
                          </span>
                        </div>
                        <div className="text-slate-500 dark:text-slate-400">
                          {row.aboveEma200 ? 'Above 200D' : 'Below 200D'}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-right font-mono tabular-nums text-xs">
                        <div className="text-slate-800 dark:text-slate-200">
                          {formatINR(row.entryLow, 0)}–{formatINR(row.entryHigh, 0)}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400">
                          SL {formatINR(row.stopLoss, 0)} · T1 {formatINR(row.target1, 0)}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                        1:{row.riskReward.toFixed(1)}
                      </td>

                      <td className="py-3 px-3 text-right">
                        <div
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-xs font-semibold whitespace-nowrap ${style.surfaceClass} ${style.textClass}`}
                        >
                          {row.verdict}
                        </div>
                        <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {row.bullishCount}/{row.totalRules} rules
                        </div>
                      </td>

                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={(e) => handleQuickLog(e, row)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
                            justLogged
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-950/50 dark:border-emerald-700 dark:text-emerald-300'
                              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-900 hover:text-white dark:hover:bg-slate-100 dark:hover:text-slate-900'
                          }`}
                        >
                          {justLogged ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              Logged
                            </>
                          ) : (
                            <>
                              <BookmarkPlus className="w-3.5 h-3.5" />
                              Log
                            </>
                          )}
                        </button>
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

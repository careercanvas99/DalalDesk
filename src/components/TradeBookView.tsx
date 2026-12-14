import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Download,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { Exchange, StockAnalysisPayload, TradePlanEntry } from '../types/trading';
import { formatINR } from '../utils/format';
import { safeFetchJson } from '../utils/api';

interface TradeBookViewProps {
  entries: TradePlanEntry[];
  capital: number;
  onAddEntry: (entry: Omit<TradePlanEntry, 'id' | 'createdAt'>) => void;
  onUpdateEntry: (id: string, patch: Partial<TradePlanEntry>) => void;
  onRemoveEntry: (id: string) => void;
  onSelectStock: (symbol: string, exchange: TradePlanEntry['exchange']) => void;
}

function formatIstDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function computeTradePnl(
  entry: TradePlanEntry,
  livePrices: Record<string, number>
): { pnlRupees: number; pnlPct: number; referencePrice: number | null; isRealized: boolean } {
  const key = `${entry.symbol}:${entry.exchange}`;
  const isClosed =
    entry.status === 'TARGET_HIT' ||
    entry.status === 'STOPPED_OUT' ||
    entry.status === 'CLOSED';

  const fallbackExit =
    entry.status === 'TARGET_HIT'
      ? entry.target1
      : entry.status === 'STOPPED_OUT'
      ? entry.stopLoss
      : entry.entryPrice;

  const refPrice = isClosed
    ? entry.exitPrice ?? fallbackExit
    : livePrices[key] ?? null;

  if (refPrice === null || entry.entryPrice <= 0) {
    return { pnlRupees: 0, pnlPct: 0, referencePrice: null, isRealized: isClosed };
  }

  const diff =
    entry.side === 'LONG' ? refPrice - entry.entryPrice : entry.entryPrice - refPrice;
  const pnlRupees = diff * entry.quantity;
  const pnlPct = (diff / entry.entryPrice) * 100;
  return { pnlRupees, pnlPct, referencePrice: refPrice, isRealized: isClosed };
}

export const TradeBookView: React.FC<TradeBookViewProps> = ({
  entries,
  capital,
  onAddEntry,
  onUpdateEntry,
  onRemoveEntry,
  onSelectStock,
}) => {
  const [statusFilter, setStatusFilter] = useState<'ALL' | TradePlanEntry['status']>('ALL');
  const [sideFilter, setSideFilter] = useState<'ALL' | 'LONG' | 'SHORT'>('ALL');
  const [query, setQuery] = useState('');

  // Live CMP sync map keyed by `${symbol}:${exchange}`
  const [livePrices, setLivePrices] = useState<Record<string, number>>({});
  const [syncingPrices, setSyncingPrices] = useState(false);

  // Add Trade Form Drawer State
  const [showAddForm, setShowAddForm] = useState(false);
  const [formSymbol, setFormSymbol] = useState('');
  const [formExchange, setFormExchange] = useState<Exchange>('NSE');
  const [formSide, setFormSide] = useState<'LONG' | 'SHORT'>('LONG');
  const [formStatus, setFormStatus] = useState<TradePlanEntry['status']>('ACTIVE');
  const [formQty, setFormQty] = useState('50');
  const [formEntry, setFormEntry] = useState('');
  const [formSl, setFormSl] = useState('');
  const [formT1, setFormT1] = useState('');
  const [formSetup, setFormSetup] = useState('Stage 2 Breakout');
  const [formNotes, setFormNotes] = useState('');

  const syncLiveQuotes = useCallback(async () => {
    const openKeys = Array.from(
      new Set(
        entries
          .filter((e) => e.status === 'ACTIVE' || e.status === 'WATCHING')
          .map((e) => `${e.symbol}:${e.exchange}`)
      )
    );
    if (openKeys.length === 0) return;

    setSyncingPrices(true);
    try {
      const updates: Record<string, number> = {};
      await Promise.all(
        openKeys.slice(0, 12).map(async (key) => {
          const [sym, ex] = key.split(':');
          try {
            const payload = await safeFetchJson<StockAnalysisPayload>(
              `/api/market/stock/${encodeURIComponent(sym)}?exchange=${ex}&timeframe=1M`,
              undefined,
              1
            );
            if (payload?.technicals?.cmp) {
              updates[key] = payload.technicals.cmp;
            }
          } catch {
            // ignore individual lookup errors
          }
        })
      );
      if (Object.keys(updates).length > 0) {
        setLivePrices((prev) => ({ ...prev, ...updates }));
      }
    } finally {
      setSyncingPrices(false);
    }
  }, [entries]);

  useEffect(() => {
    syncLiveQuotes();
  }, [syncLiveQuotes]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((e) => {
      if (statusFilter !== 'ALL' && e.status !== statusFilter) return false;
      if (sideFilter !== 'ALL' && e.side !== sideFilter) return false;
      if (!q) return true;
      return (
        e.symbol.toLowerCase().includes(q) ||
        e.setupType.toLowerCase().includes(q) ||
        e.notes.toLowerCase().includes(q)
      );
    });
  }, [entries, statusFilter, sideFilter, query]);

  const activeExposure = entries
    .filter((e) => e.status === 'ACTIVE')
    .reduce((sum, e) => sum + e.entryPrice * e.quantity, 0);

  const activeRisk = entries
    .filter((e) => e.status === 'ACTIVE')
    .reduce((sum, e) => sum + Math.abs(e.entryPrice - e.stopLoss) * e.quantity, 0);

  const unrealizedPnl = entries
    .filter((e) => e.status === 'ACTIVE')
    .reduce((sum, e) => sum + computeTradePnl(e, livePrices).pnlRupees, 0);

  const closedTrades = entries.filter(
    (e) =>
      e.status === 'TARGET_HIT' ||
      e.status === 'STOPPED_OUT' ||
      e.status === 'CLOSED'
  );
  const realizedPnl = closedTrades.reduce(
    (sum, e) => sum + computeTradePnl(e, livePrices).pnlRupees,
    0
  );
  const winningClosed = closedTrades.filter(
    (e) => computeTradePnl(e, livePrices).pnlRupees > 0
  ).length;
  const winRate =
    closedTrades.length > 0 ? (winningClosed / closedTrades.length) * 100 : null;

  const netTotalPnl = unrealizedPnl + realizedPnl;
  const riskPctOfCapital = capital > 0 ? (activeRisk / capital) * 100 : 0;

  const handleStatusChange = (entry: TradePlanEntry, nextStatus: TradePlanEntry['status']) => {
    const patch: Partial<TradePlanEntry> = { status: nextStatus };
    const key = `${entry.symbol}:${entry.exchange}`;
    if (
      nextStatus === 'TARGET_HIT' ||
      nextStatus === 'STOPPED_OUT' ||
      nextStatus === 'CLOSED'
    ) {
      if (entry.exitPrice === undefined) {
        patch.exitPrice =
          nextStatus === 'TARGET_HIT'
            ? entry.target1
            : nextStatus === 'STOPPED_OUT'
            ? entry.stopLoss
            : livePrices[key] ?? entry.entryPrice;
      }
      patch.closedAt = new Date().toISOString();
    } else {
      patch.closedAt = undefined;
    }
    onUpdateEntry(entry.id, patch);
  };

  const handleCreateTrade = (e: React.FormEvent) => {
    e.preventDefault();
    const sym = formSymbol.trim().toUpperCase().replace(/[^A-Z0-9&-]/g, '');
    const entryNum = Number(formEntry);
    const slNum = Number(formSl);
    const t1Num = Number(formT1);
    const qtyNum = Math.max(1, Math.round(Number(formQty) || 1));

    if (!sym || !Number.isFinite(entryNum) || entryNum <= 0) return;

    const safeSl =
      Number.isFinite(slNum) && slNum > 0
        ? slNum
        : Math.round(entryNum * (formSide === 'LONG' ? 0.95 : 1.05) * 100) / 100;
    const safeT1 =
      Number.isFinite(t1Num) && t1Num > 0
        ? t1Num
        : Math.round(entryNum * (formSide === 'LONG' ? 1.1 : 0.9) * 100) / 100;
    const riskDist = Math.abs(entryNum - safeSl);
    const t2Est =
      formSide === 'LONG'
        ? Math.round((entryNum + riskDist * 3) * 100) / 100
        : Math.round((entryNum - riskDist * 3) * 100) / 100;

    onAddEntry({
      symbol: sym,
      exchange: formExchange,
      name: sym,
      side: formSide,
      status: formStatus,
      entryPrice: Math.round(entryNum * 100) / 100,
      stopLoss: Math.round(safeSl * 100) / 100,
      target1: Math.round(safeT1 * 100) / 100,
      target2: t2Est,
      quantity: qtyNum,
      setupType: formSetup.trim() || 'Discretionary Setup',
      notes: formNotes.trim() || 'Logged directly in Trade Book',
    });

    setFormSymbol('');
    setFormEntry('');
    setFormSl('');
    setFormT1('');
    setFormNotes('');
    setShowAddForm(false);
  };

  const handleExportCsv = () => {
    const headers = [
      'Created IST',
      'Symbol',
      'Exchange',
      'Side',
      'Status',
      'Qty',
      'Entry',
      'Stop Loss',
      'Target 1',
      'Ref/Exit Price',
      'P&L (INR)',
      'Return %',
      'Setup',
      'Notes',
    ];
    const rows = [
      headers.join(','),
      ...filtered.map((e) => {
        const calc = computeTradePnl(e, livePrices);
        return [
          `"${formatIstDateTime(e.createdAt)}"`,
          e.symbol,
          e.exchange,
          e.side,
          e.status,
          e.quantity,
          e.entryPrice,
          e.stopLoss,
          e.target1,
          calc.referencePrice ?? '',
          Math.round(calc.pnlRupees * 100) / 100,
          Math.round(calc.pnlPct * 100) / 100,
          `"${e.setupType.replace(/"/g, '""')}"`,
          `"${e.notes.replace(/"/g, '""')}"`,
        ].join(',');
      }),
    ];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'dalaldesk_trade_book.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* 4-Card Portfolio & Risk KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Active Capital Deployed</div>
          <div className="mt-1 text-2xl font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
            {formatINR(activeExposure, 0)}
          </div>
          <div className="mt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {entries.filter((e) => e.status === 'ACTIVE').length} active ·{' '}
            {entries.filter((e) => e.status === 'WATCHING').length} watching
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Open Portfolio Risk</div>
          <div className="mt-1 text-2xl font-mono tabular-nums font-bold text-rose-700 dark:text-rose-400">
            {formatINR(activeRisk, 0)}
          </div>
          <div className="mt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {riskPctOfCapital.toFixed(2)}% of {formatINR(capital, 0)} capital
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Net P&amp;L (Live + Realized)</div>
          <div
            className={`mt-1 text-2xl font-mono tabular-nums font-bold ${
              netTotalPnl >= 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-rose-700 dark:text-rose-400'
            }`}
          >
            {netTotalPnl >= 0 ? '+' : ''}
            {formatINR(netTotalPnl, 0)}
          </div>
          <div className="mt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            Unrealized {unrealizedPnl >= 0 ? '+' : ''}
            {formatINR(unrealizedPnl, 0)} · Realized {realizedPnl >= 0 ? '+' : ''}
            {formatINR(realizedPnl, 0)}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Closed Trade Win Rate</div>
          <div className="mt-1 text-2xl font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
            {winRate !== null ? `${winRate.toFixed(0)}%` : '—'}
          </div>
          <div className="mt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {winningClosed}/{closedTrades.length} profitable closed trades
          </div>
        </div>
      </div>

      {/* Header Controls & Filters */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              Trade Plan Book &amp; Live P&amp;L Ledger
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Track live mark-to-market P&amp;L, record execution exit prices, and maintain strict stop-loss discipline.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={syncLiveQuotes}
              disabled={syncingPrices}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingPrices ? 'animate-spin' : ''}`} />
              Sync Live Prices
            </button>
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
              onClick={() => setShowAddForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 whitespace-nowrap shrink-0"
            >
              {showAddForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              {showAddForm ? 'Close Form' : 'New Trade Plan'}
            </button>
          </div>
        </div>

        {/* Inline Add Trade Form */}
        {showAddForm && (
          <form
            onSubmit={handleCreateTrade}
            className="p-4 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-3"
          >
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 text-xs">
              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1">Ticker</label>
                <input
                  type="text"
                  required
                  placeholder="RELIANCE"
                  value={formSymbol}
                  onChange={(e) => setFormSymbol(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono uppercase"
                />
              </div>
              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1">Exchange</label>
                <select
                  value={formExchange}
                  onChange={(e) => setFormExchange(e.target.value as Exchange)}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  <option value="NSE">NSE</option>
                  <option value="BSE">BSE</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1">Side</label>
                <select
                  value={formSide}
                  onChange={(e) => setFormSide(e.target.value as 'LONG' | 'SHORT')}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  <option value="LONG">LONG</option>
                  <option value="SHORT">SHORT</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1">Status</label>
                <select
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value as TradePlanEntry['status'])}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  <option value="ACTIVE">Active</option>
                  <option value="WATCHING">Watching</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1">Qty</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={formQty}
                  onChange={(e) => setFormQty(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1">Entry (₹)</label>
                <input
                  type="number"
                  step="0.05"
                  required
                  placeholder="0.00"
                  value={formEntry}
                  onChange={(e) => setFormEntry(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1">Stop Loss (₹)</label>
                <input
                  type="number"
                  step="0.05"
                  placeholder="Auto -5%"
                  value={formSl}
                  onChange={(e) => setFormSl(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-400 font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1">Target 1 (₹)</label>
                <input
                  type="number"
                  step="0.05"
                  placeholder="Auto +10%"
                  value={formT1}
                  onChange={(e) => setFormT1(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 text-xs">
              <input
                type="text"
                value={formSetup}
                onChange={(e) => setFormSetup(e.target.value)}
                placeholder="Setup tag (e.g. VCP Breakout, EMA 20 Pullback)"
                className="sm:w-64 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="Trade thesis, trigger condition, or catalyst notes..."
                className="flex-1 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                className="px-4 py-1.5 font-semibold rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 whitespace-nowrap shrink-0"
              >
                Add to Ledger
              </button>
            </div>
          </form>
        )}

        {/* Filter Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search ticker, setup, note..."
                className="pl-9 pr-3 py-1.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900 w-52"
              />
            </div>

            <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md">
              {(['ALL', 'LONG', 'SHORT'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSideFilter(s)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    sideFilter === s
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {s === 'ALL' ? 'All Sides' : s}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
            {(
              [
                { id: 'ALL', label: 'All' },
                { id: 'WATCHING', label: 'Watching' },
                { id: 'ACTIVE', label: 'Active' },
                { id: 'TARGET_HIT', label: 'Target Hit' },
                { id: 'STOPPED_OUT', label: 'Stopped' },
                { id: 'CLOSED', label: 'Closed' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Trade Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-3">
            <h3 className="text-base font-medium text-slate-900 dark:text-slate-100">
              No trade plans match this view
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-lg mx-auto">
              Log setups straight from the Market Scanner, calculate risk-sized orders in the Terminal Position Sizer, or click New Trade Plan above.
            </p>
            <button
              type="button"
              onClick={() => setShowAddForm(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200"
            >
              <Plus className="w-3.5 h-3.5" />
              Log First Trade Plan
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Ticker &amp; Logged IST</th>
                  <th className="py-3 px-3">Side</th>
                  <th className="py-3 px-3 text-right">Qty</th>
                  <th className="py-3 px-3 text-right">Entry</th>
                  <th className="py-3 px-3 text-right">SL / Target 1</th>
                  <th className="py-3 px-3 text-right">CMP / Exit</th>
                  <th className="py-3 px-3 text-right">Live / Realized P&amp;L</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {filtered.map((entry) => {
                  const calc = computeTradePnl(entry, livePrices);
                  const riskRupees =
                    Math.abs(entry.entryPrice - entry.stopLoss) * entry.quantity;
                  const isClosed =
                    entry.status === 'TARGET_HIT' ||
                    entry.status === 'STOPPED_OUT' ||
                    entry.status === 'CLOSED';

                  return (
                    <tr
                      key={entry.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => onSelectStock(entry.symbol, entry.exchange)}
                          className="text-left group"
                        >
                          <div className="font-semibold text-slate-900 dark:text-slate-100 group-hover:underline">
                            {entry.symbol} · {entry.exchange}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[260px]">
                            {formatIstDateTime(entry.createdAt)} · {entry.setupType}
                          </div>
                          {entry.notes && (
                            <div className="text-[11px] text-slate-400 dark:text-slate-500 truncate max-w-[260px]">
                              {entry.notes}
                            </div>
                          )}
                        </button>
                      </td>

                      <td className="py-3 px-3 text-xs font-mono font-semibold">
                        <span
                          className={
                            entry.side === 'LONG'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-700 dark:text-rose-400'
                          }
                        >
                          {entry.side}
                        </span>
                      </td>

                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {entry.quantity.toLocaleString('en-IN')}
                      </td>

                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {formatINR(entry.entryPrice)}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Risk {formatINR(riskRupees, 0)}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-right font-mono tabular-nums text-xs">
                        <div className="text-rose-700 dark:text-rose-400">
                          SL {formatINR(entry.stopLoss)}
                        </div>
                        <div className="text-emerald-700 dark:text-emerald-400">
                          T1 {formatINR(entry.target1)}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-right font-mono tabular-nums text-xs">
                        {isClosed ? (
                          <input
                            type="number"
                            step="0.05"
                            aria-label={`Exit price for ${entry.symbol}`}
                            value={entry.exitPrice ?? calc.referencePrice ?? entry.entryPrice}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              if (Number.isFinite(v) && v > 0) {
                                onUpdateEntry(entry.id, { exitPrice: v });
                              }
                            }}
                            className="w-24 px-2 py-1 text-right rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                          />
                        ) : calc.referencePrice !== null ? (
                          <div>
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {formatINR(calc.referencePrice)}
                            </div>
                            <div className="text-[11px] text-slate-400">Live CMP</div>
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {calc.referencePrice !== null ? (
                          <div>
                            <div
                              className={`font-semibold ${
                                calc.pnlRupees >= 0
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-rose-700 dark:text-rose-400'
                              }`}
                            >
                              {calc.pnlRupees >= 0 ? '+' : ''}
                              {formatINR(calc.pnlRupees, 0)}
                            </div>
                            <div
                              className={`text-[11px] ${
                                calc.pnlPct >= 0
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-rose-700 dark:text-rose-400'
                              }`}
                            >
                              {calc.pnlPct >= 0 ? '+' : ''}
                              {calc.pnlPct.toFixed(2)}%{' '}
                              {calc.isRealized ? '· Realized' : '· Live'}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">Pending</span>
                        )}
                      </td>

                      <td className="py-3 px-3">
                        <select
                          value={entry.status}
                          onChange={(e) =>
                            handleStatusChange(
                              entry,
                              e.target.value as TradePlanEntry['status']
                            )
                          }
                          className="px-2 py-1 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-slate-900"
                        >
                          <option value="WATCHING">Watching</option>
                          <option value="ACTIVE">Active</option>
                          <option value="TARGET_HIT">Target Hit</option>
                          <option value="STOPPED_OUT">Stopped Out</option>
                          <option value="CLOSED">Closed</option>
                        </select>
                      </td>

                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onRemoveEntry(entry.id)}
                          aria-label={`Delete ${entry.symbol} trade plan`}
                          className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

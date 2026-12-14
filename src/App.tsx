import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Moon,
  RefreshCw,
  Search,
  Sun,
  Wallet,
} from 'lucide-react';
import type {
  AiMarketPulse,
  AiStockBrief,
  Exchange,
  FiftyTwoWeekHighPayload,
  IndexQuote,
  PythonMarketTrendPayload,
  ScannerRow,
  SearchResultItem,
  StockAnalysisPayload,
  TickwireBacktestPayload,
  TickwireStrategyId,
  Timeframe,
  TradePlanEntry,
  UpstoxPortfolioPayload,
  UpstoxStatusPayload,
} from './types/trading';
import {
  formatIndianVolume,
  formatINR,
  formatPlainNumber,
  getVerdictStyle,
} from './utils/format';
import { CandlestickChart } from './components/CandlestickChart';
import { MarketScannerView } from './components/MarketScannerView';
import { MarketPulseView } from './components/MarketPulseView';
import { PositionSizer } from './components/PositionSizer';
import { AiStockBriefPanel } from './components/AiStockBriefPanel';
import { TradeBookView } from './components/TradeBookView';
import { FiftyTwoWeekHighView } from './components/FiftyTwoWeekHighView';
import { TickwireBacktestPanel } from './components/TickwireBacktestPanel';
import { UpstoxBrokerPanel } from './components/UpstoxBrokerPanel';
import { safeFetchJson } from './utils/api';

type ActiveTab = 'terminal' | 'highs' | 'scanner' | 'pulse' | 'tradebook';

const DEFAULT_WATCHLIST = [
  'RELIANCE',
  'TCS',
  'HDFCBANK',
  'ICICIBANK',
  'TMPV',
  'TRENT',
  'BEL',
  'DIXON',
];

const TIMEFRAMES: Timeframe[] = ['1D', '1W', '1M', '3M', '6M', '1Y'];

function loadLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [isDark, setIsDark] = useState<boolean>(() => {
    return loadLocal<boolean>('dalaldesk_dark', false);
  });
  const [activeTab, setActiveTab] = useState<ActiveTab>('terminal');
  const [symbol, setSymbol] = useState<string>('RELIANCE');
  const [exchange, setExchange] = useState<Exchange>('NSE');
  const [timeframe, setTimeframe] = useState<Timeframe>('6M');

  // Persisted Trader State
  const [watchlist, setWatchlist] = useState<string[]>(() =>
    loadLocal<string[]>('dalaldesk_watchlist', DEFAULT_WATCHLIST)
  );
  const [capital, setCapital] = useState<number>(() =>
    loadLocal<number>('dalaldesk_capital', 500000)
  );
  const [tradeBook, setTradeBook] = useState<TradePlanEntry[]>(() =>
    loadLocal<TradePlanEntry[]>('dalaldesk_tradebook', [])
  );

  // Market Data State
  const [indices, setIndices] = useState<IndexQuote[]>([]);
  const [stockData, setStockData] = useState<StockAnalysisPayload | null>(null);
  const [stockLoading, setStockLoading] = useState<boolean>(true);
  const [stockError, setStockError] = useState<string | null>(null);

  // Scanner State
  const [scannerRows, setScannerRows] = useState<ScannerRow[]>([]);
  const [scannerLoading, setScannerLoading] = useState<boolean>(false);
  const [scannerError, setScannerError] = useState<string | null>(null);

  // 52-Week High 100 Stocks State
  const [highsData, setHighsData] = useState<FiftyTwoWeekHighPayload | null>(null);
  const [highsLoading, setHighsLoading] = useState<boolean>(false);
  const [highsError, setHighsError] = useState<string | null>(null);

  // AI Brief State (cached per symbol:exchange in memory)
  const [briefMap, setBriefMap] = useState<Record<string, AiStockBrief>>({});
  const [briefLoading, setBriefLoading] = useState<boolean>(false);
  const [briefError, setBriefError] = useState<string | null>(null);

  // AI Market Pulse State
  const [marketPulse, setMarketPulse] = useState<AiMarketPulse | null>(null);
  const [pulseLoading, setPulseLoading] = useState<boolean>(false);
  const [pulseError, setPulseError] = useState<string | null>(null);

  // Python Quantitative Market Trend State
  const [pythonTrend, setPythonTrend] = useState<PythonMarketTrendPayload | null>(null);
  const [pythonTrendLoading, setPythonTrendLoading] = useState<boolean>(false);
  const [pythonTrendError, setPythonTrendError] = useState<string | null>(null);

  // TickWire Strategy Backtest State
  const [twStrategy, setTwStrategy] = useState<TickwireStrategyId>('ema_crossover');
  const [twFastPeriod, setTwFastPeriod] = useState<number>(20);
  const [twSlowPeriod, setTwSlowPeriod] = useState<number>(50);
  const [twData, setTwData] = useState<TickwireBacktestPayload | null>(null);
  const [twLoading, setTwLoading] = useState<boolean>(false);
  const [twError, setTwError] = useState<string | null>(null);

  // Upstox OAuth Broker Sync State
  const [upstoxStatus, setUpstoxStatus] = useState<UpstoxStatusPayload | null>(null);
  const [upstoxPortfolio, setUpstoxPortfolio] = useState<UpstoxPortfolioPayload | null>(null);
  const [upstoxLoading, setUpstoxLoading] = useState<boolean>(false);
  const [upstoxError, setUpstoxError] = useState<string | null>(null);

  // Search Autocomplete State
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResultItem[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem('dalaldesk_dark', JSON.stringify(isDark));
    } catch {
      // ignore storage quota errors
    }
  }, [isDark]);

  useEffect(() => {
    try {
      localStorage.setItem('dalaldesk_watchlist', JSON.stringify(watchlist));
    } catch {
      // ignore
    }
  }, [watchlist]);

  useEffect(() => {
    try {
      localStorage.setItem('dalaldesk_capital', JSON.stringify(capital));
    } catch {
      // ignore
    }
  }, [capital]);

  useEffect(() => {
    try {
      localStorage.setItem('dalaldesk_tradebook', JSON.stringify(tradeBook));
    } catch {
      // ignore
    }
  }, [tradeBook]);

  // Close search dropdown on outside click
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  const fetchIndices = useCallback(async () => {
    try {
      const data = await safeFetchJson<{ indices?: IndexQuote[] }>('/api/market/indices');
      if (Array.isArray(data.indices)) {
        setIndices(data.indices);
      }
    } catch {
      // silent retry on next poll
    }
  }, []);

  const fetchStock = useCallback(
    async (targetSym: string, targetEx: Exchange, targetTf: Timeframe) => {
      setStockLoading(true);
      setStockError(null);
      try {
        const data = await safeFetchJson<StockAnalysisPayload>(
          `/api/market/stock/${encodeURIComponent(targetSym)}?exchange=${targetEx}&timeframe=${targetTf}`
        );
        setStockData(data);
      } catch (err) {
        setStockError(err instanceof Error ? err.message : 'Market data unavailable');
      } finally {
        setStockLoading(false);
      }
    },
    []
  );

  const fetchScanner = useCallback(async (targetEx: Exchange) => {
    setScannerLoading(true);
    setScannerError(null);
    try {
      const data = await safeFetchJson<{ rows?: ScannerRow[] }>(
        `/api/market/scanner?exchange=${targetEx}`
      );
      setScannerRows(Array.isArray(data.rows) ? data.rows : []);
    } catch (err) {
      setScannerError(err instanceof Error ? err.message : 'Failed to scan market');
    } finally {
      setScannerLoading(false);
    }
  }, []);

  const fetchFiftyTwoWeekHighs = useCallback(async (limit = 100) => {
    setHighsLoading(true);
    setHighsError(null);
    try {
      const data = await safeFetchJson<FiftyTwoWeekHighPayload>(
        `/api/market/52-week-high?limit=${limit}`
      );
      setHighsData(data);
    } catch (err) {
      setHighsError(err instanceof Error ? err.message : '52-Week High feed failed');
    } finally {
      setHighsLoading(false);
    }
  }, []);

  const fetchPythonTrend = useCallback(async (targetEx: Exchange) => {
    setPythonTrendLoading(true);
    setPythonTrendError(null);
    try {
      const data = await safeFetchJson<PythonMarketTrendPayload>(
        `/api/market/python-trend?exchange=${targetEx}`
      );
      setPythonTrend(data);
    } catch (err) {
      setPythonTrendError(err instanceof Error ? err.message : 'Python market trend unavailable');
    } finally {
      setPythonTrendLoading(false);
    }
  }, []);

  const fetchTickwireBacktest = useCallback(
    async (
      targetSym: string,
      targetEx: Exchange,
      strategyOverride?: TickwireStrategyId
    ) => {
      setTwLoading(true);
      setTwError(null);
      try {
        const data = await safeFetchJson<TickwireBacktestPayload>(
          '/api/market/tickwire/backtest',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              symbol: targetSym,
              exchange: targetEx,
              strategyId: strategyOverride ?? twStrategy,
              initialCash: capital,
              fastPeriod: twFastPeriod,
              slowPeriod: twSlowPeriod,
            }),
          }
        );
        setTwData(data);
      } catch (err) {
        setTwError(
          err instanceof Error ? err.message : 'TickWire backtest unavailable'
        );
      } finally {
        setTwLoading(false);
      }
    },
    [twStrategy, capital, twFastPeriod, twSlowPeriod]
  );

  const fetchUpstoxPortfolio = useCallback(async () => {
    setUpstoxLoading(true);
    setUpstoxError(null);
    try {
      const data = await safeFetchJson<UpstoxPortfolioPayload>(
        '/api/upstox/portfolio',
        { credentials: 'include' },
        0
      );
      setUpstoxPortfolio(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upstox portfolio fetch failed';
      setUpstoxError(msg);
      if (msg.toLowerCase().includes('not connected') || msg.toLowerCase().includes('expired')) {
        setUpstoxPortfolio(null);
        setUpstoxStatus((prev) => (prev ? { ...prev, connected: false, profile: null } : prev));
      }
    } finally {
      setUpstoxLoading(false);
    }
  }, []);

  const fetchUpstoxStatus = useCallback(async () => {
    try {
      const st = await safeFetchJson<UpstoxStatusPayload>(
        '/api/upstox/status',
        { credentials: 'include' },
        1
      );
      setUpstoxStatus(st);
      if (!st.connected) {
        setUpstoxPortfolio(null);
      }
    } catch {
      // ignore transient status error on initial load
    }
  }, []);

  useEffect(() => {
    fetchIndices();
    fetchUpstoxStatus();
    const timer = setInterval(fetchIndices, 60_000);
    return () => clearInterval(timer);
  }, [fetchIndices, fetchUpstoxStatus]);

  useEffect(() => {
    if (upstoxStatus?.connected && !upstoxPortfolio && !upstoxLoading) {
      fetchUpstoxPortfolio();
    }
  }, [upstoxStatus?.connected, upstoxPortfolio, upstoxLoading, fetchUpstoxPortfolio]);

  useEffect(() => {
    fetchStock(symbol, exchange, timeframe);
  }, [symbol, exchange, timeframe, fetchStock]);

  useEffect(() => {
    if (activeTab === 'terminal') {
      fetchTickwireBacktest(symbol, exchange);
    }
  }, [symbol, exchange, activeTab]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const scannerStale = scannerRows.length === 0 || scannerRows[0]?.exchange !== exchange;
    if (activeTab === 'scanner' && scannerStale && !scannerLoading) {
      fetchScanner(exchange);
    }
    if (activeTab === 'highs' && !highsData && !highsLoading) {
      fetchFiftyTwoWeekHighs(100);
    }
    const pulseStale = !pythonTrend || pythonTrend.exchange !== exchange;
    if (activeTab === 'pulse' && pulseStale && !pythonTrendLoading) {
      fetchPythonTrend(exchange);
    }
  }, [
    activeTab,
    exchange,
    scannerRows,
    scannerLoading,
    fetchScanner,
    highsData,
    highsLoading,
    fetchFiftyTwoWeekHighs,
    pythonTrend,
    pythonTrendLoading,
    fetchPythonTrend,
  ]);

  // Search debounce
  useEffect(() => {
    if (!searchOpen) return;
    const handle = setTimeout(async () => {
      try {
        const data = await safeFetchJson<{ results?: SearchResultItem[] }>(
          `/api/market/search?q=${encodeURIComponent(searchQuery)}`,
          undefined,
          0
        );
        setSearchResults(data.results ?? []);
      } catch {
        // ignore search error
      }
    }, 180);
    return () => clearTimeout(handle);
  }, [searchQuery, searchOpen]);

  const handleRunStockAiBrief = useCallback(async () => {
    const key = `${symbol}:${exchange}`;
    setActiveTab('terminal');
    setBriefLoading(true);
    setBriefError(null);
    try {
      const data = await safeFetchJson<{ brief: AiStockBrief }>('/api/analyst/stock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol, exchange }),
      }, 1);
      setBriefMap((prev) => ({ ...prev, [key]: data.brief }));
    } catch (err) {
      setBriefError(err instanceof Error ? err.message : 'AI analyst failed');
    } finally {
      setBriefLoading(false);
    }
  }, [symbol, exchange]);

  const handleRunMarketPulse = useCallback(async () => {
    setPulseLoading(true);
    setPulseError(null);
    try {
      const data = await safeFetchJson<{ pulse: AiMarketPulse }>(
        '/api/analyst/market-pulse',
        { method: 'POST' },
        1
      );
      setMarketPulse(data.pulse);
    } catch (err) {
      setPulseError(err instanceof Error ? err.message : 'Market pulse request failed');
    } finally {
      setPulseLoading(false);
    }
  }, []);

  const handleSelectTicker = (nextSymbol: string, nextExchange?: Exchange) => {
    setSymbol(nextSymbol);
    if (nextExchange) setExchange(nextExchange);
    setBriefError(null);
    setSearchOpen(false);
    setSearchQuery('');
    setActiveTab('terminal');
  };

  const toggleWatchlist = (sym: string) => {
    setWatchlist((prev) =>
      prev.includes(sym) ? prev.filter((s) => s !== sym) : [sym, ...prev]
    );
  };

  const handleAddTradePlan = (entry: Omit<TradePlanEntry, 'id' | 'createdAt'>) => {
    const item: TradePlanEntry = {
      ...entry,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString(),
    };
    setTradeBook((prev) => [item, ...prev]);
  };

  const handleUpdateTradeEntry = (id: string, patch: Partial<TradePlanEntry>) => {
    setTradeBook((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  };

  const handleRemoveTrade = (id: string) => {
    setTradeBook((prev) => prev.filter((t) => t.id !== id));
  };

  const activeBrief = briefMap[`${symbol}:${exchange}`] ?? null;
  const tech = stockData?.technicals;
  const verdictStyle = tech ? getVerdictStyle(tech.verdict) : null;
  const inWatchlist = watchlist.includes(symbol);

  const nifty = indices.find((i) => i.id === 'NIFTY50');
  const sensex = indices.find((i) => i.id === 'SENSEX');
  const vix = indices.find((i) => i.id === 'INDIAVIX');

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 transition-colors">
      {/* Strict 3-Zone Top Bar */}
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand wordmark only */}
          <button
            type="button"
            onClick={() => setActiveTab('terminal')}
            className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 font-display"
          >
            DalalDesk
          </button>

          {/* Zone 2: 5 single-line nav links */}
          <nav className="flex items-center gap-6 overflow-x-auto">
            {(
              [
                { id: 'terminal', label: 'Terminal' },
                { id: 'highs', label: '52W Highs' },
                { id: 'scanner', label: 'Scanner' },
                { id: 'pulse', label: 'Market Pulse' },
                { id: 'tradebook', label: 'Trade Book' },
              ] as const
            ).map((nav) => {
              const active = activeTab === nav.id;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => setActiveTab(nav.id)}
                  className={`py-5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-slate-900 dark:border-slate-100 text-slate-900 dark:text-slate-100'
                      : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {nav.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={handleRunStockAiBrief}
              disabled={briefLoading}
              className="px-4 py-2 text-xs font-semibold rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {briefLoading ? 'Analyzing...' : 'Analyze Stock'}
            </button>
          </div>
        </div>
      </header>

      {/* Workspace Control Strip (Search, Indices, Exchange Toggle, Theme Switch, Watchlist) */}
      <div className="bg-white dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          {/* Left: Search & Watchlist quick picks */}
          <div className="flex flex-wrap items-center gap-3">
            <div ref={searchBoxRef} className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && searchResults.length > 0) {
                    handleSelectTicker(searchResults[0].symbol, searchResults[0].exchange);
                  }
                }}
                placeholder="Search NSE / BSE ticker..."
                className="pl-9 pr-3 py-1.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-slate-400 w-60"
              />

              {searchOpen && (
                <div className="absolute left-0 mt-1.5 w-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md shadow-lg z-40 max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {searchResults.length === 0 ? (
                    <div className="px-3.5 py-3 text-xs text-slate-500 dark:text-slate-400">
                      Type an NSE or BSE company or symbol (e.g. ZOMATO, HAL, TCS)...
                    </div>
                  ) : (
                    searchResults.map((item) => (
                      <button
                        key={item.yahooSymbol}
                        type="button"
                        onClick={() => handleSelectTicker(item.symbol, item.exchange)}
                        className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {item.symbol}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {item.name}
                          </div>
                        </div>
                        <span className="text-xs font-mono font-medium text-slate-500 dark:text-slate-400 shrink-0">
                          {item.exchange}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Watchlist Quick Bar */}
            <div className="flex items-center gap-1 overflow-x-auto max-w-full py-0.5">
              {watchlist.map((item) => {
                const isSelected = symbol === item && activeTab === 'terminal';
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => handleSelectTicker(item)}
                    className={`px-2.5 py-1 text-xs font-mono font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                      isSelected
                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Live Indices + Exchange + Theme */}
          <div className="flex flex-wrap items-center justify-between lg:justify-end gap-4">
            <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
              {nifty && (
                <div className="flex items-center gap-1.5 whitespace-nowrap">
                  <span className="text-slate-500 dark:text-slate-400">NIFTY</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {formatPlainNumber(nifty.price, 0)}
                  </span>
                  <span
                    className={
                      nifty.changePercent >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }
                  >
                    {nifty.changePercent >= 0 ? '+' : ''}
                    {nifty.changePercent.toFixed(2)}%
                  </span>
                </div>
              )}
              {sensex && (
                <div className="hidden sm:flex items-center gap-1.5 whitespace-nowrap">
                  <span className="text-slate-500 dark:text-slate-400">SENSEX</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {formatPlainNumber(sensex.price, 0)}
                  </span>
                  <span
                    className={
                      sensex.changePercent >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }
                  >
                    {sensex.changePercent >= 0 ? '+' : ''}
                    {sensex.changePercent.toFixed(2)}%
                  </span>
                </div>
              )}
              {vix && (
                <div className="hidden md:flex items-center gap-1.5 whitespace-nowrap">
                  <span className="text-slate-500 dark:text-slate-400">VIX</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {vix.price.toFixed(2)}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md">
                {(['NSE', 'BSE'] as const).map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    onClick={() => {
                      setExchange(ex);
                      if (activeTab === 'scanner') fetchScanner(ex);
                    }}
                    className={`px-2.5 py-1 text-xs font-mono font-semibold rounded transition-colors whitespace-nowrap ${
                      exchange === ex
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {ex}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setActiveTab('tradebook')}
                title="Open Upstox Broker Sync & Trade Book"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                  upstoxStatus?.connected
                    ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 bg-emerald-50/60 dark:bg-emerald-950/30 hover:bg-emerald-50 dark:hover:bg-emerald-950/50'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Wallet className="w-3.5 h-3.5" />
                {upstoxStatus?.connected ? 'Upstox Live' : 'Upstox'}
              </button>

              <button
                type="button"
                onClick={() => setIsDark((d) => !d)}
                aria-label="Toggle light or dark theme"
                className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Container */}
      <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6">
        {activeTab === 'highs' && (
          <FiftyTwoWeekHighView
            data={highsData}
            loading={highsLoading}
            error={highsError}
            onRefresh={(limit) => fetchFiftyTwoWeekHighs(limit)}
            onSelectStock={(sym) => handleSelectTicker(sym, 'NSE')}
          />
        )}

        {activeTab === 'scanner' && (
          <MarketScannerView
            rows={scannerRows}
            loading={scannerLoading}
            error={scannerError}
            exchange={exchange}
            capital={capital}
            onRefresh={() => fetchScanner(exchange)}
            onSelectStock={(sym) => handleSelectTicker(sym, exchange)}
            onLogTradePlan={handleAddTradePlan}
          />
        )}

        {activeTab === 'pulse' && (
          <MarketPulseView
            indices={indices}
            exchange={exchange}
            pythonTrend={pythonTrend}
            pythonLoading={pythonTrendLoading}
            pythonError={pythonTrendError}
            onRefreshPythonTrend={() => fetchPythonTrend(exchange)}
            onSelectStock={(sym) => handleSelectTicker(sym, exchange)}
            pulse={marketPulse}
            loading={pulseLoading}
            error={pulseError}
            onGeneratePulse={handleRunMarketPulse}
          />
        )}

        {activeTab === 'tradebook' && (
          <div className="space-y-6">
            <UpstoxBrokerPanel
              status={upstoxStatus}
              portfolio={upstoxPortfolio}
              loading={upstoxLoading}
              error={upstoxError}
              onRefreshStatus={fetchUpstoxStatus}
              onRefreshPortfolio={fetchUpstoxPortfolio}
              onDisconnected={() => {
                setUpstoxPortfolio(null);
                setUpstoxError(null);
                setUpstoxStatus((prev) =>
                  prev ? { ...prev, connected: false, profile: null } : prev
                );
              }}
              onUseMarginAsCapital={(margin) => setCapital(margin)}
              onSelectStock={(sym, ex) => handleSelectTicker(sym, ex)}
            />

            <TradeBookView
              entries={tradeBook}
              capital={capital}
              onAddEntry={handleAddTradePlan}
              onUpdateEntry={handleUpdateTradeEntry}
              onRemoveEntry={handleRemoveTrade}
              onSelectStock={(sym, ex) => handleSelectTicker(sym, ex)}
            />
          </div>
        )}

        {activeTab === 'terminal' && (
          <div className="space-y-6">
            {stockError && (
              <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-lg px-4 py-3 text-sm text-rose-800 dark:text-rose-200 flex items-center justify-between gap-4">
                <span>{stockError}</span>
                <button
                  type="button"
                  onClick={() => fetchStock(symbol, exchange, timeframe)}
                  className="px-3 py-1.5 text-xs font-medium bg-rose-700 text-white rounded hover:bg-rose-800 whitespace-nowrap shrink-0"
                >
                  Retry
                </button>
              </div>
            )}

            {/* Stock Header & Live Signal Strip */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
              {stockLoading && !stockData ? (
                <div className="animate-pulse space-y-3">
                  <div className="h-6 bg-slate-100 dark:bg-slate-800 rounded w-1/3" />
                  <div className="h-9 bg-slate-100 dark:bg-slate-800 rounded w-1/4" />
                </div>
              ) : stockData && tech && verdictStyle ? (
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>{stockData.yahooSymbol}</span>
                      <span aria-hidden="true">·</span>
                      <span>{stockData.sector}</span>
                      <span aria-hidden="true">·</span>
                      <span>{tech.trendStage}</span>
                    </div>

                    <div className="mt-1 flex flex-wrap items-baseline gap-3">
                      <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
                        {stockData.name}
                      </h1>
                      <button
                        type="button"
                        onClick={() => toggleWatchlist(stockData.symbol)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                      >
                        <Bookmark
                          className={`w-3.5 h-3.5 ${
                            inWatchlist ? 'fill-slate-900 dark:fill-slate-100 text-slate-900 dark:text-slate-100' : ''
                          }`}
                        />
                        {inWatchlist ? 'In Watchlist' : 'Add to Watchlist'}
                      </button>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-baseline gap-4">
                      <span className="text-3xl font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                        {formatINR(tech.cmp)}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 text-sm font-mono tabular-nums font-semibold ${
                          tech.change >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {tech.change >= 0 ? (
                          <ArrowUp className="w-4 h-4" />
                        ) : (
                          <ArrowDown className="w-4 h-4" />
                        )}
                        {tech.change >= 0 ? '+' : ''}
                        {formatPlainNumber(tech.change)} ({tech.changePercent >= 0 ? '+' : ''}
                        {tech.changePercent.toFixed(2)}%)
                      </span>
                      <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        52W: {formatINR(tech.fiftyTwoWeekLow, 0)} – {formatINR(tech.fiftyTwoWeekHigh, 0)} · Vol {formatIndianVolume(tech.volume)} ({tech.volumeRatio.toFixed(2)}x)
                      </span>
                    </div>
                  </div>

                  {/* Right Side: Quant Verdict + Timeframe Controls */}
                  <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="text-right hidden sm:block">
                        <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                          {tech.setupType}
                        </div>
                        <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {tech.bullishCount}/{tech.totalRules} bullish rules · R:R 1:{tech.targets.riskReward.toFixed(1)}
                        </div>
                      </div>
                      <div
                        className={`px-3.5 py-2 rounded-md border text-sm font-semibold whitespace-nowrap ${verdictStyle.surfaceClass} ${verdictStyle.textClass}`}
                      >
                        {tech.verdict}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md">
                        {TIMEFRAMES.map((tf) => (
                          <button
                            key={tf}
                            type="button"
                            onClick={() => setTimeframe(tf)}
                            className={`px-2.5 py-1 text-xs font-mono font-medium rounded transition-colors whitespace-nowrap ${
                              timeframe === tf
                                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                            }`}
                          >
                            {tf}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => fetchStock(symbol, exchange, timeframe)}
                        disabled={stockLoading}
                        aria-label="Refresh quote"
                        className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${stockLoading ? 'animate-spin' : ''}`} />
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>

            {/* Primary 12-Col Terminal Grid */}
            {stockData && tech && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left 8 Cols: Interactive Chart + AI Super Trader Brief */}
                <div className="lg:col-span-8 space-y-6">
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                    <CandlestickChart
                      candles={stockData.candles}
                      technicals={tech}
                      symbol={stockData.symbol}
                      isDark={isDark}
                    />
                  </div>

                  <AiStockBriefPanel
                    symbol={stockData.symbol}
                    exchange={stockData.exchange}
                    brief={activeBrief}
                    loading={briefLoading}
                    error={briefError}
                    onRunAnalysis={handleRunStockAiBrief}
                  />

                  <TickwireBacktestPanel
                    symbol={stockData.symbol}
                    exchange={stockData.exchange}
                    capital={capital}
                    data={twData}
                    loading={twLoading}
                    error={twError}
                    strategyId={twStrategy}
                    fastPeriod={twFastPeriod}
                    slowPeriod={twSlowPeriod}
                    onStrategyChange={setTwStrategy}
                    onFastPeriodChange={setTwFastPeriod}
                    onSlowPeriodChange={setTwSlowPeriod}
                    onRunBacktest={(override) =>
                      fetchTickwireBacktest(stockData.symbol, stockData.exchange, override)
                    }
                    isDark={isDark}
                  />
                </div>

                {/* Right 4 Cols: Execution Plan, Quant Checklist, Pivots, Position Sizer */}
                <div className="lg:col-span-4 space-y-6">
                  {/* Actionable Buy / Sell Levels */}
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 pb-3 border-b border-slate-200 dark:border-slate-800">
                      Buy &amp; Sell Trade Levels
                    </h2>

                    <div className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                      <div className="py-3 flex items-center justify-between gap-2">
                        <span className="text-slate-500 dark:text-slate-400">Entry Zone</span>
                        <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                          {formatINR(tech.entryZone.low)} – {formatINR(tech.entryZone.high)}
                        </span>
                      </div>
                      <div className="py-3 flex items-center justify-between gap-2">
                        <span className="text-slate-500 dark:text-slate-400">Stop Loss (Exit)</span>
                        <span className="font-mono tabular-nums font-semibold text-rose-700 dark:text-rose-400">
                          {formatINR(tech.stopLoss.price)} (-{tech.stopLoss.percentFromCmp.toFixed(1)}%)
                        </span>
                      </div>
                      <div className="py-3 flex items-center justify-between gap-2">
                        <span className="text-slate-500 dark:text-slate-400">Target 1 (Book 50%)</span>
                        <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                          {formatINR(tech.targets.t1)} ({tech.targets.t1Percent >= 0 ? '+' : ''}
                          {tech.targets.t1Percent.toFixed(1)}%)
                        </span>
                      </div>
                      <div className="py-3 flex items-center justify-between gap-2">
                        <span className="text-slate-500 dark:text-slate-400">Target 2 (Trail Rest)</span>
                        <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                          {formatINR(tech.targets.t2)} ({tech.targets.t2Percent >= 0 ? '+' : ''}
                          {tech.targets.t2Percent.toFixed(1)}%)
                        </span>
                      </div>
                    </div>

                    <div className="mt-2 pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      <div>
                        <strong className="text-slate-800 dark:text-slate-200">Trigger:</strong>{' '}
                        {tech.entryZone.trigger}
                      </div>
                      {tech.buySignals && tech.buySignals.length > 0 && (
                        <div className="text-emerald-700 dark:text-emerald-400">
                          <strong>Buy Signal:</strong> {tech.buySignals[0]}
                        </div>
                      )}
                      {tech.sellSignals && tech.sellSignals.length > 0 && (
                        <div className="text-rose-700 dark:text-rose-400">
                          <strong>Sell / Exit Rule:</strong> {tech.sellSignals[0]}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 7-Rule Quantitative Checklist */}
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
                    <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                      <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        Trend &amp; Momentum Checklist
                      </h2>
                      <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {tech.bullishCount}/{tech.totalRules} Bullish
                      </span>
                    </div>

                    <div className="divide-y divide-slate-200 dark:divide-slate-800">
                      {tech.checklist.map((item, idx) => (
                        <div key={idx} className="py-2.5 first:pt-3 last:pb-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                              {item.label}
                            </span>
                            <span
                              className={`text-[11px] font-mono font-semibold ${
                                item.status === 'bullish'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : item.status === 'bearish'
                                  ? 'text-rose-700 dark:text-rose-400'
                                  : 'text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {item.status === 'bullish'
                                ? 'BULLISH'
                                : item.status === 'bearish'
                                ? 'BEARISH'
                                : 'NEUTRAL'}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                            {item.detail}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Floor Pivots & Key Technicals */}
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 pb-3 border-b border-slate-200 dark:border-slate-800">
                      Key Pivots &amp; Volatility
                    </h2>
                    <div className="grid grid-cols-3 gap-3 pt-3 text-xs font-mono tabular-nums">
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">Support S2</div>
                        <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                          {formatINR(tech.pivots.s2, 1)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">Support S1</div>
                        <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                          {formatINR(tech.pivots.s1, 1)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">Pivot</div>
                        <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                          {formatINR(tech.pivots.pivot, 1)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">Resist R1</div>
                        <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                          {formatINR(tech.pivots.r1, 1)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">Resist R2</div>
                        <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                          {formatINR(tech.pivots.r2, 1)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">ATR (14)</div>
                        <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                          {formatINR(tech.atr14, 1)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">ADX (14)</div>
                        <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                          {tech.adx14 !== null && tech.adx14 !== undefined ? tech.adx14.toFixed(1) : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">Volatility Squeeze</div>
                        <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                          {tech.bollingerSqueeze ? 'VCP Active' : 'Normal'}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">Quant Engine</div>
                        <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                          Python 3.11
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Position Sizer */}
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 pb-3 mb-3 border-b border-slate-200 dark:border-slate-800">
                      Position Sizer &amp; Trade Logger
                    </h2>
                    <PositionSizer
                      stock={stockData}
                      capital={capital}
                      onCapitalChange={setCapital}
                      onAddTradePlan={handleAddTradePlan}
                      upstoxConnected={Boolean(upstoxStatus?.connected)}
                      onUpstoxOrderPlaced={fetchUpstoxPortfolio}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

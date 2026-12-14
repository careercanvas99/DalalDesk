import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  LogOut,
  RefreshCw,
  Wallet,
  XCircle,
} from 'lucide-react';
import type {
  Exchange,
  UpstoxPortfolioPayload,
  UpstoxStatusPayload,
} from '../types/trading';
import { formatINR } from '../utils/format';

interface UpstoxBrokerPanelProps {
  status: UpstoxStatusPayload | null;
  portfolio: UpstoxPortfolioPayload | null;
  loading: boolean;
  error: string | null;
  onRefreshStatus: () => void;
  onRefreshPortfolio: () => void;
  onDisconnected: () => void;
  onUseMarginAsCapital: (margin: number) => void;
  onSelectStock: (symbol: string, exchange: Exchange) => void;
}

type BrokerViewTab = 'holdings' | 'positions' | 'mtf' | 'orders' | 'trades';

const CANCELLABLE_STATUSES = new Set([
  'OPEN',
  'PENDING',
  'TRIGGER PENDING',
  'VALIDATION PENDING',
  'PUT ORDER REQ RECEIVED',
  'MODIFY VALIDATION PENDING',
  'AFTER MARKET ORDER REQ RECEIVED',
]);

export const UpstoxBrokerPanel: React.FC<UpstoxBrokerPanelProps> = ({
  status,
  portfolio,
  loading,
  error,
  onRefreshStatus,
  onRefreshPortfolio,
  onDisconnected,
  onUseMarginAsCapital,
  onSelectStock,
}) => {
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [copiedUri, setCopiedUri] = useState(false);
  const [copiedMargin, setCopiedMargin] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<BrokerViewTab>('holdings');
  const [confirmCancelOrderId, setConfirmCancelOrderId] = useState<string | null>(null);
  const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(null);
  const [orderActionMsg, setOrderActionMsg] = useState<string | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setConnectError(null);
        onRefreshStatus();
        onRefreshPortfolio();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setConnectError(event.data.error || 'Upstox authorization failed');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [onRefreshStatus, onRefreshPortfolio]);

  const handleConnect = async () => {
    setConnectError(null);
    setConnecting(true);
    try {
      const res = await fetch('/api/upstox/url', { credentials: 'include' });
      const raw = await res.text();
      const data = JSON.parse(raw) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error || 'Failed to initiate Upstox OAuth');
      }

      const popup = window.open(
        data.url,
        'upstox_oauth_popup',
        'width=600,height=720'
      );
      if (!popup) {
        setConnecting(false);
        setConnectError('Popup blocked. Please allow popups for this site to sign in to Upstox.');
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        try {
          const stRes = await fetch('/api/upstox/status', { credentials: 'include' });
          if (stRes.ok) {
            const st = (await stRes.json()) as UpstoxStatusPayload;
            if (st.connected) {
              onRefreshStatus();
              onRefreshPortfolio();
            }
          }
        } catch {
          // ignore transient status check on manual close
        }
      }, 500);
    } catch (err) {
      setConnecting(false);
      setConnectError(err instanceof Error ? err.message : 'Upstox login failed');
    }
  };

  const handleDisconnect = async () => {
    try {
      await fetch('/api/upstox/logout', {
        method: 'POST',
        credentials: 'include',
      });
    } finally {
      onDisconnected();
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    setCancellingOrderId(orderId);
    setOrderActionMsg(null);
    try {
      const res = await fetch(`/api/upstox/order/${encodeURIComponent(orderId)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const json = (await res.json()) as { orderId?: string; error?: string };
      if (!res.ok) {
        throw new Error(json.error || 'Failed to cancel order');
      }
      setConfirmCancelOrderId(null);
      setOrderActionMsg(`Cancelled order ${json.orderId || orderId} via Upstox V3.`);
      onRefreshPortfolio();
    } catch (err) {
      setOrderActionMsg(err instanceof Error ? err.message : 'Cancel request failed');
    } finally {
      setCancellingOrderId(null);
    }
  };

  const callbackUrl = `${window.location.origin}/auth/callback`;

  const handleCopyUri = async () => {
    try {
      await navigator.clipboard.writeText(callbackUrl);
      setCopiedUri(true);
      setTimeout(() => setCopiedUri(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const normalizeEx = (ex: string): Exchange =>
    ex.toUpperCase().includes('BSE') ? 'BSE' : 'NSE';

  const displayError = connectError || error;
  const activeProfile = portfolio?.profile || status?.profile;

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Wallet className="w-4 h-4 text-slate-700 dark:text-slate-300" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Upstox Live Broker Sync (API v2 / v3)
            </h2>
            {status?.connected && activeProfile && (
              <span className="text-xs font-mono text-emerald-700 dark:text-emerald-400">
                Connected · {activeProfile.userName} ({activeProfile.userId})
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Syncs equity &amp; MTF margin, Demat holdings, intraday/F&amp;O positions, MTF positions (v3), orders, and executed day trades via Upstox OAuth 2.0.
          </p>
          {status?.connected && portfolio && (
            <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-600 dark:text-slate-400">
              {portfolio.marketStatus.map((ms) => (
                <span key={ms.exchange}>
                  {ms.exchange}:{' '}
                  <strong
                    className={
                      ms.status.includes('OPEN')
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-700 dark:text-slate-300'
                    }
                  >
                    {ms.status}
                  </strong>
                </span>
              ))}
              {activeProfile?.products && activeProfile.products.length > 0 && (
                <span>Products: {activeProfile.products.join(', ')}</span>
              )}
              {activeProfile?.ddpi !== undefined && (
                <span>DDPI: {activeProfile.ddpi ? 'Enabled' : 'Off'}</span>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {status?.connected ? (
            <>
              {portfolio && portfolio.funds.availableMargin > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onUseMarginAsCapital(Math.round(portfolio.funds.availableMargin));
                    setCopiedMargin(true);
                    setTimeout(() => setCopiedMargin(false), 1800);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  {copiedMargin ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      Capital Synced
                    </>
                  ) : (
                    'Use Margin as Capital'
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={onRefreshPortfolio}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh Upstox
              </button>
              <button
                type="button"
                onClick={handleDisconnect}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                Disconnect
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleConnect}
              disabled={connecting || !status?.configured}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              {connecting ? 'Waiting for Upstox...' : 'Connect Upstox Account'}
            </button>
          )}
        </div>
      </div>

      {displayError && (
        <div
          role="alert"
          className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-md px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200"
        >
          {displayError}
        </div>
      )}

      {orderActionMsg && (
        <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-md px-3.5 py-2 text-xs text-slate-700 dark:text-slate-200">
          {orderActionMsg}
        </div>
      )}

      {/* Setup Guidance when not connected */}
      {!status?.connected && (
        <div className="p-3.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs space-y-2">
          <div className="font-semibold text-slate-800 dark:text-slate-200">
            {status?.configured
              ? 'Upstox API credentials detected on server — click Connect Upstox Account to sign in.'
              : 'Upstox Setup: Add UPSTOX_API_KEY & UPSTOX_API_SECRET in AI Studio Settings > Secrets'}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-slate-600 dark:text-slate-400">
            <span>Redirect URI for your Upstox App:</span>
            <code className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-slate-900 dark:text-slate-100">
              {callbackUrl}
            </code>
            <button
              type="button"
              onClick={handleCopyUri}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {copiedUri ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
              {copiedUri ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>
      )}

      {/* Connected Broker Portfolio View */}
      {status?.connected && portfolio && (
        <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3 rounded-md border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Available Equity Margin</div>
              <div className="mt-1 text-lg font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                {formatINR(portfolio.funds.availableMargin, 0)}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Used: {formatINR(portfolio.funds.usedMargin, 0)}
                {portfolio.funds.commodityAvailableMargin > 0
                  ? ` · MCX: ${formatINR(portfolio.funds.commodityAvailableMargin, 0)}`
                  : ''}
              </div>
            </div>

            <div className="p-3 rounded-md border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Demat Holdings Value</div>
              <div className="mt-1 text-lg font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                {formatINR(portfolio.summary.totalCurrentValue, 0)}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Invested: {formatINR(portfolio.summary.totalInvested, 0)}
              </div>
            </div>

            <div className="p-3 rounded-md border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Holdings P&amp;L</div>
              <div
                className={`mt-1 text-lg font-mono tabular-nums font-bold ${
                  portfolio.summary.totalHoldingsPnl >= 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {portfolio.summary.totalHoldingsPnl >= 0 ? '+' : ''}
                {formatINR(portfolio.summary.totalHoldingsPnl, 0)}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {portfolio.holdings.length} stocks held · {portfolio.mtfPositions.length} MTF
              </div>
            </div>

            <div className="p-3 rounded-md border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Today&apos;s Positions P&amp;L</div>
              <div
                className={`mt-1 text-lg font-mono tabular-nums font-bold ${
                  portfolio.summary.totalPositionsPnl >= 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {portfolio.summary.totalPositionsPnl >= 0 ? '+' : ''}
                {formatINR(portfolio.summary.totalPositionsPnl, 0)}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {portfolio.orders.length} orders · {portfolio.trades.length} fills today
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md w-fit">
            {(
              [
                { id: 'holdings', label: `Holdings (${portfolio.holdings.length})` },
                { id: 'positions', label: `Positions (${portfolio.positions.length})` },
                { id: 'mtf', label: `MTF (${portfolio.mtfPositions.length})` },
                { id: 'orders', label: `Orders (${portfolio.orders.length})` },
                { id: 'trades', label: `Day Trades (${portfolio.trades.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSubTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  activeSubTab === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeSubTab === 'holdings' && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
              {portfolio.holdings.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No long-term Demat holdings returned for this Upstox account.
                </div>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="py-2.5 px-3">Stock</th>
                      <th className="py-2.5 px-2 text-right">Qty</th>
                      <th className="py-2.5 px-2 text-right">Avg Price</th>
                      <th className="py-2.5 px-2 text-right">LTP</th>
                      <th className="py-2.5 px-2 text-right">Value</th>
                      <th className="py-2.5 px-3 text-right">P&amp;L</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
                    {portfolio.holdings.map((h, i) => (
                      <tr
                        key={`${h.symbol}-${i}`}
                        onClick={() => onSelectStock(h.symbol, normalizeEx(h.exchange))}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                      >
                        <td className="py-2.5 px-3 font-sans">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {h.symbol} · {h.exchange}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                            {h.companyName}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-right">{h.quantity}</td>
                        <td className="py-2.5 px-2 text-right">{formatINR(h.averagePrice)}</td>
                        <td className="py-2.5 px-2 text-right font-semibold">{formatINR(h.lastPrice)}</td>
                        <td className="py-2.5 px-2 text-right">{formatINR(h.currentValue, 0)}</td>
                        <td
                          className={`py-2.5 px-3 text-right font-semibold ${
                            h.pnl >= 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {h.pnl >= 0 ? '+' : ''}
                          {formatINR(h.pnl, 0)} ({h.pnlPercent >= 0 ? '+' : ''}
                          {h.pnlPercent.toFixed(1)}%)
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {activeSubTab === 'positions' && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
              {portfolio.positions.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No open intraday or F&amp;O positions today.
                </div>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="py-2.5 px-3">Contract / Symbol</th>
                      <th className="py-2.5 px-2">Prod</th>
                      <th className="py-2.5 px-2 text-right">Net Qty</th>
                      <th className="py-2.5 px-2 text-right">Buy Avg</th>
                      <th className="py-2.5 px-2 text-right">LTP</th>
                      <th className="py-2.5 px-3 text-right">P&amp;L</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
                    {portfolio.positions.map((p, i) => (
                      <tr
                        key={`${p.symbol}-${i}`}
                        onClick={() => onSelectStock(p.symbol, normalizeEx(p.exchange))}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                      >
                        <td className="py-2.5 px-3 font-sans font-semibold text-slate-900 dark:text-slate-100">
                          {p.symbol} · {p.exchange}
                        </td>
                        <td className="py-2.5 px-2 text-slate-600 dark:text-slate-400">{p.product}</td>
                        <td className="py-2.5 px-2 text-right">{p.quantity}</td>
                        <td className="py-2.5 px-2 text-right">{formatINR(p.buyPrice)}</td>
                        <td className="py-2.5 px-2 text-right">{formatINR(p.lastPrice)}</td>
                        <td
                          className={`py-2.5 px-3 text-right font-semibold ${
                            p.pnl >= 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {p.pnl >= 0 ? '+' : ''}
                          {formatINR(p.pnl, 0)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {activeSubTab === 'mtf' && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
              {portfolio.mtfPositions.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No active MTF (Margin Trade Funding) positions returned by Upstox V3.
                </div>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="py-2.5 px-3">Symbol</th>
                      <th className="py-2.5 px-2 text-right">Qty (Overnight)</th>
                      <th className="py-2.5 px-2 text-right">Avg Price</th>
                      <th className="py-2.5 px-2 text-right">LTP</th>
                      <th className="py-2.5 px-2 text-right">Buy Value</th>
                      <th className="py-2.5 px-3 text-right">P&amp;L</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
                    {portfolio.mtfPositions.map((m, i) => (
                      <tr
                        key={`${m.symbol}-${i}`}
                        onClick={() => onSelectStock(m.symbol, normalizeEx(m.exchange))}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                      >
                        <td className="py-2.5 px-3 font-sans font-semibold text-slate-900 dark:text-slate-100">
                          {m.symbol} · {m.exchange}
                        </td>
                        <td className="py-2.5 px-2 text-right">
                          {m.quantity} ({m.overnightQuantity})
                        </td>
                        <td className="py-2.5 px-2 text-right">{formatINR(m.averagePrice)}</td>
                        <td className="py-2.5 px-2 text-right">{formatINR(m.lastPrice)}</td>
                        <td className="py-2.5 px-2 text-right">{formatINR(m.buyValue, 0)}</td>
                        <td
                          className={`py-2.5 px-3 text-right font-semibold ${
                            m.pnl >= 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {m.pnl >= 0 ? '+' : ''}
                          {formatINR(m.pnl, 0)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {activeSubTab === 'orders' && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
              {portfolio.orders.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No orders placed today on Upstox.
                </div>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="py-2.5 px-3">Symbol</th>
                      <th className="py-2.5 px-2">Side</th>
                      <th className="py-2.5 px-2">Type</th>
                      <th className="py-2.5 px-2 text-right">Qty</th>
                      <th className="py-2.5 px-2 text-right">Price</th>
                      <th className="py-2.5 px-2 text-right">Status</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
                    {portfolio.orders.map((o, i) => {
                      const canCancel = CANCELLABLE_STATUSES.has(o.status.toUpperCase());
                      const confirming = confirmCancelOrderId === o.orderId;
                      return (
                        <tr key={o.orderId || i}>
                          <td className="py-2.5 px-3 font-sans font-semibold text-slate-900 dark:text-slate-100">
                            {o.symbol} · {o.exchange}
                          </td>
                          <td
                            className={`py-2.5 px-2 font-semibold ${
                              o.side === 'BUY'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-700 dark:text-rose-400'
                            }`}
                          >
                            {o.side}
                          </td>
                          <td className="py-2.5 px-2 text-slate-600 dark:text-slate-400">
                            {o.orderType} ({o.product})
                          </td>
                          <td className="py-2.5 px-2 text-right">{o.quantity}</td>
                          <td className="py-2.5 px-2 text-right">{formatINR(o.price)}</td>
                          <td className="py-2.5 px-2 text-right text-slate-700 dark:text-slate-300">
                            {o.status}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {canCancel && o.orderId ? (
                              confirming ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={cancellingOrderId === o.orderId}
                                    onClick={() => handleCancelOrder(o.orderId)}
                                    className="px-2 py-0.5 rounded bg-rose-700 text-white hover:bg-rose-800 disabled:opacity-50"
                                  >
                                    {cancellingOrderId === o.orderId ? '...' : 'Confirm'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmCancelOrderId(null)}
                                    className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                                  >
                                    Keep
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmCancelOrderId(o.orderId)}
                                  className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400 hover:underline"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  Cancel
                                </button>
                              )
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {activeSubTab === 'trades' && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
              {portfolio.trades.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No executed fills recorded today on Upstox.
                </div>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="py-2.5 px-3">Symbol</th>
                      <th className="py-2.5 px-2">Side</th>
                      <th className="py-2.5 px-2">Prod</th>
                      <th className="py-2.5 px-2 text-right">Qty</th>
                      <th className="py-2.5 px-2 text-right">Fill Price</th>
                      <th className="py-2.5 px-3 text-right">Exchange Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
                    {portfolio.trades.map((tr, i) => (
                      <tr key={tr.tradeId || i}>
                        <td className="py-2.5 px-3 font-sans font-semibold text-slate-900 dark:text-slate-100">
                          {tr.symbol} · {tr.exchange}
                        </td>
                        <td
                          className={`py-2.5 px-2 font-semibold ${
                            tr.side === 'BUY'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {tr.side}
                        </td>
                        <td className="py-2.5 px-2 text-slate-600 dark:text-slate-400">
                          {tr.product}
                        </td>
                        <td className="py-2.5 px-2 text-right">{tr.quantity}</td>
                        <td className="py-2.5 px-2 text-right">{formatINR(tr.averagePrice)}</td>
                        <td className="py-2.5 px-3 text-right text-slate-600 dark:text-slate-400">
                          {tr.exchangeTimestamp || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};

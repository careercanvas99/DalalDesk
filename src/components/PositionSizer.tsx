import React, { useEffect, useState } from 'react';
import { BookmarkPlus, Check, Loader2, ShieldCheck } from 'lucide-react';
import type {
  Exchange,
  StockAnalysisPayload,
  TradePlanEntry,
  UpstoxBrokeragePayload,
  UpstoxOrderResponsePayload,
  UpstoxQuoteDepthPayload,
} from '../types/trading';
import { formatINR } from '../utils/format';

interface PositionSizerProps {
  stock: StockAnalysisPayload;
  capital: number;
  onCapitalChange: (val: number) => void;
  onAddTradePlan: (entry: Omit<TradePlanEntry, 'id' | 'createdAt'>) => void;
  upstoxConnected?: boolean;
  onUpstoxOrderPlaced?: () => void;
}

export const PositionSizer: React.FC<PositionSizerProps> = ({
  stock,
  capital,
  onCapitalChange,
  onAddTradePlan,
  upstoxConnected = false,
  onUpstoxOrderPlaced,
}) => {
  const t = stock.technicals;
  const isShortBias = t.verdict === 'AVOID / SHORT';

  const [entryPrice, setEntryPrice] = useState<string>(t.cmp.toFixed(2));
  const [stopLoss, setStopLoss] = useState<string>(t.stopLoss.price.toFixed(2));
  const [target1, setTarget1] = useState<string>(t.targets.t1.toFixed(2));
  const [riskPct, setRiskPct] = useState<string>('1.0');
  const [notes, setNotes] = useState<string>('');
  const [savedFeedback, setSavedFeedback] = useState(false);

  // Upstox Live Depth, Brokerage Preview & V3 Order Ticket State
  const [quoteDepth, setQuoteDepth] = useState<UpstoxQuoteDepthPayload | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [brokerage, setBrokerage] = useState<UpstoxBrokeragePayload | null>(null);
  const [brokerageLoading, setBrokerageLoading] = useState(false);
  const [orderSide, setOrderSide] = useState<'BUY' | 'SELL'>(isShortBias ? 'SELL' : 'BUY');
  const [orderProduct, setOrderProduct] = useState<'D' | 'I' | 'MTF'>('D');
  const [orderType, setOrderType] = useState<'MARKET' | 'LIMIT'>('LIMIT');
  const [reviewingOrder, setReviewingOrder] = useState(false);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [orderResult, setOrderResult] = useState<UpstoxOrderResponsePayload | null>(null);
  const [upstoxTicketError, setUpstoxTicketError] = useState<string | null>(null);

  useEffect(() => {
    setEntryPrice(t.cmp.toFixed(2));
    setStopLoss(t.stopLoss.price.toFixed(2));
    setTarget1(t.targets.t1.toFixed(2));
    setSavedFeedback(false);
    setOrderSide(isShortBias ? 'SELL' : 'BUY');
    setQuoteDepth(null);
    setBrokerage(null);
    setReviewingOrder(false);
    setOrderResult(null);
    setUpstoxTicketError(null);
  }, [stock.symbol, stock.exchange, t.cmp, t.stopLoss.price, t.targets.t1, isShortBias]);

  const parsedEntry = Math.max(0.01, Number(entryPrice) || t.cmp);
  const parsedSl = Math.max(0.01, Number(stopLoss) || t.stopLoss.price);
  const parsedT1 = Math.max(0.01, Number(target1) || t.targets.t1);
  const parsedRiskPct = Math.max(0.1, Math.min(10, Number(riskPct) || 1));

  const maxRiskRupees = (capital * parsedRiskPct) / 100;
  const riskPerShare = Math.max(0.05, Math.abs(parsedEntry - parsedSl));
  const recommendedQty = Math.max(0, Math.floor(maxRiskRupees / riskPerShare));
  const execQty = Math.max(1, recommendedQty);
  const positionValue = recommendedQty * parsedEntry;
  const allocationPct = capital > 0 ? (positionValue / capital) * 100 : 0;
  const rewardPerShare = Math.abs(parsedT1 - parsedEntry);
  const projectedProfit = recommendedQty * rewardPerShare;
  const rrRatio = riskPerShare > 0 ? rewardPerShare / riskPerShare : 0;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onAddTradePlan({
      symbol: stock.symbol,
      exchange: stock.exchange as Exchange,
      name: stock.name,
      side: isShortBias ? 'SHORT' : 'LONG',
      status: 'WATCHING',
      entryPrice: Math.round(parsedEntry * 100) / 100,
      stopLoss: Math.round(parsedSl * 100) / 100,
      target1: Math.round(parsedT1 * 100) / 100,
      target2: t.targets.t2,
      quantity: execQty,
      setupType: t.setupType,
      notes: notes.trim() || t.entryZone.trigger,
    });
    setNotes('');
    setSavedFeedback(true);
    setTimeout(() => setSavedFeedback(false), 2200);
  };

  const handleFetchDepth = async () => {
    setQuoteLoading(true);
    setUpstoxTicketError(null);
    try {
      const res = await fetch(
        `/api/upstox/quote?symbol=${encodeURIComponent(stock.symbol)}&exchange=${stock.exchange}`,
        { credentials: 'include' }
      );
      const data = (await res.json()) as UpstoxQuoteDepthPayload & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Upstox depth unavailable');
      setQuoteDepth(data);
    } catch (err) {
      setUpstoxTicketError(err instanceof Error ? err.message : 'Depth fetch failed');
    } finally {
      setQuoteLoading(false);
    }
  };

  const handlePreviewBrokerage = async () => {
    setBrokerageLoading(true);
    setUpstoxTicketError(null);
    try {
      const qs = new URLSearchParams({
        symbol: stock.symbol,
        exchange: stock.exchange,
        quantity: String(execQty),
        product: orderProduct,
        side: orderSide,
        price: parsedEntry.toFixed(2),
      });
      const res = await fetch(`/api/upstox/brokerage?${qs.toString()}`, {
        credentials: 'include',
      });
      const data = (await res.json()) as UpstoxBrokeragePayload & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Brokerage check failed');
      setBrokerage(data);
    } catch (err) {
      setUpstoxTicketError(err instanceof Error ? err.message : 'Brokerage check failed');
    } finally {
      setBrokerageLoading(false);
    }
  };

  const handleConfirmPlaceOrder = async () => {
    setPlacingOrder(true);
    setUpstoxTicketError(null);
    setOrderResult(null);
    try {
      const res = await fetch('/api/upstox/order', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol: stock.symbol,
          exchange: stock.exchange,
          quantity: execQty,
          product: orderProduct,
          orderType,
          side: orderSide,
          price: orderType === 'LIMIT' ? parsedEntry : 0,
          slice: true,
          confirmed: true,
        }),
      });
      const data = (await res.json()) as UpstoxOrderResponsePayload & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Upstox V3 order rejected');
      setOrderResult(data);
      setReviewingOrder(false);
      onUpstoxOrderPlaced?.();
    } catch (err) {
      setUpstoxTicketError(err instanceof Error ? err.message : 'Order execution failed');
    } finally {
      setPlacingOrder(false);
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleSave} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
              Trading Capital (₹)
            </label>
            <input
              type="number"
              min={1000}
              step={5000}
              value={capital}
              onChange={(e) => onCapitalChange(Math.max(1000, Number(e.target.value) || 0))}
              className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-slate-900 dark:focus:ring-slate-400"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
              Max Risk / Trade (%)
            </label>
            <input
              type="number"
              min={0.25}
              max={5}
              step={0.25}
              value={riskPct}
              onChange={(e) => setRiskPct(e.target.value)}
              className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-slate-900 dark:focus:ring-slate-400"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div>
            <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
              Entry (₹)
            </label>
            <input
              type="number"
              step="0.05"
              value={entryPrice}
              onChange={(e) => setEntryPrice(e.target.value)}
              className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-slate-900 dark:focus:ring-slate-400"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
              Stop Loss (₹)
            </label>
            <input
              type="number"
              step="0.05"
              value={stopLoss}
              onChange={(e) => setStopLoss(e.target.value)}
              className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-rose-200 dark:border-rose-800/70 rounded text-rose-700 dark:text-rose-400 focus:outline-none focus:ring-1 focus:ring-rose-600"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
              Target 1 (₹)
            </label>
            <input
              type="number"
              step="0.05"
              value={target1}
              onChange={(e) => setTarget1(e.target.value)}
              className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-emerald-200 dark:border-emerald-800/70 rounded text-emerald-700 dark:text-emerald-400 focus:outline-none focus:ring-1 focus:ring-emerald-600"
            />
          </div>
        </div>

        {/* Sizing Summary Grid */}
        <div className="grid grid-cols-2 gap-y-2.5 gap-x-4 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
          <div>
            <div className="text-slate-500 dark:text-slate-400">Position Size</div>
            <div className="mt-0.5 text-base font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
              {recommendedQty.toLocaleString('en-IN')} shares
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Capital Deployed</div>
            <div className="mt-0.5 text-base font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
              {formatINR(positionValue, 0)}{' '}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                ({allocationPct.toFixed(0)}%)
              </span>
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Max Risk</div>
            <div className="mt-0.5 font-mono tabular-nums font-medium text-rose-700 dark:text-rose-400">
              -{formatINR(maxRiskRupees, 0)} ({parsedRiskPct.toFixed(1)}%)
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">T1 Potential (1:{rrRatio.toFixed(1)})</div>
            <div className="mt-0.5 font-mono tabular-nums font-medium text-emerald-700 dark:text-emerald-400">
              +{formatINR(projectedProfit, 0)}
            </div>
          </div>
        </div>

        <div>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional trade thesis or trigger alert note..."
            className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-900 dark:focus:ring-slate-400"
          />
        </div>

        <button
          type="submit"
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors"
        >
          {savedFeedback ? (
            <>
              <Check className="w-3.5 h-3.5" />
              Saved to Trade Book
            </>
          ) : (
            <>
              <BookmarkPlus className="w-3.5 h-3.5" />
              Save Plan to Trade Book
            </>
          )}
        </button>
      </form>

      {/* Upstox Live Depth, Brokerage Charges & V3 Order Ticket (only when Upstox OAuth is connected) */}
      {upstoxConnected && (
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Upstox V3 Execution &amp; Charges
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleFetchDepth}
                disabled={quoteLoading}
                className="px-2 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                {quoteLoading ? 'Loading...' : 'Bid/Ask Depth'}
              </button>
              <button
                type="button"
                onClick={handlePreviewBrokerage}
                disabled={brokerageLoading}
                className="px-2 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                {brokerageLoading ? 'Calc...' : 'Calc Charges'}
              </button>
            </div>
          </div>

          {quoteDepth && (
            <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-[11px] font-mono tabular-nums space-y-1.5">
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                <span>VWAP {formatINR(quoteDepth.averagePrice)}</span>
                <span>
                  Buy Qty {quoteDepth.totalBuyQuantity.toLocaleString('en-IN')} vs Sell{' '}
                  {quoteDepth.totalSellQuantity.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <div className="text-emerald-700 dark:text-emerald-400 font-semibold">Top Bids</div>
                  {quoteDepth.depth.buy.slice(0, 3).map((b, idx) => (
                    <div key={idx} className="flex justify-between text-slate-700 dark:text-slate-300">
                      <span>{formatINR(b.price)}</span>
                      <span>{b.quantity}</span>
                    </div>
                  ))}
                </div>
                <div>
                  <div className="text-rose-700 dark:text-rose-400 font-semibold">Top Asks</div>
                  {quoteDepth.depth.sell.slice(0, 3).map((s, idx) => (
                    <div key={idx} className="flex justify-between text-slate-700 dark:text-slate-300">
                      <span>{formatINR(s.price)}</span>
                      <span>{s.quantity}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {brokerage && (
            <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-[11px] font-mono tabular-nums space-y-1">
              <div className="flex justify-between font-semibold text-slate-900 dark:text-slate-100">
                <span>Estimated Total Charges ({execQty} sh)</span>
                <span>{formatINR(brokerage.total)}</span>
              </div>
              <div className="flex justify-between text-slate-500 dark:text-slate-400">
                <span>
                  Brok {formatINR(brokerage.brokerage)} · STT {formatINR(brokerage.taxes.stt)} · Stamp{' '}
                  {formatINR(brokerage.taxes.stampDuty)}
                </span>
                <span>GST {formatINR(brokerage.taxes.gst)}</span>
              </div>
            </div>
          )}

          {/* Product, Side & Order Type Controls */}
          <div className="grid grid-cols-3 gap-2 text-xs">
            <select
              value={orderSide}
              onChange={(e) => {
                setOrderSide(e.target.value as 'BUY' | 'SELL');
                setReviewingOrder(false);
              }}
              aria-label="Order side"
              className="px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-semibold"
            >
              <option value="BUY">BUY</option>
              <option value="SELL">SELL</option>
            </select>
            <select
              value={orderProduct}
              onChange={(e) => {
                setOrderProduct(e.target.value as 'D' | 'I' | 'MTF');
                setReviewingOrder(false);
              }}
              aria-label="Product type"
              className="px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value="D">Delivery (D)</option>
              <option value="I">Intraday (I)</option>
              <option value="MTF">MTF</option>
            </select>
            <select
              value={orderType}
              onChange={(e) => {
                setOrderType(e.target.value as 'MARKET' | 'LIMIT');
                setReviewingOrder(false);
              }}
              aria-label="Order type"
              className="px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value="LIMIT">LIMIT</option>
              <option value="MARKET">MARKET</option>
            </select>
          </div>

          {upstoxTicketError && (
            <div className="text-xs text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded px-2.5 py-1.5">
              {upstoxTicketError}
            </div>
          )}

          {orderResult && (
            <div className="text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded px-2.5 py-1.5 font-mono">
              Order submitted · ID {orderResult.orderId}
              {orderResult.latencyMs !== undefined ? ` (${orderResult.latencyMs}ms)` : ''}
            </div>
          )}

          {!reviewingOrder ? (
            <button
              type="button"
              onClick={() => {
                setReviewingOrder(true);
                if (!brokerage) void handlePreviewBrokerage();
              }}
              className={`w-full px-3 py-2 text-xs font-semibold rounded-md border transition-colors ${
                orderSide === 'BUY'
                  ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/70'
                  : 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/70'
              }`}
            >
              Review Upstox {orderSide} · {execQty} {stock.symbol} ({orderType})
            </button>
          ) : (
            <div className="p-3 rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 space-y-2 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-amber-900 dark:text-amber-200">
                <ShieldCheck className="w-4 h-4" />
                Confirm Live Upstox V3 Order
              </div>
              <div className="font-mono text-slate-700 dark:text-slate-300">
                {orderSide} {execQty} × {stock.symbol} ({stock.exchange}) · {orderProduct} ·{' '}
                {orderType === 'LIMIT' ? `LIMIT @ ${formatINR(parsedEntry)}` : 'MARKET'}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={placingOrder}
                  onClick={handleConfirmPlaceOrder}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-semibold hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-50"
                >
                  {placingOrder && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {placingOrder ? 'Sending...' : 'Confirm & Send'}
                </button>
                <button
                  type="button"
                  disabled={placingOrder}
                  onClick={() => setReviewingOrder(false)}
                  className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

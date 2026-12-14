import React, { useEffect, useState } from 'react';
import { BookmarkPlus, Check } from 'lucide-react';
import type { Exchange, StockAnalysisPayload, TradePlanEntry } from '../types/trading';
import { formatINR } from '../utils/format';

interface PositionSizerProps {
  stock: StockAnalysisPayload;
  capital: number;
  onCapitalChange: (val: number) => void;
  onAddTradePlan: (entry: Omit<TradePlanEntry, 'id' | 'createdAt'>) => void;
}

export const PositionSizer: React.FC<PositionSizerProps> = ({
  stock,
  capital,
  onCapitalChange,
  onAddTradePlan,
}) => {
  const t = stock.technicals;
  const isShortBias = t.verdict === 'AVOID / SHORT';

  const [entryPrice, setEntryPrice] = useState<string>(t.cmp.toFixed(2));
  const [stopLoss, setStopLoss] = useState<string>(t.stopLoss.price.toFixed(2));
  const [target1, setTarget1] = useState<string>(t.targets.t1.toFixed(2));
  const [riskPct, setRiskPct] = useState<string>('1.0');
  const [notes, setNotes] = useState<string>('');
  const [savedFeedback, setSavedFeedback] = useState(false);

  useEffect(() => {
    setEntryPrice(t.cmp.toFixed(2));
    setStopLoss(t.stopLoss.price.toFixed(2));
    setTarget1(t.targets.t1.toFixed(2));
    setSavedFeedback(false);
  }, [stock.symbol, stock.exchange, t.cmp, t.stopLoss.price, t.targets.t1]);

  const parsedEntry = Math.max(0.01, Number(entryPrice) || t.cmp);
  const parsedSl = Math.max(0.01, Number(stopLoss) || t.stopLoss.price);
  const parsedT1 = Math.max(0.01, Number(target1) || t.targets.t1);
  const parsedRiskPct = Math.max(0.1, Math.min(10, Number(riskPct) || 1));

  const maxRiskRupees = (capital * parsedRiskPct) / 100;
  const riskPerShare = Math.max(0.05, Math.abs(parsedEntry - parsedSl));
  const recommendedQty = Math.max(0, Math.floor(maxRiskRupees / riskPerShare));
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
      quantity: Math.max(1, recommendedQty),
      setupType: t.setupType,
      notes: notes.trim() || t.entryZone.trigger,
    });
    setNotes('');
    setSavedFeedback(true);
    setTimeout(() => setSavedFeedback(false), 2200);
  };

  return (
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
  );
};

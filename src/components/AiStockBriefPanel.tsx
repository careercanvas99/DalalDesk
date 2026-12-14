import React from 'react';
import { ExternalLink, RefreshCw, ShieldAlert, TrendingUp } from 'lucide-react';
import type { AiStockBrief } from '../types/trading';
import { getVerdictStyle } from '../utils/format';

interface AiStockBriefPanelProps {
  symbol: string;
  exchange: string;
  brief: AiStockBrief | null;
  loading: boolean;
  error: string | null;
  onRunAnalysis: () => void;
}

export const AiStockBriefPanel: React.FC<AiStockBriefPanelProps> = ({
  symbol,
  exchange,
  brief,
  loading,
  error,
  onRunAnalysis,
}) => {
  const verdictStyle = brief ? getVerdictStyle(brief.actionBias) : null;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Super Trader Execution Brief · {symbol} ({exchange})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Synthesizes live chart structure with recent NSE/BSE news, results, and FII/DII flows.
          </p>
        </div>

        <button
          type="button"
          onClick={onRunAnalysis}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          {loading ? 'Analyzing...' : brief ? 'Refresh AI Brief' : 'Generate AI Brief'}
        </button>
      </div>

      {error && (
        <div className="mt-4 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-md px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between gap-3">
          <span className="leading-relaxed break-words min-w-0">{error}</span>
          <button
            type="button"
            onClick={onRunAnalysis}
            disabled={loading}
            className="px-3 py-1.5 bg-rose-700 text-white rounded text-xs font-medium hover:bg-rose-800 disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
          >
            {loading ? 'Retrying...' : 'Retry'}
          </button>
        </div>
      )}

      {!brief && !loading && !error && (
        <div className="py-8 text-center">
          <TrendingUp className="w-7 h-7 text-slate-400 mx-auto mb-2.5" />
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            Ready to evaluate {symbol} catalysts, buy triggers &amp; exit plan
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-lg mx-auto">
            Click &ldquo;Generate AI Brief&rdquo; to combine real technical indicators with live web search on earnings, order books, and institutional sentiment.
          </p>
        </div>
      )}

      {loading && (
        <div className="mt-4 space-y-3 animate-pulse">
          <div className="h-5 bg-slate-100 dark:bg-slate-800 rounded w-3/4" />
          <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded w-full" />
          <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded w-5/6" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            <div className="h-24 bg-slate-100 dark:bg-slate-800 rounded" />
            <div className="h-24 bg-slate-100 dark:bg-slate-800 rounded" />
          </div>
        </div>
      )}

      {brief && !loading && verdictStyle && (
        <div className="mt-4 space-y-5">
          {/* Headline Verdict */}
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div className="space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Conviction: <strong className="text-slate-800 dark:text-slate-200">{brief.conviction}</strong> · Generated {new Date(brief.generatedAt).toLocaleTimeString('en-IN')}
              </div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-relaxed">
                {brief.headlineThesis}
              </p>
            </div>
            <div
              className={`inline-flex items-center px-3 py-1 rounded border text-xs font-semibold whitespace-nowrap shrink-0 ${verdictStyle.surfaceClass} ${verdictStyle.textClass}`}
            >
              {brief.actionBias}
            </div>
          </div>

          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {brief.marketContext}
          </p>

          {/* Buy vs Sell Execution Columns */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                When to Buy / Entry Trigger
              </h3>
              <p className="mt-1.5 text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                {brief.buyTriggerPlan}
              </p>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-rose-700 dark:text-rose-400">
                When to Sell / Stop &amp; Trail Plan
              </h3>
              <p className="mt-1.5 text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                {brief.sellAndExitPlan}
              </p>
            </div>
          </div>

          {/* Catalysts & Risks */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Live Catalysts &amp; Drivers
              </h3>
              <ul className="mt-2 space-y-1.5">
                {brief.catalysts.map((c, idx) => (
                  <li key={idx} className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    • {c}
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Invalidation &amp; Key Risks
              </h3>
              <ul className="mt-2 space-y-1.5">
                {brief.keyRisks.map((r, idx) => (
                  <li key={idx} className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    • {r}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Risk Note & Sources */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col gap-3">
            <div className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-400">
              <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <span>
                <strong className="text-slate-800 dark:text-slate-200">Risk Rule:</strong>{' '}
                {brief.traderNote}
              </span>
            </div>

            {brief.sources.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                <span className="text-slate-500 dark:text-slate-400">Sources:</span>
                {brief.sources.map((src) => (
                  <a
                    key={src.uri}
                    href={src.uri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-400 hover:underline"
                  >
                    <span className="truncate max-w-[210px]">{src.title}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

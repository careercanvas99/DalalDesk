import type { TradeVerdict } from '../types/trading';

export function formatINR(value: number | null | undefined, decimals = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `₹${value.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatPlainNumber(value: number | null | undefined, decimals = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return value.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatIndianVolume(vol: number | null | undefined): string {
  if (vol === null || vol === undefined || !Number.isFinite(vol)) return '—';
  if (vol >= 10_000_000) {
    return `${(vol / 10_000_000).toFixed(2)} Cr`;
  }
  if (vol >= 100_000) {
    return `${(vol / 100_000).toFixed(2)} L`;
  }
  if (vol >= 1_000) {
    return `${(vol / 1_000).toFixed(1)} K`;
  }
  return vol.toLocaleString('en-IN');
}

export function getVerdictStyle(verdict: TradeVerdict): {
  textClass: string;
  surfaceClass: string;
  shortLabel: string;
} {
  switch (verdict) {
    case 'STRONG BUY':
      return {
        textClass: 'text-emerald-700 dark:text-emerald-400',
        surfaceClass: 'bg-emerald-50 border-emerald-200 dark:bg-emerald-950/40 dark:border-emerald-800/60',
        shortLabel: 'STRONG BUY',
      };
    case 'ACCUMULATE':
      return {
        textClass: 'text-emerald-700 dark:text-emerald-400',
        surfaceClass: 'bg-emerald-50/70 border-emerald-200/80 dark:bg-emerald-950/25 dark:border-emerald-800/40',
        shortLabel: 'ACCUMULATE',
      };
    case 'TRIM / SELL':
      return {
        textClass: 'text-amber-700 dark:text-amber-400',
        surfaceClass: 'bg-amber-50 border-amber-200 dark:bg-amber-950/40 dark:border-amber-800/60',
        shortLabel: 'TRIM / SELL',
      };
    case 'AVOID / SHORT':
      return {
        textClass: 'text-rose-700 dark:text-rose-400',
        surfaceClass: 'bg-rose-50 border-rose-200 dark:bg-rose-950/40 dark:border-rose-800/60',
        shortLabel: 'AVOID / SHORT',
      };
    case 'HOLD / WAIT':
    default:
      return {
        textClass: 'text-slate-700 dark:text-slate-300',
        surfaceClass: 'bg-slate-100 border-slate-200 dark:bg-slate-800/60 dark:border-slate-700',
        shortLabel: 'HOLD / WAIT',
      };
  }
}

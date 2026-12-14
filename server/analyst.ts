import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type {
  AiMarketPulse,
  AiStockBrief,
  GroundingSource,
  IndexQuote,
  StockAnalysisPayload,
  TradeVerdict,
} from '../src/types/trading.ts';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add your Gemini API key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isQuotaOrToolError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('quota') ||
    msg.includes('search')
  );
}

function formatGeminiError(err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY')) {
    return new Error(raw);
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('403')) {
    return new Error('Gemini API key is missing or invalid. Check Settings > Secrets.');
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return new Error(
      'Gemini API rate limit reached for this key. Wait a few seconds and retry, or upgrade your API key in Settings > Secrets.'
    );
  }
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } };
    if (parsed?.error?.message) {
      return new Error(parsed.error.message);
    }
  } catch {
    // not JSON
  }
  return new Error(raw.length > 220 ? `${raw.slice(0, 220)}...` : raw);
}

async function generateWithSearchFallback(
  ai: GoogleGenAI,
  prompt: string,
  fallbackPrompt: string
) {
  try {
    return await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        tools: [{ googleSearch: {} }],
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
  } catch (err) {
    if (!isQuotaOrToolError(err)) {
      throw formatGeminiError(err);
    }
    try {
      return await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: fallbackPrompt,
        config: {
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
    } catch (fallbackErr) {
      throw formatGeminiError(fallbackErr);
    }
  }
}

function extractGroundingSources(response: {
  candidates?: Array<{
    groundingMetadata?: {
      groundingChunks?: Array<{
        web?: { uri?: string; title?: string };
      }>;
    };
  }>;
}): GroundingSource[] {
  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const seen = new Set<string>();
  const sources: GroundingSource[] = [];
  for (const chunk of chunks) {
    const uri = chunk.web?.uri;
    const title = chunk.web?.title;
    if (uri && (uri.startsWith('https://') || uri.startsWith('http://')) && !seen.has(uri)) {
      seen.add(uri);
      sources.push({
        title: title?.trim() || new URL(uri).hostname,
        uri,
      });
    }
  }
  return sources.slice(0, 6);
}

function parseJsonResponse<T>(rawText: string | undefined): T {
  if (!rawText) {
    throw new Error('Empty response received from analyst engine.');
  }
  let cleaned = rawText.trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    cleaned = fenceMatch[1].trim();
  } else {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      cleaned = cleaned.slice(firstBrace, lastBrace + 1);
    }
  }
  return JSON.parse(cleaned) as T;
}

const VALID_VERDICTS: TradeVerdict[] = [
  'STRONG BUY',
  'ACCUMULATE',
  'HOLD / WAIT',
  'TRIM / SELL',
  'AVOID / SHORT',
];

export async function generateStockSuperTraderBrief(
  stock: StockAnalysisPayload,
  indices: IndexQuote[]
): Promise<AiStockBrief> {
  const ai = getGeminiClient();
  const t = stock.technicals;
  const nifty = indices.find((i) => i.id === 'NIFTY50');
  const sensex = indices.find((i) => i.id === 'SENSEX');
  const vix = indices.find((i) => i.id === 'INDIAVIX');

  const snapshotBlock = `LIVE QUANTITATIVE SNAPSHOT (${stock.name} · ${stock.symbol} on ${stock.exchange}):
- Current Market Price (CMP): ₹${t.cmp} (${t.changePercent >= 0 ? '+' : ''}${t.changePercent}% today)
- Trend Stage: ${t.trendStage}
- Quant Setup Classification: ${t.setupType}
- Quant Verdict: ${t.verdict} (${t.bullishCount}/${t.totalRules} bullish rules)
- 20 EMA: ₹${t.ema20 ?? 'N/A'} | 50 EMA: ₹${t.ema50 ?? 'N/A'} | 200 EMA: ₹${t.ema200 ?? 'N/A'}
- SuperTrend (10,3): ${t.superTrend.direction} at ₹${t.superTrend.value ?? 'N/A'}
- RSI (14): ${t.rsi14 ?? 'N/A'}
- MACD: Line ${t.macd.line ?? 'N/A'} / Signal ${t.macd.signal ?? 'N/A'} / Crossover: ${t.macd.crossover}
- Volume Ratio vs 20D Avg: ${t.volumeRatio}x
- 52-Week Range: ₹${t.fiftyTwoWeekLow} – ₹${t.fiftyTwoWeekHigh}
- Floor Pivots: S2 ₹${t.pivots.s2} | S1 ₹${t.pivots.s1} | Pivot ₹${t.pivots.pivot} | R1 ₹${t.pivots.r1} | R2 ₹${t.pivots.r2}
- Suggested Entry Zone: ₹${t.entryZone.low}–₹${t.entryZone.high} | Stop Loss: ₹${t.stopLoss.price} (-${t.stopLoss.percentFromCmp}%) | Target 1: ₹${t.targets.t1} | Target 2: ₹${t.targets.t2} (R:R 1:${t.targets.riskReward})
- Indian Market Cues: NIFTY 50 ${nifty ? `${nifty.price} (${nifty.changePercent >= 0 ? '+' : ''}${nifty.changePercent}%)` : 'N/A'}, SENSEX ${sensex ? `${sensex.price} (${sensex.changePercent >= 0 ? '+' : ''}${sensex.changePercent}%)` : 'N/A'}, INDIA VIX ${vix ? vix.price : 'N/A'}

Return ONLY a valid JSON object (no markdown commentary outside JSON) with these exact keys:
{
  "actionBias": "STRONG BUY" | "ACCUMULATE" | "HOLD / WAIT" | "TRIM / SELL" | "AVOID / SHORT",
  "conviction": "HIGH" | "MEDIUM" | "LOW",
  "headlineThesis": "One sharp, decisive sentence summarizing why to buy, wait, or sell right now.",
  "marketContext": "2-3 sentences on how Nifty/Sensex/VIX and sector positioning affect this stock right now.",
  "buyTriggerPlan": "Exact actionable buy condition in ₹ (breakout level or pullback zone, volume confirmation required, or why NOT to buy yet).",
  "sellAndExitPlan": "Exact stop-loss invalidation in ₹, partial profit-booking at Target 1, and trailing stop rule (e.g. 20 EMA or SuperTrend close).",
  "catalysts": ["3 concise technical/sector/fundamental catalysts relevant to this NSE/BSE leader"],
  "keyRisks": ["2-3 specific downside risks or technical invalidation triggers"],
  "traderNote": "One candid Super Trader risk-discipline reminder tailored to this setup."
}`;

  const searchPrompt = `You are a veteran Indian Equity Super Trader on NSE and BSE (combining Mark Minervini SEPA Stage Analysis, William O'Neil CANSLIM institutional volume tracking, and disciplined ATR risk management).

Analyze ${stock.name} (${stock.symbol} on ${stock.exchange}, ticker ${stock.yahooSymbol}) using BOTH the live quantitative market snapshot below AND live Google Search results for today's/recent corporate news, quarterly results, block/bulk deals, order wins, RBI/macro sector triggers, and FII/DII sentiment in India.

${snapshotBlock}`;

  const fallbackPrompt = `You are a veteran Indian Equity Super Trader on NSE and BSE (combining Mark Minervini SEPA Stage Analysis, William O'Neil CANSLIM institutional volume tracking, and disciplined ATR risk management).

Analyze ${stock.name} (${stock.symbol} on ${stock.exchange}) strictly grounded in the live quantitative price, moving averages, SuperTrend, RSI, MACD, Pivot levels, and benchmark indices below. Do not invent unverified recent news dates; focus on technical structure, sector dynamics, and exact ₹ execution levels.

${snapshotBlock}`;

  const response = await generateWithSearchFallback(ai, searchPrompt, fallbackPrompt);

  const parsed = parseJsonResponse<{
    actionBias?: string;
    conviction?: string;
    headlineThesis?: string;
    marketContext?: string;
    buyTriggerPlan?: string;
    sellAndExitPlan?: string;
    catalysts?: string[];
    keyRisks?: string[];
    traderNote?: string;
  }>(response.text);

  const actionBias = VALID_VERDICTS.includes(parsed.actionBias as TradeVerdict)
    ? (parsed.actionBias as TradeVerdict)
    : t.verdict;

  const conviction =
    parsed.conviction === 'HIGH' || parsed.conviction === 'LOW'
      ? parsed.conviction
      : 'MEDIUM';

  return {
    symbol: stock.symbol,
    exchange: stock.exchange,
    generatedAt: new Date().toISOString(),
    actionBias,
    conviction,
    headlineThesis:
      parsed.headlineThesis || `${stock.symbol} currently reads ${t.verdict} (${t.setupType}).`,
    marketContext: parsed.marketContext || 'Benchmark index and sector breadth tracked live.',
    buyTriggerPlan: parsed.buyTriggerPlan || t.entryZone.trigger,
    sellAndExitPlan:
      parsed.sellAndExitPlan ||
      `Hard stop-loss at ₹${t.stopLoss.price}. Trail above Target 1 (₹${t.targets.t1}).`,
    catalysts: Array.isArray(parsed.catalysts) ? parsed.catalysts.slice(0, 4) : [],
    keyRisks: Array.isArray(parsed.keyRisks) ? parsed.keyRisks.slice(0, 4) : [],
    traderNote:
      parsed.traderNote || 'Protect capital first; never widen a pre-defined stop loss.',
    sources: extractGroundingSources(response),
  };
}

export async function generateIndianMarketPulse(
  indices: IndexQuote[]
): Promise<AiMarketPulse> {
  const ai = getGeminiClient();
  const indexSummary = indices
    .map(
      (i) =>
        `${i.name}: ${i.price.toLocaleString('en-IN')} (${i.changePercent >= 0 ? '+' : ''}${i.changePercent}%)`
    )
    .join(' | ');

  const jsonSchemaBlock = `Live benchmark snapshot: ${indexSummary || 'NIFTY 50 / SENSEX / BANK NIFTY / INDIA VIX'}

Return ONLY a valid JSON object with these exact keys:
{
  "regime": "BULLISH EXPANSION" | "SELECTIVE STOCK-PICKER" | "CAUTIOUS CHOP" | "DEFENSIVE / RISK-OFF",
  "summary": "2-3 crisp sentences explaining current Nifty/Sensex trend, breadth, and whether aggressive breakout buying or capital preservation is favored.",
  "fiiDiiInsight": "1-2 sentences summarizing institutional flow posture, VIX volatility read, and risk appetite on Indian equities.",
  "sectorLeaders": [
    { "sector": "Sector name (e.g. Defence, IT, PSU Banks, EMS, Pharma)", "bias": "ACCUMULATE" | "ROTATE IN" | "NEUTRAL" | "UNDERWEIGHT", "reason": "1 concise line with real driver" }
  ],
  "tacticalPlaybook": [
    "3-4 concrete Super Trader rules for positioning, cash allocation, and stop-loss discipline in this exact Indian market regime."
  ]
}`;

  const searchPrompt = `You are an institutional Indian equity market strategist & Super Trader on NSE and BSE.
Use Google Search to check the latest NSE/BSE market trend, NIFTY 50 & SENSEX action, FII & DII institutional cash flows, RBI/macro cues, and sector rotation in India right now.

${jsonSchemaBlock}`;

  const fallbackPrompt = `You are an institutional Indian equity market strategist & Super Trader on NSE and BSE.
Evaluate the current Indian market regime and tactical positioning playbook strictly from the live NIFTY 50, BSE SENSEX, NIFTY BANK, and INDIA VIX readings below.

${jsonSchemaBlock}`;

  const response = await generateWithSearchFallback(ai, searchPrompt, fallbackPrompt);

  const parsed = parseJsonResponse<{
    regime?: string;
    summary?: string;
    fiiDiiInsight?: string;
    sectorLeaders?: Array<{ sector: string; bias: string; reason: string }>;
    tacticalPlaybook?: string[];
  }>(response.text);

  const validRegimes: AiMarketPulse['regime'][] = [
    'BULLISH EXPANSION',
    'SELECTIVE STOCK-PICKER',
    'CAUTIOUS CHOP',
    'DEFENSIVE / RISK-OFF',
  ];

  const regime = validRegimes.includes(parsed.regime as AiMarketPulse['regime'])
    ? (parsed.regime as AiMarketPulse['regime'])
    : 'SELECTIVE STOCK-PICKER';

  return {
    generatedAt: new Date().toISOString(),
    regime,
    summary:
      parsed.summary ||
      'Monitor Nifty 50 alignment above key moving averages and trade leading high-RS sectors.',
    fiiDiiInsight:
      parsed.fiiDiiInsight || 'Track institutional FII/DII cash flow continuity across sessions.',
    sectorLeaders: Array.isArray(parsed.sectorLeaders)
      ? parsed.sectorLeaders.slice(0, 5)
      : [],
    tacticalPlaybook: Array.isArray(parsed.tacticalPlaybook)
      ? parsed.tacticalPlaybook.slice(0, 5)
      : [],
    sources: extractGroundingSources(response),
  };
}

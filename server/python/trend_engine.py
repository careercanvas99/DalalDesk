#!/usr/bin/env python3
"""
DalalDesk Python Quantitative Trend & Buy/Sell Signal Engine.
Computes EMA 20/50/200, Wilder RSI(14), MACD(12,26,9), SuperTrend(10,3),
ATR(14), ADX(14), Bollinger Squeeze, Floor Pivots, Stage Analysis, and
actionable Buy/Sell trade levels from OHLCV series passed via stdin JSON.
"""

import json
import math
import sys
from typing import Any, Dict, List, Optional, Tuple


def round2(val: float) -> float:
    return round(float(val), 2)


def compute_ema_series(values: List[float], period: int) -> List[Optional[float]]:
    n = len(values)
    result: List[Optional[float]] = [None] * n
    if n < period or period <= 0:
        return result

    ema = sum(values[:period]) / period
    result[period - 1] = round2(ema)
    k = 2.0 / (period + 1)
    for i in range(period, n):
        ema = values[i] * k + ema * (1.0 - k)
        result[i] = round2(ema)
    return result


def compute_rsi_series(closes: List[float], period: int = 14) -> List[Optional[float]]:
    n = len(closes)
    result: List[Optional[float]] = [None] * n
    if n <= period:
        return result

    gain_sum = 0.0
    loss_sum = 0.0
    for i in range(1, period + 1):
        diff = closes[i] - closes[i - 1]
        if diff >= 0:
            gain_sum += diff
        else:
            loss_sum += abs(diff)

    avg_gain = gain_sum / period
    avg_loss = loss_sum / period
    result[period] = 100.0 if avg_loss == 0 else round2(100.0 - 100.0 / (1.0 + avg_gain / avg_loss))

    for i in range(period + 1, n):
        diff = closes[i] - closes[i - 1]
        gain = diff if diff > 0 else 0.0
        loss = abs(diff) if diff < 0 else 0.0
        avg_gain = (avg_gain * (period - 1) + gain) / period
        avg_loss = (avg_loss * (period - 1) + loss) / period
        if avg_loss == 0:
            result[i] = 100.0
        else:
            rs = avg_gain / avg_loss
            result[i] = round2(100.0 - 100.0 / (1.0 + rs))
    return result


def compute_atr_series(bars: List[Dict[str, Any]], period: int = 14) -> List[Optional[float]]:
    n = len(bars)
    result: List[Optional[float]] = [None] * n
    if n <= period:
        return result

    trs: List[float] = [float(bars[0]["high"]) - float(bars[0]["low"])]
    for i in range(1, n):
        prev_c = float(bars[i - 1]["close"])
        h = float(bars[i]["high"])
        l = float(bars[i]["low"])
        tr = max(h - l, abs(h - prev_c), abs(l - prev_c))
        trs.append(tr)

    atr = sum(trs[:period]) / period
    result[period - 1] = round2(atr)
    for i in range(period, n):
        atr = (atr * (period - 1) + trs[i]) / period
        result[i] = round2(atr)
    return result


def compute_adx(bars: List[Dict[str, Any]], period: int = 14) -> Tuple[Optional[float], Optional[float], Optional[float]]:
    n = len(bars)
    if n < period * 2 + 2:
        return None, None, None

    trs: List[float] = []
    plus_dm: List[float] = []
    minus_dm: List[float] = []

    for i in range(1, n):
        h = float(bars[i]["high"])
        l = float(bars[i]["low"])
        prev_h = float(bars[i - 1]["high"])
        prev_l = float(bars[i - 1]["low"])
        prev_c = float(bars[i - 1]["close"])

        tr = max(h - l, abs(h - prev_c), abs(l - prev_c))
        up_move = h - prev_h
        down_move = prev_l - l

        pdm = up_move if (up_move > down_move and up_move > 0) else 0.0
        mdm = down_move if (down_move > up_move and down_move > 0) else 0.0

        trs.append(tr)
        plus_dm.append(pdm)
        minus_dm.append(mdm)

    sm_tr = sum(trs[:period])
    sm_pdm = sum(plus_dm[:period])
    sm_mdm = sum(minus_dm[:period])

    dx_list: List[float] = []
    last_pdi = 0.0
    last_mdi = 0.0

    for i in range(period, len(trs)):
        if i > period:
            sm_tr = sm_tr - (sm_tr / period) + trs[i]
            sm_pdm = sm_pdm - (sm_pdm / period) + plus_dm[i]
            sm_mdm = sm_mdm - (sm_mdm / period) + minus_dm[i]

        if sm_tr <= 0:
            pdi = 0.0
            mdi = 0.0
        else:
            pdi = 100.0 * (sm_pdm / sm_tr)
            mdi = 100.0 * (sm_mdm / sm_tr)

        last_pdi = pdi
        last_mdi = mdi
        denom = pdi + mdi
        dx = 100.0 * abs(pdi - mdi) / denom if denom > 0 else 0.0
        dx_list.append(dx)

    if len(dx_list) < period:
        return None, round2(last_pdi), round2(last_mdi)

    adx = sum(dx_list[:period]) / period
    for dx in dx_list[period:]:
        adx = (adx * (period - 1) + dx) / period

    return round2(adx), round2(last_pdi), round2(last_mdi)


def compute_supertrend(
    bars: List[Dict[str, Any]], period: int = 10, multiplier: float = 3.0
) -> Tuple[List[Optional[float]], List[Optional[str]]]:
    n = len(bars)
    values: List[Optional[float]] = [None] * n
    dirs: List[Optional[str]] = [None] * n
    atr_series = compute_atr_series(bars, period)

    final_upper = 0.0
    final_lower = 0.0
    prev_st = 0.0
    is_bullish = True

    for i in range(n):
        atr = atr_series[i]
        if atr is None:
            continue

        h = float(bars[i]["high"])
        l = float(bars[i]["low"])
        c = float(bars[i]["close"])
        hl2 = (h + l) / 2.0
        basic_upper = hl2 + multiplier * atr
        basic_lower = hl2 - multiplier * atr

        if i == period - 1 or final_upper == 0.0:
            final_upper = basic_upper
            final_lower = basic_lower
            is_bullish = c >= hl2
            prev_st = final_lower if is_bullish else final_upper
            values[i] = round2(prev_st)
            dirs[i] = "BULLISH" if is_bullish else "BEARISH"
            continue

        prev_c = float(bars[i - 1]["close"])
        if basic_upper < final_upper or prev_c > final_upper:
            final_upper = basic_upper
        if basic_lower > final_lower or prev_c < final_lower:
            final_lower = basic_lower

        if prev_st == final_upper:
            is_bullish = c > final_upper
        else:
            is_bullish = c >= final_lower

        prev_st = final_lower if is_bullish else final_upper
        values[i] = round2(prev_st)
        dirs[i] = "BULLISH" if is_bullish else "BEARISH"

    return values, dirs


def compute_bollinger_squeeze(closes: List[float], period: int = 20) -> bool:
    if len(closes) < period + 20:
        return False

    def bb_width(window: List[float]) -> float:
        mean = sum(window) / len(window)
        if mean <= 0:
            return 0.0
        var = sum((x - mean) ** 2 for x in window) / len(window)
        std = math.sqrt(var)
        return (4.0 * std) / mean

    current_width = bb_width(closes[-period:])
    recent_widths = [
        bb_width(closes[i - period : i])
        for i in range(len(closes) - 20, len(closes))
        if i >= period
    ]
    if not recent_widths:
        return False
    avg_width = sum(recent_widths) / len(recent_widths)
    return current_width < avg_width * 0.82


def attach_chart_indicators(bars: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    closes = [float(b["close"]) for b in bars]
    ema20 = compute_ema_series(closes, 20)
    ema50 = compute_ema_series(closes, 50)
    ema200 = compute_ema_series(closes, 200)
    rsi14 = compute_rsi_series(closes, 14)
    st_vals, st_dirs = compute_supertrend(bars, 10, 3.0)

    out = []
    for i, b in enumerate(bars):
        item = dict(b)
        item["ema20"] = ema20[i]
        item["ema50"] = ema50[i]
        item["ema200"] = ema200[i]
        item["rsi14"] = rsi14[i]
        item["superTrend"] = st_vals[i]
        item["superTrendDir"] = st_dirs[i]
        out.append(item)
    return out


def analyze_daily_technicals(
    daily_bars: List[Dict[str, Any]], meta: Dict[str, Any]
) -> Dict[str, Any]:
    bars = [b for b in daily_bars if float(b.get("close", 0)) > 0]
    if len(bars) < 5:
        raise ValueError("Insufficient historical bars for Python technical analysis")

    closes = [float(b["close"]) for b in bars]
    last = bars[-1]
    prev = bars[-2] if len(bars) >= 2 else last

    cmp_price = round2(float(meta.get("regularMarketPrice") or last["close"]))
    prev_close = round2(float(meta.get("chartPreviousClose") or prev["close"] or cmp_price))
    change = round2(cmp_price - prev_close)
    change_pct = round2((change / prev_close) * 100.0) if prev_close > 0 else 0.0

    ema20_s = compute_ema_series(closes, 20)
    ema50_s = compute_ema_series(closes, 50)
    ema200_s = compute_ema_series(closes, 200)
    rsi_s = compute_rsi_series(closes, 14)
    atr_s = compute_atr_series(bars, 14)
    st_vals, st_dirs = compute_supertrend(bars, 10, 3.0)
    adx14, plus_di, minus_di = compute_adx(bars, 14)
    bb_squeeze = compute_bollinger_squeeze(closes, 20)

    # MACD (12, 26, 9)
    ema12 = compute_ema_series(closes, 12)
    ema26 = compute_ema_series(closes, 26)
    macd_raw = [
        ema12[i] - ema26[i]
        for i in range(len(closes))
        if ema12[i] is not None and ema26[i] is not None
    ]
    signal_sub = compute_ema_series(macd_raw, 9)
    macd_line = round2(macd_raw[-1]) if macd_raw else None
    macd_signal = round2(signal_sub[-1]) if (signal_sub and signal_sub[-1] is not None) else None
    macd_hist = (
        round2(macd_line - macd_signal)
        if (macd_line is not None and macd_signal is not None)
        else None
    )

    crossover = "NONE"
    if len(macd_raw) >= 2 and len(signal_sub) >= 2 and signal_sub[-2] is not None:
        prev_m = macd_raw[-2]
        prev_s = float(signal_sub[-2])
        if macd_line is not None and macd_signal is not None:
            if prev_m <= prev_s and macd_line > macd_signal:
                crossover = "BULLISH"
            elif prev_m >= prev_s and macd_line < macd_signal:
                crossover = "BEARISH"

    ema20 = ema20_s[-1]
    ema50 = ema50_s[-1]
    ema200 = ema200_s[-1]
    ema200_past = ema200_s[-21] if len(bars) > 21 else ema200_s[0]
    rsi14 = rsi_s[-1]
    atr14 = atr_s[-1] if atr_s[-1] is not None else round2(cmp_price * 0.02)
    st_val = st_vals[-1]
    st_dir = st_dirs[-1] or "BULLISH"

    vol_lookback = [float(b.get("volume", 0)) for b in bars[-21:-1] if float(b.get("volume", 0)) > 0]
    last_vol = float(last.get("volume", 0))
    avg_vol_20 = round(sum(vol_lookback) / len(vol_lookback)) if vol_lookback else max(1, round(last_vol))
    vol_ratio = round2(last_vol / avg_vol_20) if avg_vol_20 > 0 else 1.0

    all_highs = [float(b["high"]) for b in bars]
    all_lows = [float(b["low"]) for b in bars]
    wk52_high = round2(max([float(meta.get("fiftyTwoWeekHigh") or 0.0)] + all_highs))
    meta_52l = float(meta.get("fiftyTwoWeekLow") or 0.0)
    wk52_low = round2(min([meta_52l] + all_lows) if meta_52l > 0 else min(all_lows))

    recent20 = bars[-20:]
    swing_high_20 = round2(max(float(b["high"]) for b in recent20))
    swing_low_20 = round2(min(float(b["low"]) for b in recent20))

    p_high = float(prev["high"])
    p_low = float(prev["low"])
    p_close = float(prev["close"])
    pivot = round2((p_high + p_low + p_close) / 3.0)
    r1 = round2(2.0 * pivot - p_low)
    s1 = round2(2.0 * pivot - p_high)
    r2 = round2(pivot + (p_high - p_low))
    s2 = round2(pivot - (p_high - p_low))

    checklist: List[Dict[str, str]] = []
    bullish_pts = 0
    bearish_pts = 0
    buy_reasons: List[str] = []
    sell_reasons: List[str] = []

    # 1. Primary Trend (200 EMA)
    if ema200 is not None:
        ema200_rising = (ema200 >= ema200_past) if ema200_past is not None else True
        if cmp_price > ema200 and ema200_rising:
            bullish_pts += 1
            pct_above = ((cmp_price - ema200) / ema200) * 100.0
            detail = f"Trading {pct_above:.1f}% above rising 200 EMA (₹{ema200:,.2f})"
            checklist.append({"label": "Primary Trend (200 EMA)", "status": "bullish", "detail": detail})
            buy_reasons.append(f"Price holds above rising 200 EMA (₹{ema200:,.0f})")
        elif cmp_price < ema200:
            bearish_pts += 1
            detail = f"Below 200 EMA (₹{ema200:,.2f}) — institutional headwind"
            checklist.append({"label": "Primary Trend (200 EMA)", "status": "bearish", "detail": detail})
            sell_reasons.append(f"Trading below 200 EMA resistance (₹{ema200:,.0f})")
        else:
            checklist.append({
                "label": "Primary Trend (200 EMA)",
                "status": "neutral",
                "detail": f"Above 200 EMA (₹{ema200:,.2f}), slope flattening",
            })

    # 2. Moving Average Stack
    if ema20 is not None and ema50 is not None:
        if cmp_price > ema20 > ema50:
            bullish_pts += 1
            checklist.append({
                "label": "Moving Average Stack",
                "status": "bullish",
                "detail": f"Bullish stack: Price > 20 EMA (₹{ema20:,.2f}) > 50 EMA (₹{ema50:,.2f})",
            })
            buy_reasons.append("20 EMA > 50 EMA momentum alignment active")
        elif cmp_price < ema20 and cmp_price < ema50:
            bearish_pts += 1
            checklist.append({
                "label": "Moving Average Stack",
                "status": "bearish",
                "detail": "Weak structure: Price below both 20 EMA & 50 EMA",
            })
            sell_reasons.append("Price closed below both 20 EMA & 50 EMA support")
        else:
            checklist.append({
                "label": "Moving Average Stack",
                "status": "neutral",
                "detail": f"Consolidating around 20/50 EMA zone (₹{ema20:,.2f} / ₹{ema50:,.2f})",
            })

    # 3. SuperTrend (10,3)
    if st_dir == "BULLISH":
        bullish_pts += 1
        st_display = st_val if st_val is not None else cmp_price
        checklist.append({
            "label": "SuperTrend (10, 3)",
            "status": "bullish",
            "detail": f"Active Buy regime with trailing support at ₹{st_display:,.2f}",
        })
        buy_reasons.append(f"SuperTrend (10,3) is Bullish above ₹{st_display:,.0f}")
    else:
        bearish_pts += 1
        st_display = st_val if st_val is not None else cmp_price
        checklist.append({
            "label": "SuperTrend (10, 3)",
            "status": "bearish",
            "detail": f"Active Sell regime with overhead resistance at ₹{st_display:,.2f}",
        })
        sell_reasons.append(f"SuperTrend (10,3) flipped Bearish below ₹{st_display:,.0f}")

    # 4. RSI (14)
    if rsi14 is not None:
        if 55 <= rsi14 <= 72:
            bullish_pts += 1
            checklist.append({
                "label": "RSI (14) Momentum",
                "status": "bullish",
                "detail": f"RSI at {rsi14:.1f} — institutional momentum zone (55–72)",
            })
            buy_reasons.append(f"RSI(14) at {rsi14:.1f} confirms healthy upside strength")
        elif rsi14 > 72:
            checklist.append({
                "label": "RSI (14) Momentum",
                "status": "neutral",
                "detail": f"RSI overextended at {rsi14:.1f} (>72) — trim or wait for pullback",
            })
            sell_reasons.append(f"RSI(14) overbought at {rsi14:.1f} — tighten trailing stop")
        elif rsi14 < 40:
            bearish_pts += 1
            checklist.append({
                "label": "RSI (14) Momentum",
                "status": "bearish",
                "detail": f"RSI weak at {rsi14:.1f} (<40) — sellers in control",
            })
            sell_reasons.append(f"Weak RSI(14) at {rsi14:.1f} signals sustained selling pressure")
        else:
            checklist.append({
                "label": "RSI (14) Momentum",
                "status": "neutral",
                "detail": f"RSI neutral at {rsi14:.1f} — awaiting directional impulse",
            })

    # 5. MACD (12, 26, 9)
    if macd_line is not None and macd_signal is not None:
        hist_v = macd_hist or 0.0
        if macd_line > macd_signal and hist_v > 0:
            bullish_pts += 1
            detail = (
                f"Fresh bullish crossover ({macd_line:.1f} > {macd_signal:.1f})"
                if crossover == "BULLISH"
                else f"Positive momentum spread (+{hist_v:.1f})"
            )
            checklist.append({"label": "MACD (12, 26, 9)", "status": "bullish", "detail": detail})
        else:
            bearish_pts += 1
            detail = (
                f"Fresh bearish crossover ({macd_line:.1f} < {macd_signal:.1f})"
                if crossover == "BEARISH"
                else f"Negative MACD spread ({hist_v:.1f})"
            )
            checklist.append({"label": "MACD (12, 26, 9)", "status": "bearish", "detail": detail})

    # 6. Volume Footprint
    if vol_ratio >= 1.3 and change_pct > 0:
        bullish_pts += 1
        checklist.append({
            "label": "Volume Footprint",
            "status": "bullish",
            "detail": f"{vol_ratio:.2f}x 20D avg volume on up-move — accumulation confirmed",
        })
        buy_reasons.append(f"Institutional volume surge ({vol_ratio:.2f}x 20D average)")
    elif vol_ratio >= 1.3 and change_pct < -0.5:
        bearish_pts += 1
        checklist.append({
            "label": "Volume Footprint",
            "status": "bearish",
            "detail": f"{vol_ratio:.2f}x heavy volume on decline — distribution warning",
        })
        sell_reasons.append(f"Heavy distribution volume ({vol_ratio:.2f}x) on red session")
    else:
        checklist.append({
            "label": "Volume Footprint",
            "status": "neutral",
            "detail": f"{vol_ratio:.2f}x vs 20D average ({avg_vol_20:,} sh)",
        })

    # 7. 52-Week High Proximity
    dist_52h = ((wk52_high - cmp_price) / wk52_high) * 100.0 if wk52_high > 0 else 0.0
    if dist_52h <= 12.0:
        bullish_pts += 1
        checklist.append({
            "label": "52-Week Leadership",
            "status": "bullish",
            "detail": f"Within {dist_52h:.1f}% of 52W High (₹{wk52_high:,.2f})",
        })
        if bb_squeeze:
            buy_reasons.append("Tight Bollinger/VCP contraction near 52W high")
    elif dist_52h >= 30.0:
        bearish_pts += 1
        checklist.append({
            "label": "52-Week Leadership",
            "status": "bearish",
            "detail": f"Lagging {dist_52h:.1f}% below 52W High — heavy overhead supply",
        })
    else:
        checklist.append({
            "label": "52-Week Leadership",
            "status": "neutral",
            "detail": f"{dist_52h:.1f}% off 52W High (₹{wk52_high:,.2f})",
        })

    total_rules = len(checklist)

    # Trend Stage
    trend_stage = "Stage 1 · Basing"
    if ema50 is not None and ema200 is not None:
        if cmp_price > ema50 > ema200:
            trend_stage = "Stage 2 · Advancing"
        elif cmp_price < ema50 and cmp_price > ema200:
            trend_stage = "Stage 3 · Topping / Pullback"
        elif cmp_price < ema50 and ema50 < ema200:
            trend_stage = "Stage 4 · Declining"

    # Verdict & Setup Classification
    verdict = "HOLD / WAIT"
    setup_type = "Volatility Squeeze Base" if bb_squeeze else "Range Consolidation"

    rsi_v = rsi14 if rsi14 is not None else 50.0
    if bullish_pts >= 5 and st_dir == "BULLISH" and rsi_v <= 74.0:
        verdict = "STRONG BUY"
        setup_type = (
            "Stage 2 Breakout Leadership"
            if dist_52h <= 5.0
            else ("VCP Squeeze Breakout" if bb_squeeze else "Aligned Momentum Continuation")
        )
    elif bullish_pts >= 4 and rsi_v <= 72.0:
        verdict = "ACCUMULATE"
        setup_type = (
            "EMA 20 Pullback Entry"
            if (ema20 is not None and abs(cmp_price - ema20) / cmp_price <= 0.025)
            else "Constructive Stage 2 Setup"
        )
    elif bullish_pts >= 3 and rsi_v > 74.0:
        verdict = "TRIM / SELL"
        setup_type = "Overextended Momentum · Book Partial"
    elif bearish_pts >= 5 and st_dir == "BEARISH":
        verdict = "AVOID / SHORT"
        setup_type = "Stage 4 Distribution Breakdown"
    elif bearish_pts >= 4:
        verdict = "TRIM / SELL"
        setup_type = "Momentum Breakdown Warning"
    elif rsi_v < 32.0 and ema200 is not None and cmp_price > ema200 * 0.95:
        verdict = "HOLD / WAIT"
        setup_type = "Oversold Support Watch"

    safe_atr = max(float(atr14), cmp_price * 0.012)
    entry_low = round2(
        max(ema20, cmp_price - safe_atr * 0.6)
        if (ema20 is not None and cmp_price > ema20)
        else cmp_price - safe_atr * 0.4
    )
    entry_high = round2(cmp_price + safe_atr * 0.25)
    trigger_text = f"Buy on strength above ₹{cmp_price:,.2f} or pullback to ₹{entry_low:,.2f}"

    if verdict == "STRONG BUY":
        entry_low = round2(min(cmp_price, cmp_price - safe_atr * 0.35))
        entry_high = round2(max(cmp_price * 1.01, swing_high_20))
        trigger_text = f"Enter between ₹{entry_low:,.2f}–₹{entry_high:,.2f} with volume above 1.3x"
    elif verdict == "ACCUMULATE":
        anchor = min(cmp_price, ema20 * 1.01) if ema20 is not None else cmp_price * 0.985
        entry_low = round2(anchor - safe_atr * 0.35)
        entry_high = round2(cmp_price)
        ema_ref = ema20 if ema20 is not None else cmp_price
        trigger_text = f"Accumulate dips toward 20 EMA (₹{ema_ref:,.2f})"
    elif verdict in ("TRIM / SELL", "AVOID / SHORT"):
        entry_low = round2(s1)
        entry_high = round2(ema20 if ema20 is not None else cmp_price)
        if verdict == "TRIM / SELL":
            trigger_text = f"Book gains / trail stop tight below ₹{round2(cmp_price - safe_atr * 0.8):,.2f}"
        else:
            ref = ema50 if ema50 is not None else r1
            trigger_text = f"Avoid longs until close back above ₹{round2(ref):,.2f}"

    raw_sl = (
        max(float(st_val), cmp_price - safe_atr * 2.2)
        if (st_dir == "BULLISH" and st_val is not None and st_val < cmp_price)
        else cmp_price - safe_atr * 1.6
    )
    max_loss = cmp_price * 0.92
    min_loss = cmp_price * 0.975
    if verdict == "AVOID / SHORT":
        sl_fallback = float(st_val) if st_val is not None else (cmp_price + safe_atr * 1.5)
        stop_loss_price = round2(min(cmp_price * 1.06, max(cmp_price * 1.025, sl_fallback)))
    else:
        stop_loss_price = round2(min(min_loss, max(max_loss, raw_sl)))

    sl_pct = round2(abs((cmp_price - stop_loss_price) / cmp_price) * 100.0)
    risk_per_share = max(cmp_price * 0.015, abs(cmp_price - stop_loss_price))

    if verdict == "AVOID / SHORT":
        t1 = round2(cmp_price - risk_per_share * 2.0)
        t2 = round2(cmp_price - risk_per_share * 3.5)
    else:
        t1 = round2(max(cmp_price + risk_per_share * 2.0, r1))
        t2 = round2(max(t1 + risk_per_share * 1.2, cmp_price + risk_per_share * 3.2))

    t1_pct = round2(((t1 - cmp_price) / cmp_price) * 100.0)
    t2_pct = round2(((t2 - cmp_price) / cmp_price) * 100.0)
    rr = round2(abs(t1 - cmp_price) / risk_per_share)

    if not buy_reasons:
        buy_reasons.append(f"Wait for reclaim of 20 EMA (₹{(ema20 or cmp_price):,.0f}) with rising volume")
    if not sell_reasons:
        sell_reasons.append(f"Exit on daily close below stop-loss ₹{stop_loss_price:,.2f}")

    return {
        "cmp": cmp_price,
        "previousClose": prev_close,
        "change": change,
        "changePercent": change_pct,
        "dayHigh": round2(float(last["high"])),
        "dayLow": round2(float(last["low"])),
        "fiftyTwoWeekHigh": wk52_high,
        "fiftyTwoWeekLow": wk52_low,
        "volume": round(last_vol),
        "avgVolume20": avg_vol_20,
        "volumeRatio": vol_ratio,
        "ema20": ema20,
        "ema50": ema50,
        "ema200": ema200,
        "rsi14": rsi14,
        "adx14": adx14,
        "plusDi": plus_di,
        "minusDi": minus_di,
        "bollingerSqueeze": bb_squeeze,
        "macd": {
            "line": macd_line,
            "signal": macd_signal,
            "histogram": macd_hist,
            "crossover": crossover,
        },
        "superTrend": {
            "value": st_val,
            "direction": st_dir,
        },
        "atr14": round2(safe_atr),
        "pivots": {
            "pivot": pivot,
            "r1": r1,
            "r2": r2,
            "s1": s1,
            "s2": s2,
        },
        "swingHigh20": swing_high_20,
        "swingLow20": swing_low_20,
        "trendStage": trend_stage,
        "setupType": setup_type,
        "verdict": verdict,
        "bullishCount": bullish_pts,
        "totalRules": total_rules,
        "entryZone": {
            "low": entry_low,
            "high": entry_high,
            "trigger": trigger_text,
        },
        "stopLoss": {
            "price": stop_loss_price,
            "percentFromCmp": sl_pct,
            "rationale": (
                f"Below SuperTrend & {round2(safe_atr * 1.5)} ATR volatility buffer"
                if st_dir == "BULLISH"
                else f"Capital protection stop ({sl_pct:.1f}% risk threshold)"
            ),
        },
        "targets": {
            "t1": t1,
            "t2": t2,
            "t1Percent": t1_pct,
            "t2Percent": t2_pct,
            "riskReward": rr,
        },
        "checklist": checklist,
        "buySignals": buy_reasons[:3],
        "sellSignals": sell_reasons[:3],
        "engine": "python-3.11-quant",
    }


def main() -> None:
    raw = sys.stdin.read()
    if not raw.strip():
        print(json.dumps({"error": "No input payload provided to Python trend engine"}))
        sys.exit(1)

    payload = json.loads(raw)
    mode = payload.get("mode", "single")

    if mode == "single":
        daily_bars = payload.get("dailyBars", [])
        chart_bars = payload.get("chartBars")
        meta = payload.get("meta", {})
        technicals = analyze_daily_technicals(daily_bars, meta)
        candles = attach_chart_indicators(chart_bars if chart_bars is not None else daily_bars)
        print(json.dumps({"technicals": technicals, "candles": candles}))
    elif mode == "batch_scanner":
        items = payload.get("items", [])
        results: List[Dict[str, Any]] = []
        for item in items:
            try:
                tech = analyze_daily_technicals(item.get("dailyBars", []), item.get("meta", {}))
                results.append({"symbol": item["symbol"], "technicals": tech})
            except Exception as exc:
                results.append({"symbol": item.get("symbol"), "error": str(exc)})
        print(json.dumps({"results": results}))
    elif mode == "market_trend":
        indices_in = payload.get("indices", [])
        stocks_in = payload.get("stocks", [])

        index_reads = []
        bullish_idx = 0
        for idx in indices_in:
            try:
                tech = analyze_daily_technicals(idx.get("dailyBars", []), idx.get("meta", {}))
                is_vix = idx.get("id") == "INDIAVIX"
                if not is_vix and tech["verdict"] in ("STRONG BUY", "ACCUMULATE"):
                    bullish_idx += 1
                index_reads.append({
                    "id": idx["id"],
                    "name": idx["name"],
                    "cmp": tech["cmp"],
                    "changePercent": tech["changePercent"],
                    "ema20": tech["ema20"],
                    "ema50": tech["ema50"],
                    "ema200": tech["ema200"],
                    "rsi14": tech["rsi14"],
                    "adx14": tech["adx14"],
                    "superTrendDir": tech["superTrend"]["direction"],
                    "verdict": tech["verdict"],
                    "trendStage": tech["trendStage"],
                })
            except Exception:
                continue

        buy_picks = []
        sell_picks = []
        hold_count = 0

        for st in stocks_in:
            try:
                tech = analyze_daily_technicals(st.get("dailyBars", []), st.get("meta", {}))
                row = {
                    "symbol": st["symbol"],
                    "name": st["name"],
                    "sector": st["sector"],
                    "cmp": tech["cmp"],
                    "changePercent": tech["changePercent"],
                    "rsi14": tech["rsi14"],
                    "adx14": tech["adx14"],
                    "volumeRatio": tech["volumeRatio"],
                    "superTrendDir": tech["superTrend"]["direction"],
                    "verdict": tech["verdict"],
                    "setupType": tech["setupType"],
                    "entryLow": tech["entryZone"]["low"],
                    "entryHigh": tech["entryZone"]["high"],
                    "stopLoss": tech["stopLoss"]["price"],
                    "target1": tech["targets"]["t1"],
                    "riskReward": tech["targets"]["riskReward"],
                    "bullishCount": tech["bullishCount"],
                    "totalRules": tech["totalRules"],
                    "reason": (
                        tech["buySignals"][0]
                        if tech["verdict"] in ("STRONG BUY", "ACCUMULATE")
                        else tech["sellSignals"][0]
                    ),
                }
                if tech["verdict"] in ("STRONG BUY", "ACCUMULATE"):
                    buy_picks.append(row)
                elif tech["verdict"] in ("TRIM / SELL", "AVOID / SHORT"):
                    sell_picks.append(row)
                else:
                    hold_count += 1
            except Exception:
                continue

        buy_picks.sort(key=lambda x: (x["bullishCount"], x["riskReward"]), reverse=True)
        sell_picks.sort(key=lambda x: (x["bullishCount"], -x["changePercent"]))

        total_scanned = len(buy_picks) + len(sell_picks) + hold_count
        breadth_pct = round2((len(buy_picks) / total_scanned) * 100.0) if total_scanned > 0 else 50.0

        if breadth_pct >= 60.0 and bullish_idx >= 2:
            regime = "BULLISH TREND · BUY BREAKOUTS"
        elif breadth_pct >= 40.0:
            regime = "SELECTIVE TREND · STOCK-PICKER MARKET"
        elif breadth_pct >= 25.0:
            regime = "CHOPPY / CAUTION · TRAIL STOPS TIGHT"
        else:
            regime = "BEARISH PRESSURE · SELL RALLIES / CASH"

        print(json.dumps({
            "engine": "python-3.11-quant",
            "regime": regime,
            "breadthBuyPct": breadth_pct,
            "buyCount": len(buy_picks),
            "holdCount": hold_count,
            "sellCount": len(sell_picks),
            "indices": index_reads,
            "buyList": buy_picks,
            "sellList": sell_picks,
        }))
    else:
        print(json.dumps({"error": f"Unknown mode: {mode}"}))
        sys.exit(1)


if __name__ == "__main__":
    main()

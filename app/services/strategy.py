"""The strategy engine: pure, deterministic portfolio maths.

No I/O here — every function takes DataFrames in and returns Series/dicts out,
which makes the whole engine unit-testable.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from app.services import metrics as M
from app.services.market import HARI, snap_to_trading_days

FEE_BUY = 0.0015
FEE_SELL = 0.0025
DEFAULT_INDEX = "IDX:JKSE"

# Momentum defaults (chosen on a plateau of the parameter grid, see README).
# Aggressive profile: top 3, within 15% of the 252-day high, no benchmark trend
# filter (always in market) — CAGR≈59% PIT with MaxDD≈−44% over 2016–2026.
DEFAULT_SKIP = 5          # ignore the latest week when ranking momentum
DEFAULT_NEAR_HIGH = 0.85  # only names within 15% of their 252-day high
DEFAULT_STOP = 0.12       # trailing stop from the high since entry
DEFAULT_EXEC_LAG = 1      # signal at close t, execution at close t+1


# ------------------------------------------------------------- generic engine

def simulate_weights(px: pd.DataFrame, target_fn, rebal="ME", warmup: int = 252,
                     lag: int = 1, fee_buy: float = FEE_BUY, fee_sell: float = FEE_SELL):
    """Weight-based portfolio simulator.

    target_fn(date, history) -> {ticker: weight}. Positions applied `lag` days later.
    Returns (daily equity starting at 1.0, trades DataFrame).
    """
    dates = px.index
    if isinstance(rebal, str):
        rebal_dates = snap_to_trading_days(px.resample(rebal).last().index, px.index)
    else:
        rebal_dates = set(rebal)

    equity = pd.Series(index=dates, dtype=float)
    value, weights, pending, trades = 1.0, {}, None, []
    start_idx = warmup

    for i in range(len(dates)):
        d = dates[i]
        if pending is not None:
            new_w, pending = pending, None
            allk = set(weights) | set(new_w)
            turnover = sum(abs(new_w.get(k, 0) - weights.get(k, 0)) for k in allk)
            buys = sum(max(new_w.get(k, 0) - weights.get(k, 0), 0) for k in allk)
            sells = sum(max(weights.get(k, 0) - new_w.get(k, 0), 0) for k in allk)
            cost = buys * fee_buy + sells * fee_sell
            value *= (1 - cost)
            weights = dict(new_w)
            if turnover > 0:
                trades.append({"date": d.strftime("%Y-%m-%d"), "turnover": round(turnover, 4),
                               "cost": round(cost, 5)})

        if i > start_idx and i > 0:
            ret = 0.0
            for k, w in weights.items():
                if k in px.columns:
                    p0, p1 = px[k].iloc[i - 1], px[k].iloc[i]
                    if pd.notna(p0) and pd.notna(p1) and p0 > 0:
                        ret += w * (p1 / p0 - 1)
            value *= (1 + ret)
        equity.iloc[i] = value if i >= start_idx else np.nan

        if i >= start_idx and d in rebal_dates:
            pending = target_fn(d, px.iloc[:i + 1])

    return equity.ffill(), pd.DataFrame(trades)


# ------------------------------------------------------------- selection rule

def _liquid_set(hist, liq, cols, min_turnover, lookback=60):
    """Names whose average daily traded value clears the floor over the window."""
    if liq is None:
        return set(cols)
    sub = liq.loc[:hist.index[-1]]
    sub = sub[sub.index >= hist.index[max(0, len(hist) - lookback)]]
    avg = sub[cols].mean()
    return set(avg[avg >= min_turnover].index)


def in_uptrend(hist, trend_filter, index_col=None) -> bool:
    """True when the benchmark closes above its SMA (or when no filter applies)."""
    index_col = index_col or DEFAULT_INDEX
    if trend_filter and index_col in hist.columns:
        s = hist[index_col]
        if len(s) >= trend_filter:
            return bool(s.iloc[-1] > s.rolling(trend_filter).mean().iloc[-1])
    return True


def momentum_ranking(hist, cols, liq, lookback, min_hist, min_turnover, skip=0,
                     near_high=None):
    """Eligible stocks ranked by momentum (best first).

    `skip` drops the most recent days from the momentum window (avoids short-term
    reversal); `near_high` keeps only names closing within that fraction of their
    252-day high (e.g. 0.75), which filters out broken uptrends.
    """
    sub = hist[cols]
    if len(sub) < lookback + 1:
        return pd.Series(dtype=float)
    liquid = _liquid_set(hist, liq, cols, min_turnover)
    recent = sub.iloc[-1]
    mom = (sub.iloc[-1 - skip] / sub.iloc[-1 - lookback] - 1).dropna()
    valid = [c for c in mom.index if c in liquid and sub[c].notna().sum() >= min_hist
             and pd.notna(recent[c])]
    mom = mom.loc[valid]
    if near_high and not mom.empty:
        high = sub[mom.index].iloc[-252:].max()
        mom = mom[recent[mom.index] >= high * near_high]
    return mom.sort_values(ascending=False)


def momentum_picks(hist, cols, liq, top_n, lookback, trend_filter, min_hist, min_turnover,
                   index_col=None, skip=0, near_high=None):
    """Shared selection rule: (picks, in_market). Empty picks + in_market False = cash."""
    if not in_uptrend(hist, trend_filter, index_col):
        return [], False
    mom = momentum_ranking(hist, cols, liq, lookback, min_hist, min_turnover, skip, near_high)
    return list(mom.head(top_n).index), True


# ------------------------------------------------------------- strategies

def strat_buy_hold(px, ticker):
    def fn(d, hist):
        return {ticker: 1.0} if ticker in px.columns else {}
    eq, _ = simulate_weights(px, fn, rebal=[px.index[252]], warmup=252)
    return eq


def strat_equal_weight_hold(px, basket):
    cols = [c for c in basket if c in px.columns]
    w = 1.0 / len(cols)
    eq, _ = simulate_weights(px, lambda d, h: {c: w for c in cols},
                             rebal=[px.index[252]], warmup=252)
    return eq


def strat_dca(px, ticker):
    """Monthly dollar-cost averaging. Returns (profit-per-rupiah curve, irr)."""
    series = px[ticker].dropna()
    invest_dates = set(series.resample("ME").last().index)
    units, invested, curve, cashflows = 0.0, 0.0, [], []
    for d, price in series.items():
        if d in invest_dates and pd.notna(price) and price > 0:
            units += 1.0 * (1 - FEE_BUY) / price
            invested += 1.0
            cashflows.append((d, -1.0))
        curve.append(units * price / invested if invested > 0 else 1.0)
    out = pd.Series(curve, index=series.index)
    out = out[out > 0]
    cashflows[-1] = (series.index[-1], cashflows[-1][1] + units * series.iloc[-1])
    return out, M.xirr(cashflows)


def strat_ma_trend(px, ticker, fast=200):
    series = px[ticker]
    ma = series.rolling(fast).mean()
    sig = (series > ma).astype(float).shift(1).fillna(0)
    rets = series.pct_change().fillna(0)
    turnover = (sig - sig.shift(1)).abs().fillna(0)
    eq = (1 + sig.shift(1).fillna(0) * rets - turnover * FEE_SELL).cumprod()
    eq = eq / eq.iloc[0]
    eq[:fast] = np.nan
    return eq.ffill()


def strat_golden_cross(px, ticker):
    series = px[ticker]
    f, s = series.rolling(50).mean(), series.rolling(200).mean()
    sig = (f > s).astype(float).shift(1).fillna(0)
    rets = series.pct_change().fillna(0)
    turnover = (sig - sig.shift(1)).abs().fillna(0)
    eq = (1 + sig.shift(1).fillna(0) * rets - turnover * FEE_SELL).cumprod()
    eq[:200] = np.nan
    return eq.ffill()


def strat_momentum_rotation(px, top_n=5, lookback=126, rebal="ME", trend_filter=None,
                            min_hist=252, universe=None, liq=None, min_turnover=0.0,
                            index_col=None):
    cols = [c for c in (universe or px.columns) if not c.startswith("IDX:")]

    def fn(d, hist):
        picks, _ = momentum_picks(hist, cols, liq, top_n, lookback, trend_filter, min_hist,
                                  min_turnover, index_col)
        if not picks:
            return {}
        w = 1.0 / len(picks)
        return {c: w for c in picks}

    return simulate_weights(px, fn, rebal=rebal, warmup=min_hist + 1)


def _uptrend_series(px, index_col, trend_filter):
    """Daily 0/1 benchmark regime (close above its SMA). All ones when disabled."""
    if trend_filter and index_col in px.columns:
        s = px[index_col]
        return (s > s.rolling(trend_filter).mean()).astype(float).values
    return np.ones(len(px))


def strat_momentum_risk(px, top_n=5, lookback=126, skip=DEFAULT_SKIP,
                        near_high=DEFAULT_NEAR_HIGH, stop=DEFAULT_STOP, trend_filter=200,
                        min_hist=252, universe=None, liq=None, min_turnover=0.0,
                        index_col=None, exec_lag=DEFAULT_EXEC_LAG,
                        fee_buy=FEE_BUY, fee_sell=FEE_SELL):
    """Momentum rotation with daily risk control.

    * Monthly: pick the top_n liquid names by momentum, restricted to those still
      near their 252-day high; equal weight.
    * Daily: go to cash while the benchmark is below its SMA (re-enter when it is
      back above) and drop any holding that closes `stop` below its high since entry
      (cash until the next rebalance).
    * Every decision uses the close of day t and is executed at the close of
      day t + exec_lag.

    Returns (equity starting at 1.0, trades DataFrame of per-day turnover).
    """
    index_col = index_col or DEFAULT_INDEX
    cols = [c for c in (universe or px.columns) if not c.startswith("IDX:")]
    dates = px.index
    n, warm = len(dates), min_hist + 1
    pos = {c: j for j, c in enumerate(px.columns)}
    P = px.values
    R = np.nan_to_num(px.pct_change().values, nan=0.0)
    regime = _uptrend_series(px, index_col, trend_filter)
    rebal = snap_to_trading_days(px.resample("ME").last().index, dates)

    base = np.zeros(px.shape[1])
    alive = np.zeros(px.shape[1])
    high = np.zeros(px.shape[1])
    prev = np.zeros(px.shape[1])
    port = np.zeros(n)
    trades = []
    for t in range(1, n):
        k = t - 1 - exec_lag  # day whose close the decision is based on
        if k < warm:
            continue
        if dates[k] in rebal:
            picks, _ = momentum_picks(px.iloc[:k + 1], cols, liq, top_n, lookback, None,
                                      min_hist, min_turnover, index_col, skip, near_high)
            base = np.zeros_like(base)
            for c in picks:
                base[pos[c]] = 1.0 / len(picks)
            alive = (base > 0).astype(float)
            high = np.where(base > 0, P[k], 0.0)
        if stop:
            held = (base > 0) & (alive > 0)
            high = np.where(held, np.maximum(high, np.nan_to_num(P[k])), high)
            alive = np.where(held & (np.nan_to_num(P[k]) < high * (1 - stop)), 0.0, alive)
        target = base * alive * regime[k]
        delta = target - prev
        buys, sells = delta.clip(min=0).sum(), (-delta.clip(max=0)).sum()
        cost = buys * fee_buy + sells * fee_sell
        port[t] = (target * R[t]).sum() - cost
        if buys + sells > 0:
            trades.append({"date": dates[t].strftime("%Y-%m-%d"),
                           "turnover": round(buys + sells, 4), "cost": round(cost, 5)})
        prev = target

    eq = pd.Series((1 + port).cumprod(), index=dates)
    eq.iloc[:warm] = np.nan
    return (eq / eq.iloc[warm]).ffill(), pd.DataFrame(trades)


def strat_low_vol(px, top_n=5, rebal="ME", lookback=126, min_hist=252, universe=None,
                  liq=None, min_turnover=0.0):
    cols = [c for c in (universe or px.columns) if not c.startswith("IDX:")]

    def fn(d, hist):
        sub = hist[cols]
        if len(sub) < lookback + 1:
            return {}
        liquid = _liquid_set(hist, liq, cols, min_turnover)
        vol = sub.pct_change().iloc[-lookback:].std()
        recent = sub.iloc[-1]
        valid = [c for c in vol.index if c in liquid and sub[c].notna().sum() >= min_hist
                 and pd.notna(recent[c]) and vol[c] > 0]
        vol = vol.loc[valid]
        if vol.empty:
            return {}
        picks = vol.sort_values().head(top_n)
        w = 1.0 / len(picks)
        return {c: w for c in picks.index}

    return simulate_weights(px, fn, rebal=rebal, warmup=min_hist + 1)


def strat_random(px, top_n=5, rebal="ME", min_hist=252, liq=None, min_turnover=0.0,
                 seed=7, universe=None):
    """Control: each month hold top_n RANDOM liquid names (survivorship baseline)."""
    cols = [c for c in (universe or px.columns) if not c.startswith("IDX:")]
    rng = np.random.default_rng(seed)

    def fn(d, hist):
        sub = hist[cols]
        if len(sub) < min_hist:
            return {}
        liquid = _liquid_set(hist, liq, cols, min_turnover)
        recent = sub.iloc[-1]
        valid = [c for c in cols if c in liquid and sub[c].notna().sum() >= min_hist
                 and pd.notna(recent[c])]
        if not valid:
            return {}
        picks = list(rng.choice(valid, size=min(top_n, len(valid)), replace=False))
        w = 1.0 / len(picks)
        return {c: w for c in picks}

    return simulate_weights(px, fn, rebal=rebal, warmup=min_hist + 1)


def strat_rsi_reversion(px, basket=None, buy=30, rebal="W", min_hist=252):
    cols = [c for c in (basket or px.columns) if c in px.columns]

    def rsi(s, n=14):
        d = s.diff()
        up = d.clip(lower=0).ewm(alpha=1 / n, adjust=False).mean()
        dn = (-d.clip(upper=0)).ewm(alpha=1 / n, adjust=False).mean()
        return 100 - 100 / (1 + up / dn.replace(0, np.nan))

    def fn(d, hist):
        sub = hist[cols]
        if len(sub) < min_hist:
            return {}
        picks = []
        for c in cols:
            s = sub[c].dropna()
            if len(s) >= 30:
                r = rsi(s).iloc[-1]
                if pd.notna(r) and r < buy:
                    picks.append(c)
        if not picks:
            return {}
        picks = picks[:8]
        w = 1.0 / len(picks)
        return {c: w for c in picks}

    return simulate_weights(px, fn, rebal=rebal, warmup=min_hist + 1)


# ------------------------------------------------------------- detailed sim

def _months_between(d0, d1) -> int:
    return max(1, (d1.year - d0.year) * 12 + (d1.month - d0.month))


def momentum_detailed(px, liq, top_n=5, lookback=126, trend_filter=200, min_hist=252,
                      min_turnover=0.0, capital=100_000_000.0, lot=100,
                      fee_buy=FEE_BUY, fee_sell=FEE_SELL, names=None, universe=None,
                      index_col=None, dividends=None, skip=DEFAULT_SKIP,
                      near_high=DEFAULT_NEAR_HIGH, stop=DEFAULT_STOP,
                      exec_lag=DEFAULT_EXEC_LAG):
    """Share-level simulation with a full trade log (lots of 100, equal weight).

    Same rules as `strat_momentum_risk`: monthly selection, daily benchmark-trend and
    trailing-stop exits, decisions at close t executed at close t + exec_lag.
    """
    index_col = index_col or DEFAULT_INDEX
    cols = [c for c in (universe or px.columns) if not c.startswith("IDX:")]
    names = names or {}
    dates = px.index
    rebal_dates = snap_to_trading_days(px.resample("ME").last().index, px.index)
    regime = _uptrend_series(px, index_col, trend_filter)
    start_idx = min_hist + 1
    cash = float(capital)
    positions, equity, episodes, rebalances = {}, pd.Series(index=dates, dtype=float), [], []
    divs = dividends or {}
    target, alive, stopped, high = [], set(), set(), {}

    def close_episode(t, p, exit_date, exit_price, reason):
        ret = p["realized"] / p["cost_total"] if p["cost_total"] else 0.0
        div_rp = p.get("dividends", 0.0)
        episodes.append({
            "ticker": t, "name": names.get(t, t),
            "entry_date": p["entry_date"].strftime("%Y-%m-%d"),
            "exit_date": exit_date.strftime("%Y-%m-%d"),
            "entry_price": round(p["entry_price"], 2), "exit_price": round(exit_price, 2),
            "months": _months_between(p["entry_date"], exit_date),
            "invested": round(p["cost_total"], 0), "pnl": round(p["realized"], 0),
            "return_pct": round(ret * 100, 2),
            "gross_pct": round((exit_price / p["entry_price"] - 1) * 100, 2),
            "dividends": round(div_rp, 0),
            "div_yield_pct": round(div_rp / p["cost_total"] * 100, 2) if p["cost_total"] else 0.0,
            "div_count": len(p.get("div_events", [])),
            "div_events": p.get("div_events", []),
            "exit_reason": reason,
        })

    for i, d in enumerate(dates):
        if i < start_idx:
            continue
        k = i - exec_lag  # decisions use the close of day k, orders fill at day i
        if k >= start_idx:
            dk = dates[k]
            is_rebal = dk in rebal_dates
            if is_rebal:
                target, _ = momentum_picks(px.iloc[:k + 1], cols, liq, top_n, lookback, None,
                                           min_hist, min_turnover, index_col, skip, near_high)
                alive, stopped = set(target), set()
                high = {t: float(px.at[dk, t]) for t in target}
            if stop:
                for t in list(alive):
                    pk = px.at[dk, t]
                    if pd.isna(pk):
                        continue
                    high[t] = max(high[t], float(pk))
                    if pk < high[t] * (1 - stop):
                        alive.discard(t)
                        stopped.add(t)
            in_market = bool(regime[k] > 0)
            desired = [t for t in target if t in alive] if in_market else []
            total = cash + sum(p["shares"] * px.at[d, t] for t, p in positions.items()
                               if pd.notna(px.at[d, t]))
            for t in list(positions):
                if t not in desired:
                    p = positions[t]
                    price = px.at[d, t]
                    if pd.notna(price):
                        proceeds = p["shares"] * price * (1 - fee_sell)
                        p["realized"] += proceeds - p["cost"]
                        cash += proceeds
                        reason = ("rebalance" if t not in target
                                  else "stop" if t in stopped else "trend")
                        close_episode(t, p, d, price, reason)
                    del positions[t]
            if desired:
                w = 1.0 / len(target)
                for t in desired:
                    if not is_rebal and t in positions:
                        continue
                    price = px.at[d, t]
                    if pd.isna(price) or price <= 0:
                        continue
                    want_lots = int((total * w) // (price * lot))
                    cur = positions.get(t)
                    cur_shares = cur["shares"] if cur else 0
                    delta = want_lots * lot - cur_shares
                    if delta > 0:
                        gross, fee = delta * price, delta * price * fee_buy
                        if gross + fee > cash:
                            delta = int((cash / (price * (1 + fee_buy))) // lot) * lot
                            gross, fee = delta * price, delta * price * fee_buy
                        if delta <= 0:
                            continue
                        cash -= gross + fee
                        if cur is None:
                            positions[t] = {"shares": delta, "cost": gross + fee,
                                            "cost_total": gross + fee, "entry_date": d,
                                            "entry_price": price, "realized": 0.0,
                                            "dividends": 0.0, "div_events": []}
                        else:
                            cur["shares"] += delta
                            cur["cost"] += gross + fee
                            cur["cost_total"] += gross + fee
                    elif delta < 0:
                        sell = -delta
                        proceeds = sell * price * (1 - fee_sell)
                        cost_part = cur["cost"] * (sell / cur_shares)
                        cur["realized"] += proceeds - cost_part
                        cur["cost"] -= cost_part
                        cur["shares"] -= sell
                        cash += proceeds
                        if cur["shares"] <= 0:
                            close_episode(t, cur, d, price, "rebalance")
                            del positions[t]
            if is_rebal:
                rebalances.append({
                    "date": d.strftime("%Y-%m-%d"), "value": round(total, 0),
                    "in_market": in_market, "n_positions": len(desired),
                    "holdings": ", ".join(desired) if desired else "KAS",
                })
        if divs:
            for t, p in positions.items():
                amt = divs.get(t, {}).get(d)
                if amt:
                    rp_div = p["shares"] * amt
                    p["dividends"] = p.get("dividends", 0.0) + rp_div
                    p.setdefault("div_events", []).append({
                        "date": d.strftime("%Y-%m-%d"), "per_share": round(float(amt), 2),
                        "shares": int(p["shares"]), "total": round(rp_div, 0)})
        equity.iloc[i] = cash + sum(p["shares"] * px.at[d, t] for t, p in positions.items()
                                    if pd.notna(px.at[d, t]))

    equity = equity.ffill()
    last = px.index[-1]
    open_positions = [{"ticker": t, "name": names.get(t, t),
                       "entry_date": p["entry_date"].strftime("%Y-%m-%d"),
                       "entry_price": round(p["entry_price"], 2), "shares": p["shares"],
                       "dividends": round(p.get("dividends", 0.0), 0),
                       "value": round(p["shares"] * px.loc[last].get(t, p["entry_price"]), 0),
                       "unrealized": round(p["shares"] * px.loc[last].get(t, p["entry_price"]) - p["cost"], 0)}
                      for t, p in positions.items()]

    wins = [e for e in episodes if e["pnl"] > 0]
    losses = [e for e in episodes if e["pnl"] <= 0]
    stats = {
        "capital": capital, "final_value": round(equity.iloc[-1], 0),
        "total_trades": len(episodes), "wins": len(wins), "losses": len(losses),
        "win_rate": round(100 * len(wins) / len(episodes), 1) if episodes else None,
        "avg_win_pct": round(sum(e["return_pct"] for e in wins) / len(wins), 2) if wins else 0,
        "avg_loss_pct": round(sum(e["return_pct"] for e in losses) / len(losses), 2) if losses else 0,
        "best": max(episodes, key=lambda e: e["return_pct"]) if episodes else None,
        "worst": min(episodes, key=lambda e: e["return_pct"]) if episodes else None,
        "total_pnl": round(sum(e["pnl"] for e in episodes), 0),
        "total_dividends": round(sum(e.get("dividends", 0.0) for e in episodes), 0),
        "avg_div_yield_pct": round(sum(e.get("div_yield_pct", 0.0) for e in episodes) / len(episodes), 2) if episodes else 0,
        "avg_months": round(sum(e["months"] for e in episodes) / len(episodes), 1) if episodes else 0,
    }
    return equity, episodes, rebalances, open_positions, stats


# ------------------------------------------------------------- worked example

def make_example(px, liq, universe, index_col, names, date_str, top_n=3, lookback=126,
                 min_hist=252, min_turnover=0.0, benchmark_name="", top_show=10,
                 skip=DEFAULT_SKIP, near_high=DEFAULT_NEAR_HIGH, trend_filter=0):
    """A concrete, reproducible worked example of one monthly rebalance.

    `trend_filter` 0/None = no benchmark filter (always in market); the SMA200
    level is still reported for display only.
    """
    d = px.index[px.index <= pd.Timestamp(date_str)][-1]
    hist = px.loc[:d]
    s = hist[index_col]
    sma200 = s.rolling(200).mean().iloc[-1]
    level = s.iloc[-1]
    if trend_filter:
        ma = s.rolling(int(trend_filter)).mean().iloc[-1]
        in_market = bool(level > ma)
    else:
        ma = sma200
        in_market = True
    mom = momentum_ranking(hist, universe, liq, lookback, min_hist, min_turnover, skip, near_high)
    picks = list(mom.head(top_n).index) if in_market else []
    recent = hist[universe].iloc[-1]
    candidates = [{"rank": i + 1, "ticker": c, "name": names.get(c, c),
                   "mom_pct": round(mom[c] * 100, 1), "price": round(float(recent[c]), 0),
                   "selected": c in picks}
                  for i, c in enumerate(mom.head(top_show).index)]
    return {
        "date": d.strftime("%Y-%m-%d"), "weekday": HARI[d.weekday()],
        "benchmark": index_col, "benchmark_name": benchmark_name,
        "level": round(float(level), 0), "sma200": round(float(sma200), 0),
        "sma": round(float(ma), 0), "trend_filter": int(trend_filter) if trend_filter else 0,
        "in_market": in_market, "lookback_days": lookback,
        "universe_size": len(universe), "eligible": len(mom),
        "candidates": candidates, "picks": picks,
    }

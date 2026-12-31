"""Live scan service: turn the latest market data into a ready-to-execute ticket.

Pure orchestration - it computes the signal and returns a state document. It does
NOT place orders and does NOT persist anything; the API layer stores the result
and the notifier broadcasts it.
"""
from __future__ import annotations

import datetime as dt
from collections.abc import Callable
from zoneinfo import ZoneInfo

import pandas as pd

from app.services import market
from app.services.rules import build_instructions, build_rules
from app.services.strategy import (DEFAULT_NEAR_HIGH, DEFAULT_SKIP, DEFAULT_STOP,
                                    make_example, momentum_ranking)

WIB = ZoneInfo("Asia/Jakarta")

CONFIG_KEYS = ("mode", "capital", "top_n", "lookback", "skip_days", "near_high_pct",
               "stop_loss_pct", "trend_filter", "min_turnover_bn", "fee_buy_pct", "fee_sell_pct")


def default_config(settings=None) -> dict:
    base = {
        "mode": "idx",
        "capital": 100_000_000,
        "top_n": 3,
        "lookback": 126,
        "skip_days": DEFAULT_SKIP,
        "near_high_pct": DEFAULT_NEAR_HIGH * 100,
        "stop_loss_pct": DEFAULT_STOP * 100,
        "trend_filter": 0,
        "min_turnover_bn": 20,
        "fee_buy_pct": 0.1513,
        "fee_sell_pct": 0.2513,
        "paper": True,
        "broker_note": "Eksekusi manual di app broker. Sistem tidak mengirim order.",
        "holdings": {},  # {"ADRO": {"lots": 100, "avg_cost": 2500}}
    }
    if settings is not None:
        base.update({
            "mode": settings.live_mode,
            "capital": settings.live_capital,
            "top_n": settings.live_top_n,
            "lookback": settings.live_lookback,
            "trend_filter": settings.live_trend_filter,
            "min_turnover_bn": settings.live_min_turnover_bn,
        })
    return base


def merge_config(config: dict | None, settings=None) -> dict:
    """Fill a possibly-partial config with defaults."""
    cfg = default_config(settings)
    if config:
        cfg.update({k: v for k, v in config.items() if v is not None})
    return cfg


def _col(df, name):
    if isinstance(df.columns, pd.MultiIndex):
        for lvl in (0, 1):
            if name in df.columns.get_level_values(lvl):
                sub = df.xs(name, axis=1, level=lvl)
                return sub.iloc[:, 0] if sub.shape[1] == 1 else sub
    if name in df.columns:
        return df[name]
    raise KeyError(name)


def fetch_latest(mode: str, offline: bool = False, extra_tickers: list[str] | None = None):
    """Fresh adjusted close + turnover for the universe and its benchmark."""
    universe = market.load_universe()
    extras = [t.strip().upper() for t in (extra_tickers or []) if t and t.strip()]
    pool = list(dict.fromkeys(universe + extras))
    bench = market.BENCHMARKS.get(mode, market.BENCHMARKS["idx"])
    bench_col = bench["column"]

    if offline:
        px = market.load_prices()
        liq = market.load_volume()
        keep = [c for c in universe if c in px.columns]
        px_cols = list(dict.fromkeys(keep + [c for c in extras if c in px.columns]))
        cols = px_cols + [bench_col] if bench_col in px.columns else px_cols
        liq_cols = [c for c in keep if c in liq.columns]
        return px[cols], liq[liq_cols], keep, bench_col, bench["name"]

    import yfinance as yf

    start = (dt.date.today() - dt.timedelta(days=730)).isoformat()
    tickers = [u + ".JK" for u in pool] + [bench["yf"]]
    raw = yf.download(tickers, start=start, progress=False, auto_adjust=True,
                      group_by="ticker", threads=True)
    close, turn = {}, {}
    for t in tickers:
        name = bench_col if t == bench["yf"] else t.replace(".JK", "")
        try:
            sub = raw[t] if t in raw.columns.get_level_values(0) else None
        except Exception:
            sub = None
        if sub is not None and "Close" in sub:
            c = sub["Close"].dropna()
            v = sub["Volume"].reindex(c.index).fillna(0)
        else:
            try:
                c = _col(raw, t).dropna()
            except Exception:
                continue
            v = pd.Series(0, index=c.index)
        if c.empty:
            continue
        close[name] = c
        turn[name] = c * v
    px = pd.DataFrame(close).sort_index().ffill()
    px, _, _ = market.clean_prices(px)
    liq = pd.DataFrame(turn).reindex(index=px.index).ffill()
    liq = liq[[c for c in px.columns if c in liq.columns]]
    keep = [u for u in universe if u in px.columns]
    if bench_col not in px.columns:
        raise RuntimeError("benchmark %s tidak ada di data" % bench_col)
    return px, liq, keep, bench_col, bench["name"]


def today_wib() -> dt.date:
    return dt.datetime.now(WIB).date()


def month_end(year: int, month: int) -> pd.Timestamp:
    """Last calendar day of the given month (including weekends/holidays)."""
    return pd.Timestamp(year, month, 1) + pd.offsets.MonthEnd(0)


def last_trading_day(year: int, month: int) -> pd.Timestamp:
    d = month_end(year, month)
    while d.weekday() >= 5:
        d -= pd.Timedelta(days=1)
    return d


def next_rebalance(as_of: pd.Timestamp, scan_date: dt.date | None = None) -> pd.Timestamp:
    ref = scan_date or as_of.date()
    d = month_end(ref.year, ref.month)
    if ref >= d.date():
        d = month_end(ref.year + (ref.month == 12), (ref.month % 12) + 1)
    return d


def tick_size(price: float) -> int:
    """IDX price fraction (tick) for the given price level."""
    for limit, tick in ((200, 1), (500, 2), (2000, 5), (5000, 10)):
        if price < limit:
            return tick
    return 25


def limit_price(price: float, action: str, ticks: int = 2) -> float:
    """Marketable limit: BUY a couple of ticks above the close, SELL a couple below."""
    t = tick_size(price)
    p = price + ticks * t if action == "BUY" else max(price - ticks * t, t)
    return float(round(p / t) * t)


REBALANCE_BAND = 0.0  # align strictly with backtest rebalance sizing


def build_ticket(target: list, holdings: dict, cfg: dict, exits: dict | None = None,
                 prices: dict | None = None, rebalance_day: bool = True) -> list:
    """Turn a target portfolio + current holdings into BUY/SELL rows (SELLs first).

    `exits` maps ticker -> reason for holdings that must go (stop, weak market, dropped).
    """
    exits, prices = exits or {}, prices or {}
    fb, fs = cfg["fee_buy_pct"] / 100, cfg["fee_sell_pct"] / 100
    tmap = {t["ticker"]: t for t in target}
    n = cfg["top_n"]
    sells, buys = [], []

    def row(action, tk, name, lots, price, reason):
        val = lots * 100 * price
        return {"action": action, "ticker": tk, "name": name, "lots": lots, "price": price,
                "limit_price": limit_price(price, action), "value": round(val, 0),
                "fee": round(val * (fb if action == "BUY" else fs), 0), "reason": reason}

    if rebalance_day:
        # Rebalance: adjust positions to the new target
        for tk, h in holdings.items():
            if tk not in tmap and h.get("lots", 0) > 0:
                price = prices.get(tk) or h.get("avg_cost", 0)
                sells.append(row("SELL", tk, "", h["lots"], price,
                                 exits.get(tk, "tidak lagi masuk Top %d" % n)))
        for t in target:
            cur = holdings.get(t["ticker"], {}).get("lots", 0)
            delta = t["lots"] - cur
            if cur == 0 and delta > 0:
                buys.append(row("BUY", t["ticker"], t["name"], delta, t["price"],
                                "masuk Top %d baru" % n))
            elif cur > 0 and abs(delta) > REBALANCE_BAND * t["lots"]:
                if delta > 0:
                    buys.append(row("BUY", t["ticker"], t["name"], delta, t["price"],
                                    "tambah ke bobot target"))
                else:
                    sells.append(row("SELL", t["ticker"], t["name"], -delta, t["price"],
                                     "kurangi ke bobot target"))
    else:
        # Non-rebalance day: only trailing-stop / weak-market exits are actionable
        for tk, h in holdings.items():
            if h.get("lots", 0) > 0 and tk in exits:
                price = prices.get(tk) or h.get("avg_cost", 0)
                sells.append(row("SELL", tk, "", h["lots"], price, exits[tk]))
    return sells + buys


def _reference_date(px, as_of: pd.Timestamp, scan_date: dt.date | None = None):
    """(date the monthly selection is based on, is_rebalance_day).

    On the last calendar day of the month (even if weekend or IDX holiday), the
    selection uses the latest available close (`as_of`), matching the backtest's
    `snap_to_trading_days` rule without needing an external holiday calendar.
    """
    ref = scan_date or as_of.date()
    if ref >= month_end(ref.year, ref.month).date():
        return as_of, True
    prev = px.index[px.index < pd.Timestamp(ref.year, ref.month, 1)]
    return (prev[-1] if len(prev) else as_of), False


def _stop_state(px, tickers, since: pd.Timestamp, stop_pct: float) -> dict:
    """Trailing-stop status per ticker, replayed over closes since the reference date.

    Mirrors the backtest: the high starts at the reference close, and the first close that
    is `stop_pct` under the running high retires the name until the next rebalance.
    """
    out = {}
    for tk in tickers:
        if tk not in px.columns:
            continue
        s = px[tk].loc[since:].dropna()
        if s.empty:
            continue
        high = s.cummax()
        out[tk] = {"stop_price": round(float(high.iloc[-1]) * (1 - stop_pct / 100), 0),
                   "price": round(float(s.iloc[-1]), 0),
                   "dead": bool((s < high * (1 - stop_pct / 100)).any())}
    return out


def scan(cfg: dict, offline: bool = False,
         on_progress: Callable[[str], object] | None = None) -> dict:
    """Compute the latest signal and return the full live state document.

    ``on_progress`` is an optional callable that receives a human-readable log
    line for each phase, e.g. ``on_progress("Mengunduh data pasar...")``.
    """
    cfg = merge_config(cfg)
    mode = cfg["mode"]

    def log(msg: str) -> None:
        if on_progress:
            on_progress(msg)

    holdings = {tk: h for tk, h in cfg.get("holdings", {}).items() if h.get("lots", 0) > 0}
    log("Memuat universe saham IDX...")
    px, liq, universe, bench_col, bench_name = fetch_latest(
        mode, offline, extra_tickers=list(holdings.keys()))
    as_of = px.index[-1]
    scan_date = as_of.date() if offline else today_wib()
    log(f"Data pasar: {len(universe)} saham, periode hingga {as_of.strftime('%d %b %Y')}")
    names = market.load_names()
    n, stop_pct = cfg["top_n"], cfg["stop_loss_pct"]
    min_turn = cfg["min_turnover_bn"] * 1e9

    log("Menganalisis kandidat (momentum, likuiditas, dekat puncak)...")
    ex = make_example(px, liq, universe, bench_col, names, as_of.strftime("%Y-%m-%d"),
                      top_n=n, lookback=cfg["lookback"], min_hist=252, min_turnover=min_turn,
                      benchmark_name=bench_name, top_show=10, skip=cfg["skip_days"],
                      near_high=cfg["near_high_pct"] / 100,
                      trend_filter=cfg.get("trend_filter") or 0)
    in_market = ex["in_market"]
    log(f"Kandidat: {ex.get('eligible', 0)} saham lolos filter dari {ex.get('universe_size', 0)} universe")

    ref_date, rebalance_day = _reference_date(px, as_of, scan_date)
    log(f"Hari rebalance: {'YA' if rebalance_day else 'TIDAK'} · referensi {ref_date.strftime('%d %b %Y')}")
    ranking = momentum_ranking(px.loc[:ref_date], universe, liq, cfg["lookback"], 252, min_turn,
                               cfg["skip_days"], cfg["near_high_pct"] / 100)
    selected = list(ranking.head(n).index)
    log(f"Top {n}: {', '.join(selected) if selected else '100% kas'}")
    w = 1.0 / len(selected) if selected else 0

    log(f"Memeriksa trailing stop ({stop_pct}%)...")
    stops = _stop_state(px, set(selected) | set(holdings), ref_date, stop_pct)
    dead = {tk for tk, s in stops.items() if s["dead"]}
    alive = [tk for tk in selected if tk not in dead]
    chosen = alive if in_market else []
    if dead:
        log(f"Trailing stop: {', '.join(sorted(dead))} kena stop")
    log(f"Lolos stop loss: {', '.join(chosen) if chosen else 'tidak ada'}")

    prices = {tk: round(float(px[tk].iloc[-1]), 0) for tk in holdings if tk in px.columns}
    hold_rows = []
    total_val = 0.0
    total_cost = 0.0
    for tk, h in holdings.items():
        price = prices.get(tk) or h.get("avg_cost", 0)
        lots = h.get("lots", 0)
        val, cost = lots * 100 * price, lots * 100 * h.get("avg_cost", 0)
        total_val += val
        total_cost += cost
        st = stops.get(tk, {})
        hold_rows.append({"ticker": tk, "lots": lots, "avg_cost": h.get("avg_cost", 0),
                          "price": price, "value": round(val, 0), "pnl": round(val - cost, 0),
                          "pnl_pct": round((val / cost - 1) * 100, 2) if cost else 0,
                          "stop_price": st.get("stop_price"), "stop_hit": tk in dead})
    total_pnl = round(total_val - total_cost, 0)
    # Compound using current portfolio equity (matches backtest's momentum_detailed).
    effective_capital = (total_val if total_cost > cfg["capital"]
                         else max(0.0, cfg["capital"] + total_pnl))

    target = []
    for tk in chosen:
        price = round(float(px[tk].iloc[-1]), 0)
        lots = (holdings[tk]["lots"] if tk in holdings and not rebalance_day
                else int((effective_capital * w) // (price * 100)))
        target.append({"ticker": tk, "name": names.get(tk, tk), "weight_pct": round(w * 100, 1),
                       "momentum_pct": float(round(ranking[tk] * 100, 1)), "price": price,
                       "lots": lots, "value": round(lots * 100 * price, 0),
                       "stop_price": stops[tk]["stop_price"]})

    exits = {}
    for tk in holdings:
        if tk in dead:
            exits[tk] = "kena trailing stop %g%% (turun ≥ %g%% dari puncak sejak rebalance)" % (
                stop_pct, stop_pct)
        elif not in_market:
            exits[tk] = ("IHSG di bawah SMA%d - pindah ke kas" % cfg["trend_filter"]
                         if cfg.get("trend_filter") else "pindah ke kas")
    log("Menyusun order ticket...")
    ticket = build_ticket(target, holdings, cfg, exits, prices, rebalance_day)

    candidates = [{**c, "selected": c["ticker"] in chosen} for c in ex["candidates"]]
    nr = next_rebalance(as_of, scan_date)
    state = {
        "generated": dt.datetime.now().strftime("%Y-%m-%d %H:%M"),
        "mode": mode, "paper": cfg["paper"], "as_of": as_of.strftime("%Y-%m-%d"),
        "next_rebalance": nr.strftime("%Y-%m-%d"),
        "days_to_rebalance": int((nr.date() - scan_date).days),
        "capital": cfg["capital"],
        "effective_capital": round(effective_capital, 0),
        "benchmark": {"name": bench_name, "level": ex["level"], "sma200": ex["sma200"],
                      "in_market": in_market},
        "status": "INVESTED" if in_market else "CASH",
        "rebalance_day": rebalance_day, "reference_date": ref_date.strftime("%Y-%m-%d"),
        "candidates": candidates, "target": target, "holdings": hold_rows,
        "total_pnl": total_pnl,
        "ticket": ticket,
        "config": {k: cfg[k] for k in CONFIG_KEYS},
        "note": "Sistem tidak mengirim order. Eksekusi manual di broker.",
    }
    sells = sum(1 for t in ticket if t["action"] == "SELL")
    buys = sum(1 for t in ticket if t["action"] == "BUY")
    log(f"Selesai: {sells} jual, {buys} beli · target {len(target)} saham · "
        f"status {'INVESTED' if in_market else 'CASH'}")
    state["rules"] = build_rules(state["config"])
    state.update(build_instructions(state))
    return state


def history_entry(state: dict) -> dict:
    """Compact audit row derived from a state document."""
    return {
        "as_of": state["as_of"], "mode": state["mode"], "status": state["status"],
        "benchmark_level": state["benchmark"]["level"], "sma200": state["benchmark"]["sma200"],
        "target": [t["ticker"] for t in state["target"]],
        "ticket": [{"action": r["action"], "ticker": r["ticker"], "lots": r["lots"]}
                   for r in state["ticket"]],
    }

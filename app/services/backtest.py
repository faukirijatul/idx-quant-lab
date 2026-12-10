"""Backtest service: runs the momentum strategy over all IDX stocks and serialises results.

`run_backtest()` is pure computation over the cached data; `load_backtest()`
returns the last persisted result so the API can serve it without recomputing.
"""
from __future__ import annotations

import json

import pandas as pd

from app.core import paths
from app.core.logging import get_logger
from app.services import market, metrics as M, strategy as S
from app.services.rules import build_rules

log = get_logger("services.backtest")

IHSG = "IDX:JKSE"
MIN_TURNOVER = 20_000_000_000.0
TOP_N, LOOKBACK, TREND = 5, 126, 200


def _weekly(eq: pd.Series):
    w = eq.dropna().resample("W-FRI").last().dropna()
    if len(w) and w.index[-1] != eq.dropna().index[-1]:
        w = pd.concat([w, eq.dropna().iloc[[-1]]])
    return [[d.strftime("%Y-%m-%d"), round(float(v), 4)] for d, v in w.items()]


def _strategy_entry(sid, name, desc, eq, color=None):
    m = M.metrics(eq, name)
    m["yearly"] = M.yearly_returns(eq)
    m["equity"] = _weekly(eq)
    dd = eq.dropna() / eq.dropna().cummax() - 1
    m["drawdown"] = [[d.strftime("%Y-%m-%d"), round(float(v), 4)]
                     for d, v in dd.resample("W-FRI").min().dropna().items()]
    m.update({"id": sid, "name": name, "desc": desc, "color": color})
    return m


def run_backtest(capital: float = 100_000_000.0, min_turnover: float = MIN_TURNOVER,
                 write: bool = True) -> dict:
    """Run every strategy variant and return the full results document."""
    px = market.load_prices()
    liq = market.load_volume()
    names = market.load_names()
    u = market.universe_meta()
    universe = [c for c in u["codes"] if c in px.columns]
    log.info("universe: %d stocks (source=%s)", len(universe), u["source"])

    params = {"top_n": TOP_N, "lookback": LOOKBACK, "skip_days": S.DEFAULT_SKIP,
              "near_high_pct": S.DEFAULT_NEAR_HIGH * 100, "stop_loss_pct": S.DEFAULT_STOP * 100,
              "trend_filter": TREND, "min_turnover_bn": min_turnover / 1e9,
              "fee_buy_pct": S.FEE_BUY * 100, "fee_sell_pct": S.FEE_SELL * 100,
              "exec_lag_days": S.DEFAULT_EXEC_LAG}

    strategies = {}
    add = lambda sid, name, desc, eq, color=None: strategies.__setitem__(
        sid, _strategy_entry(sid, name, desc, eq, color))

    add("ihsg", "Buy & Hold IHSG", "Beli dan tahan indeks IHSG sepanjang periode.",
        S.strat_buy_hold(px, IHSG), "#8b5cf6")

    eq_m, _ = S.strat_momentum_risk(px, top_n=TOP_N, lookback=LOOKBACK, trend_filter=TREND,
                                    liq=liq, min_turnover=min_turnover,
                                    universe=universe, index_col=IHSG)
    add("momentum", "Momentum Rotasi Top 5 + Stop",
        "Top 5 saham likuid IDX (momentum 6 bln, dekat puncak 252 hari), filter tren IHSG "
        "harian, trailing stop 12%.", eq_m, "#f59e0b")

    eq_base, _ = S.strat_momentum_rotation(px, top_n=5, lookback=126, trend_filter=200,
                                           liq=liq, min_turnover=min_turnover,
                                           universe=universe, index_col=IHSG)
    add("momentum_base", "Momentum Rotasi (tanpa stop)",
        "Top 5 momentum 6 bln, filter tren IHSG hanya saat rebalance bulanan (tanpa stop harian).",
        eq_base, "#fdba74")

    eq_m12, _ = S.strat_momentum_rotation(px, top_n=5, lookback=252, trend_filter=200,
                                          liq=liq, min_turnover=min_turnover,
                                          universe=universe, index_col=IHSG)
    add("momentum12", "Momentum Rotasi 12 Bln",
        "Top 5 saham IDX (momentum 12 bln), filter tren IHSG.", eq_m12, "#fb923c")

    eq_lv, _ = S.strat_low_vol(px, top_n=5, lookback=126, liq=liq,
                               min_turnover=min_turnover, universe=universe)
    add("lowvol", "Low Volatility Top 5",
        "Top 5 saham IDX dengan volatilitas terendah.", eq_lv, "#10b981")

    eq_r, _ = S.strat_random(px, top_n=5, liq=liq, min_turnover=min_turnover, seed=11,
                             universe=universe)
    add("random", "Kontrol: 5 Saham Acak",
        "Kontrol bias survivorship pada universe IDX.", eq_r, "#64748b")

    ranked = sorted(strategies.values(), key=lambda s: (-(s.get("sharpe") or 0), -(s.get("cagr") or 0)))

    # Diagnostic only (not ranked): same rules, but candidates are every IDX stock that is
    # liquid on the date, so today's top-100 list cannot leak hindsight into the result.
    eq_pit, _ = S.strat_momentum_risk(px, top_n=TOP_N, lookback=LOOKBACK, trend_filter=TREND,
                                      liq=liq, min_turnover=min_turnover,
                                      universe=None, index_col=IHSG)
    add("momentum_pit", "Momentum + Stop (universe point-in-time)",
        "Aturan sama, kandidat = seluruh saham IDX yang likuid pada tanggal itu "
        "(tanpa daftar top-100 hari ini). Ukuran bias universe.", eq_pit, "#a3a3a3")

    divs = market.load_dividends()
    _, det_trades, det_rebal, det_open, det_stats = S.momentum_detailed(
        px, liq, top_n=TOP_N, lookback=LOOKBACK, trend_filter=TREND, min_hist=252,
        min_turnover=min_turnover, capital=capital, names=names,
        universe=universe, index_col=IHSG, dividends=divs)

    sensitivity = []
    for lb in (63, 126, 252):
        for tn in (3, 5, 10):
            e, _ = S.strat_momentum_risk(px, top_n=tn, lookback=lb, trend_filter=200,
                                         liq=liq, min_turnover=min_turnover,
                                         universe=universe, index_col=IHSG)
            mm = M.metrics(e)
            sensitivity.append({"lookback": lb, "top_n": tn, "cagr": mm["cagr"],
                                "sharpe": mm["sharpe"], "max_dd": mm["max_dd"]})

    out = {
        "meta": {
            "generated": pd.Timestamp.now().strftime("%Y-%m-%d %H:%M"),
            "market": "Indonesia Stock Exchange (IDX/BEI)",
            "period": "%s to %s" % (px.index.min().strftime("%d %b %Y"),
                                    px.index.max().strftime("%d %b %Y")),
            "universe": len(universe),
            "universe_source": u["source"],
            "fee_buy_pct": S.FEE_BUY * 100,
            "fee_sell_pct": S.FEE_SELL * 100,
            "risk_free_pct": M.RF * 100,
            "min_turnover_bn": min_turnover / 1e9,
            "params": params,
            "rules": build_rules(params),
            "benchmark": IHSG,
            "benchmark_name": "IHSG",
            "best": ranked[0]["id"],
            "universe_list": universe,
        },
        "strategies": strategies,
        "ranking": [s["id"] for s in ranked],
        "sensitivity": sensitivity,
        "detail": {
            "id": ranked[0]["id"],
            "capital": det_stats["capital"],
            "trades": sorted(det_trades, key=lambda e: e["exit_date"], reverse=True),
            "rebalances": det_rebal,
            "open_positions": det_open,
            "stats": det_stats,
            "example": S.make_example(px, liq, universe, IHSG, names, "2021-03-31",
                                      min_turnover=min_turnover, benchmark_name="IHSG"),
        },
    }

    if write:
        paths.BACKTEST_JSON.write_text(json.dumps(out, indent=2))
        log.info("wrote %s (best=%s)", paths.BACKTEST_JSON.name, ranked[0]["name"])
    return out


def load_backtest() -> dict | None:
    """Return the last persisted backtest result, if any."""
    if paths.BACKTEST_JSON.exists():
        return json.loads(paths.BACKTEST_JSON.read_text())
    return None

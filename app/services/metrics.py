"""Performance metrics for equity curves."""
from __future__ import annotations

import numpy as np
import pandas as pd

RF = 0.040  # annual risk-free (IDR)
TRADING_DAYS = 252


def metrics(equity: pd.Series, name: str = "") -> dict:
    """equity: daily portfolio value, starts at 1.0."""
    eq = equity.dropna()
    if len(eq) < 2:
        return {}
    years = max((eq.index[-1] - eq.index[0]).days / 365.25, 1e-9)
    total = eq.iloc[-1] / eq.iloc[0] - 1
    cagr = (eq.iloc[-1] / eq.iloc[0]) ** (1 / years) - 1
    rets = eq.pct_change().dropna()
    vol = rets.std() * np.sqrt(TRADING_DAYS)
    downside = rets[rets < 0].std() * np.sqrt(TRADING_DAYS)
    excess = cagr - RF
    sharpe = excess / vol if vol > 0 else 0.0
    sortino = excess / downside if downside > 0 else 0.0
    dd = eq / eq.cummax() - 1
    max_dd = dd.min()
    calmar = cagr / abs(max_dd) if max_dd < 0 else 0.0
    monthly = eq.resample("ME").last().pct_change().dropna()
    win = (monthly > 0).mean() if len(monthly) else 0.0
    return {
        "total_return": round(total * 100, 2),
        "cagr": round(cagr * 100, 2),
        "vol": round(vol * 100, 2),
        "sharpe": round(sharpe, 2),
        "sortino": round(sortino, 2),
        "max_dd": round(max_dd * 100, 2),
        "calmar": round(calmar, 2),
        "win_rate": round(win * 100, 1),
        "final": round(eq.iloc[-1], 4),
        "start": eq.index[0].strftime("%Y-%m-%d"),
        "end": eq.index[-1].strftime("%Y-%m-%d"),
    }


def yearly_returns(equity: pd.Series) -> dict:
    eq = equity.dropna()
    eq = eq[eq > 0]
    if eq.empty:
        return {}
    yr = pd.concat([pd.Series([eq.iloc[0]], index=[eq.index[0]]), eq.resample("YE").last()])
    out, prev = {}, None
    for d, v in yr.items():
        if prev is not None and prev > 0:
            out[str(d.year)] = round((v / prev - 1) * 100, 2)
        prev = v
    return out


def xirr(cashflows, guess: float = 0.1) -> float:
    """Annualized money-weighted return from (date, amount) cashflows."""
    if not cashflows:
        return 0.0
    t0 = cashflows[0][0]

    def npv(rate):
        return sum(cf / (1 + rate) ** ((d - t0).days / 365.0) for d, cf in cashflows)

    lo, hi = -0.999, 10.0
    for _ in range(200):
        mid = (lo + hi) / 2
        if npv(mid) > 0:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2

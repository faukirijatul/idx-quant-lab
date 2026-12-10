"""Market-data access: cached prices, volume, names, dividends, universes.

This module owns *all* reading of the raw data files. Nothing above it touches
CSV paths directly, which keeps the strategy engine pure and testable.
"""
from __future__ import annotations

import warnings

import pandas as pd

from app.core import paths

warnings.filterwarnings("ignore")

BENCHMARKS = {
    "idx": {"column": "IDX:JKSE", "yf": "^JKSE", "name": "IHSG"},
}

HARI = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"]


# --------------------------------------------------------------------- prices

def clean_prices(px: pd.DataFrame, thresh: float = 0.4):
    """Make adjusted series safe for compounding.

    IDX auto-reject limits keep real one-day moves under ~35%, so a move beyond
    +/-40% is either an isolated bad tick (neutralised) or an unadjusted
    corporate action (ticker dropped, its series is unsafe).
    """
    import numpy as np

    out = px.copy()
    dropped, repaired = [], 0
    for col in out.columns:
        vals = out[col].astype(float).values.copy()
        n = len(vals)
        bad = False
        i = 1
        while i < n:
            p0, p1 = vals[i - 1], vals[i]
            if np.isnan(p0) or np.isnan(p1) or p0 <= 0:
                i += 1
                continue
            if abs(p1 / p0 - 1) > thresh:
                nxt = next((vals[j] for j in range(i + 1, n) if not np.isnan(vals[j])), None)
                reverses = (nxt is not None and abs(nxt / p1 - 1) > thresh
                            and abs(nxt / p0 - 1) < thresh)
                if reverses:
                    vals[i] = p0
                    repaired += 1
                else:
                    bad = True
                    break
            i += 1
        if bad:
            dropped.append(col)
        else:
            out[col] = vals
    if dropped:
        out = out.drop(columns=dropped)
    return out, dropped, repaired


def load_prices() -> pd.DataFrame:
    """Daily adjusted closes (total-return basis) for universe + benchmarks."""
    px = pd.read_csv(paths.PRICES_CSV, index_col=0, parse_dates=True).sort_index()
    px, _, _ = clean_prices(px)
    return px.ffill()


def load_volume() -> pd.DataFrame:
    """Daily traded value (close * volume) per ticker, for liquidity screens."""
    df = pd.read_csv(paths.OHLC_CSV, parse_dates=["Date"])
    df["turnover"] = df["Close"] * df["Volume"]
    piv = df.pivot_table(index="Date", columns="Ticker", values="turnover")
    return piv.sort_index()


def _clean_name(name: str) -> str:
    """Drop the 'PT' prefix and 'Tbk' suffix so board names read naturally."""
    name = (name or "").strip()
    for pre in ("PT ", "Pt ", "PT.", "Tbk", " Tbk"):
        name = name.replace(pre, "")
    return " ".join(name.split())


def load_names() -> dict:
    names = {}
    if paths.IDX_UNIVERSE.exists():
        for ln in paths.IDX_UNIVERSE.read_text(encoding="utf-8").splitlines():
            ln = ln.strip()
            if not ln or ln.startswith("#"):
                continue
            parts = ln.split("|", 1)
            if len(parts) == 2:
                names[parts[0].strip().upper()] = _clean_name(parts[1])
    if paths.NAMES_JSON.exists():
        try:
            import json
            cache = json.loads(paths.NAMES_JSON.read_text())
            for code, name in (cache.get("names") or {}).items():
                if name:
                    names[str(code).strip().upper()] = _clean_name(str(name))
        except Exception:  # noqa: BLE001
            pass
    return names


def load_dividends() -> dict:
    """{ticker: {Timestamp(date): amount_per_share}} from data/dividends.csv."""
    if not paths.DIVIDENDS_CSV.exists():
        return {}
    df = pd.read_csv(paths.DIVIDENDS_CSV, parse_dates=["Date"])
    df = df[df["Date"] >= pd.Timestamp("2015-01-01")]
    return {t: {d: float(a) for d, a in zip(g["Date"], g["Dividend"])}
            for t, g in df.groupby("Ticker")}


def universe_meta(force: bool = False, source: str | None = None) -> dict:
    """Universe metadata ({source, count, codes, updated}) for the configured source."""
    from app.core.config import get_settings
    from app.services import universe

    s = get_settings()
    source = source or s.universe_source
    return universe.load(source=source, force=force,
                         top_n=s.universe_liquid_top, window=s.universe_liquid_window)


def load_universe(px: pd.DataFrame | None = None, force: bool = False,
                  source: str | None = None) -> list:
    """Stock codes for the configured universe (optionally restricted to those
    present in the cached price matrix)."""
    codes = universe_meta(force=force, source=source)["codes"]
    if px is not None:
        codes = [c for c in codes if c in px.columns]
    return codes


def snap_to_trading_days(dates, index) -> set:
    """Map calendar rebalance dates to the last trading day on or before them."""
    out = set()
    for d in dates:
        pos = index.searchsorted(d, side="right") - 1
        if pos >= 0:
            out.add(index[pos])
    return out

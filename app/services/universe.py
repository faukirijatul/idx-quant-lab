"""Universe sources for the strategy.

Selected by ``settings.universe_source`` (env ``UNIVERSE_SOURCE``):

* ``liquid_auto`` (default) — the **top-N most liquid** IDX stocks by trailing
  turnover, recomputed automatically (monthly) from the cached market data and
  stored in ``data/universe-liquid.json``.
* ``liquid`` — the static curated list in ``config/universe.idx.txt`` (reproduces
  the original headline result).
* ``all`` — every listed IDX stock (~840), auto-refreshed monthly from the
  TradingView screener (``data/universe.json``).
"""
from __future__ import annotations

import datetime as dt
import json

import httpx

from app.core import paths
from app.core.logging import get_logger

log = get_logger("services.universe")

SCANNER = "https://scanner.tradingview.com/indonesia/scan"
MAX_AGE_DAYS = 30
LIQUID_TOP_DEFAULT = 100
LIQUID_WINDOW_DEFAULT = 126
_HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; idx-quant-lab/2.0)"}


# --------------------------------------------------------------- helpers

def _now() -> str:
    return dt.datetime.now().isoformat(timespec="seconds")


def _from_config_file() -> list:
    codes = []
    if paths.IDX_UNIVERSE.exists():
        for ln in paths.IDX_UNIVERSE.read_text(encoding="utf-8").splitlines():
            ln = ln.strip()
            if ln and not ln.startswith("#"):
                code = ln.split("|")[0].strip().upper()
                if code:
                    codes.append(code)
    return codes


def _read_json(path) -> dict | None:
    if path.exists():
        try:
            return json.loads(path.read_text())
        except Exception:  # noqa: BLE001
            return None
    return None


def _write_json(path, meta: dict) -> dict:
    path.write_text(json.dumps(meta, indent=2))
    return meta


def _is_fresh(cache: dict | None, max_age_days: int) -> bool:
    if not cache or not cache.get("codes"):
        return False
    try:
        age = (dt.datetime.now() - dt.datetime.fromisoformat(cache["updated"])).days
    except Exception:  # noqa: BLE001
        return False
    return age < max_age_days


# --------------------------------------------------------------- all IDX

def fetch_from_tradingview(timeout: float = 30.0) -> list:
    """Return every IDX-listed stock code from TradingView's screener."""
    body = {
        "filter": [{"left": "type", "operation": "equal", "right": "stock"}],
        "options": {"lang": "en"},
        "columns": ["name", "description", "type", "exchange"],
        "sort": {"sortBy": "name", "sortOrder": "asc"},
        "range": [0, 5000],
    }
    resp = httpx.post(SCANNER, json=body, headers=_HEADERS, timeout=timeout)
    resp.raise_for_status()
    rows = resp.json().get("data", [])
    codes = sorted({r["s"].split(":")[-1] for r in rows
                    if isinstance(r.get("s"), str) and r["s"].startswith("IDX:")})
    if not codes:
        raise RuntimeError("TradingView mengembalikan daftar kosong")
    return codes


def fetch_names(timeout: float = 30.0) -> dict:
    """Return {ticker: company name} for every IDX-listed stock from TradingView."""
    body = {
        "filter": [{"left": "type", "operation": "equal", "right": "stock"}],
        "options": {"lang": "en"},
        "columns": ["name", "description", "type", "exchange"],
        "sort": {"sortBy": "name", "sortOrder": "asc"},
        "range": [0, 5000],
    }
    resp = httpx.post(SCANNER, json=body, headers=_HEADERS, timeout=timeout)
    resp.raise_for_status()
    rows = resp.json().get("data", [])
    names = {}
    for r in rows:
        code, desc = r.get("s"), (r.get("d") or [None, None])[1]
        if isinstance(code, str) and code.startswith("IDX:") and desc:
            names[code.split(":")[-1].upper()] = desc
    if not names:
        raise RuntimeError("TradingView mengembalikan daftar nama kosong")
    return names


def refresh_names() -> dict:
    """Fetch the full IDX ticker -> company-name map and persist the cache."""
    names = fetch_names()
    meta = _write_json(paths.NAMES_JSON, {
        "updated": _now(), "source": "tradingview", "count": len(names), "names": names})
    log.info("company names refreshed: %d tickers", len(names))
    return meta


def refresh_all() -> dict:
    """Force a fetch of every IDX stock from TradingView and persist the cache."""
    codes = fetch_from_tradingview()
    meta = _write_json(paths.UNIVERSE_JSON, {
        "updated": _now(), "source": "all", "count": len(codes), "codes": codes})
    log.info("all-IDX universe refreshed: %d stocks", len(codes))
    try:
        refresh_names()
    except Exception as exc:  # noqa: BLE001
        log.warning("company-name refresh failed (%s)", str(exc)[:120])
    return meta


def _load_all(force: bool, max_age_days: int, allow_fetch: bool) -> dict:
    cache = _read_json(paths.UNIVERSE_JSON)
    if _is_fresh(cache, max_age_days) and not force:
        return cache
    if allow_fetch:
        try:
            return refresh_all()
        except Exception as exc:  # noqa: BLE001
            log.warning("all-IDX refresh failed (%s)", str(exc)[:120])
    if cache and cache.get("codes"):
        return cache
    codes = _from_config_file()
    return {"updated": None, "source": "config-file", "count": len(codes), "codes": codes}


# --------------------------------------------------------------- liquid (auto)

def _avg_turnover(window: int) -> dict:
    """Average daily traded value (Rp) per ticker over the trailing window."""
    import pandas as pd

    if not paths.OHLC_CSV.exists():
        return {}
    df = pd.read_csv(paths.OHLC_CSV, parse_dates=["Date"])
    df = df[~df["Ticker"].str.startswith("IDX:")]
    df["turnover"] = df["Close"] * df["Volume"]
    piv = df.pivot_table(index="Date", columns="Ticker", values="turnover").sort_index()
    piv = piv.iloc[-window:]
    return piv.mean().dropna().to_dict()


def build_liquid(top_n: int = LIQUID_TOP_DEFAULT, window: int = LIQUID_WINDOW_DEFAULT) -> dict:
    """Select the top-N most liquid IDX stocks by trailing turnover and cache them."""
    turn = _avg_turnover(window)
    if not turn:
        raise RuntimeError("data turnover kosong — jalankan `make data` dulu")
    ranked = sorted(turn, key=turn.get, reverse=True)[:top_n]
    codes = sorted(ranked)
    meta = _write_json(paths.LIQUID_UNIVERSE_JSON, {
        "updated": _now(), "source": "liquid_auto", "count": len(codes), "codes": codes,
        "criteria": {"top_n": top_n, "window_days": window, "metric": "avg daily turnover (Rp)"}})
    log.info("liquid universe built: %d stocks (top %d by %dd turnover)", len(codes), top_n, window)
    return meta


def _load_liquid(top_n: int, window: int, force: bool, max_age_days: int,
                 allow_fetch: bool) -> dict:
    cache = _read_json(paths.LIQUID_UNIVERSE_JSON)
    crit = (cache or {}).get("criteria", {})
    same = crit.get("top_n") == top_n and crit.get("window_days") == window
    if _is_fresh(cache, max_age_days) and not force and same:
        return cache
    if allow_fetch:
        try:
            return build_liquid(top_n, window)
        except Exception as exc:  # noqa: BLE001
            log.warning("liquid universe build failed (%s)", str(exc)[:120])
    if cache and cache.get("codes"):
        return cache
    codes = _from_config_file()
    return {"updated": None, "source": "liquid", "count": len(codes), "codes": codes}


# --------------------------------------------------------------- public API

def load(source: str = "liquid_auto", force: bool = False, max_age_days: int = MAX_AGE_DAYS,
         allow_fetch: bool = True, top_n: int = LIQUID_TOP_DEFAULT,
         window: int = LIQUID_WINDOW_DEFAULT) -> dict:
    """Return universe metadata ({updated, source, count, codes}) for a source."""
    if source == "all":
        return _load_all(force, max_age_days, allow_fetch)
    if source == "liquid_auto":
        return _load_liquid(top_n, window, force, max_age_days, allow_fetch)
    codes = _from_config_file()
    return {"updated": None, "source": "liquid", "count": len(codes), "codes": codes}


# Backwards-compatible alias.
refresh = refresh_all

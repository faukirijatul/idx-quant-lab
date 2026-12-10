#!/usr/bin/env python3
"""Download 10y daily adjusted prices for the full IDX universe + benchmarks.

The universe is auto-loaded from data/universe.json (refreshed from TradingView
when stale). Caches to data/prices.csv (adjusted close) and data/ohlc.csv.

    python scripts/fetch_data.py            # use cached/auto universe
    python scripts/fetch_data.py --refresh  # force-refresh the universe first
"""
import sys
import warnings
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
warnings.filterwarnings("ignore")

import pandas as pd  # noqa: E402
import yfinance as yf  # noqa: E402

from app.core import paths  # noqa: E402
from app.core.config import get_settings  # noqa: E402
from app.core.logging import setup_logging  # noqa: E402
from app.services import universe  # noqa: E402

START = "2015-01-01"
END = "2026-12-10"
BENCH = ["^JKSE", "^JKLQ45"]
CHUNK = 120


def _download(tickers: list) -> tuple[dict, dict]:
    close, ohlc = {}, {}
    for i in range(0, len(tickers), CHUNK):
        batch = tickers[i:i + CHUNK]
        print("  batch %d/%d (%d tickers)" % (i // CHUNK + 1, (len(tickers) + CHUNK - 1) // CHUNK, len(batch)))
        raw = yf.download(batch, start=START, end=END, progress=False,
                          auto_adjust=True, group_by="ticker", threads=True)
        for t in batch:
            try:
                sub = raw[t].dropna(how="all")
            except KeyError:
                continue
            if sub.empty:
                continue
            name = t.replace(".JK", "").replace("^", "IDX:")
            close[name] = sub["Close"]
            ohlc[name] = sub[["Open", "High", "Low", "Close", "Volume"]]
    return close, ohlc


def main() -> None:
    setup_logging()
    paths.ensure_dirs()
    settings = get_settings()
    source = "all" if "--all" in sys.argv else settings.universe_source
    force = "--refresh" in sys.argv
    # liquid_auto / all need the full IDX pool so liquidity can be ranked
    pool_source = "liquid" if source == "liquid" else "all"
    meta = universe.load(source=pool_source, force=force)
    codes = meta["codes"]
    print("Download pool: %d stocks (source=%s, updated=%s)"
          % (len(codes), meta["source"], meta["updated"]))
    tickers = [c + ".JK" for c in codes] + BENCH

    close, ohlc = _download(tickers)
    if not close:
        raise SystemExit("Tidak ada data yang berhasil diunduh.")

    close_df = pd.DataFrame(close).sort_index()
    close_df.index.name = "Date"
    close_df.to_csv(paths.PRICES_CSV)

    frames = []
    for name, df in ohlc.items():
        d = df.copy()
        d.columns = ["Open", "High", "Low", "Close", "Volume"]
        d["Ticker"] = name
        d["Date"] = d.index
        frames.append(d.reset_index(drop=True))
    pd.concat(frames, ignore_index=True).to_csv(paths.OHLC_CSV, index=False)

    stocks = [c for c in close_df.columns if not c.startswith("IDX:")]
    print("Saved prices.csv %s · %d stocks with data" % (close_df.shape, len(stocks)))
    print("Range:", close_df.index.min().date(), "->", close_df.index.max().date())

    if source == "liquid_auto":
        m = universe.build_liquid(settings.universe_liquid_top, settings.universe_liquid_window)
        print("Liquid universe: %d stocks (top %d by %dd turnover)"
              % (m["count"], settings.universe_liquid_top, settings.universe_liquid_window))


if __name__ == "__main__":
    main()

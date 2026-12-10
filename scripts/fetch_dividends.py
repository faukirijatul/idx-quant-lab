#!/usr/bin/env python3
"""Download dividend events (ex-date + Rp per share) for the IDX universe.

Uses a single batched download (actions=True) so all tickers are fetched in a few
requests instead of one request per ticker. The universe is auto-loaded from
data/universe.json (same source as prices).
"""
import sys
import warnings
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
warnings.filterwarnings("ignore")

import pandas as pd  # noqa: E402
import yfinance as yf  # noqa: E402

from app.core import paths  # noqa: E402
from app.core.logging import setup_logging  # noqa: E402
from app.services import universe  # noqa: E402

START = "2015-01-01"
END = "2026-12-10"
CHUNK = 120


def main() -> None:
    setup_logging()
    codes = universe.load()["codes"]
    tickers = [c + ".JK" for c in codes]
    rows = []
    print("Fetching dividends for %d IDX tickers (batched)..." % len(tickers))
    for i in range(0, len(tickers), CHUNK):
        batch = tickers[i:i + CHUNK]
        print("  batch %d/%d" % (i // CHUNK + 1, (len(tickers) + CHUNK - 1) // CHUNK))
        raw = yf.download(batch, start=START, end=END, actions=True, progress=False,
                          auto_adjust=False, group_by="ticker", threads=True)
        for t in batch:
            try:
                sub = raw[t]
            except KeyError:
                continue
            if "Dividends" not in sub.columns:
                continue
            div = sub["Dividends"].dropna()
            div = div[div > 0]
            for dt, amt in div.items():
                rows.append({"Date": pd.Timestamp(dt).tz_localize(None).normalize(),
                             "Ticker": t.replace(".JK", ""), "Dividend": round(float(amt), 4)})

    df = pd.DataFrame(rows).sort_values(["Ticker", "Date"])
    df.to_csv(paths.DIVIDENDS_CSV, index=False)
    print("Saved %s: %d events across %d tickers"
          % (paths.DIVIDENDS_CSV.name, len(df), df["Ticker"].nunique()))


if __name__ == "__main__":
    main()

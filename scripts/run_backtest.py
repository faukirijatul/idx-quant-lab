#!/usr/bin/env python3
"""Run the sharia backtest over the cached data and persist the result."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.logging import setup_logging  # noqa: E402
from app.services.backtest import run_backtest  # noqa: E402


def main() -> None:
    setup_logging()
    result = run_backtest(write=True)
    best = result["meta"]["best"]
    s = result["strategies"][best]
    print("\nBest: %s | CAGR %.2f%% | Sharpe %.2f | MaxDD %.2f%%"
          % (s["name"], s["cagr"], s["sharpe"], s["max_dd"]))
    print("Wrote %s" % "data/results.json")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Upload a local backtest result (data/results.json) to the shared store.

The full result becomes the `full_latest` snapshot in MongoDB (or the file
store when Mongo is unreachable), which is what the VPS dashboard serves in
its Backtest tab. Run it on the laptop after `make backtest`, or inside the
VPS container after copying results.json there (relay):

    python scripts/upload_backtest.py [path/to/results.json]
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import get_settings  # noqa: E402
from app.core.paths import BACKTEST_JSON  # noqa: E402
from app.db import BacktestRepository, build_store  # noqa: E402


def main() -> None:
    path = Path(sys.argv[1]) if len(sys.argv) > 1 else BACKTEST_JSON
    result = json.loads(path.read_text())
    if not result.get("detail"):
        raise SystemExit(f"ERROR: {path} tidak berisi detail backtest (format salah?)")

    settings = get_settings()
    store = build_store(settings)
    try:
        BacktestRepository(store).save_full(result)
    finally:
        store.close()

    size_kb = path.stat().st_size / 1024
    print(f"Uploaded {path.name} ({size_kb:.0f} KB) -> backend={type(store).__name__} "
          f"db={settings.mongodb_db} doc=backtests/full_latest")
    if type(store).__name__ != "MongoStore":
        print("WARNING: MongoDB TIDAK terjangkau dari mesin ini - snapshot hanya "
              "tersimpan di file store lokal. Jalankan dari jaringan/VPS yang "
              "bisa menjangkau Atlas agar benar-benar masuk MongoDB.")
    print("Sekarang tab Backtest di server membaca snapshot ini.")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Run a live scan from the CLI: persist the signal and (optionally) notify.

    python scripts/scan.py            # online scan + Telegram notify
    python scripts/scan.py --offline  # use cached data, no network
    python scripts/scan.py --no-notify
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import get_settings  # noqa: E402
from app.core.logging import setup_logging  # noqa: E402
from app.db import ConfigRepository, SignalRepository, build_store  # noqa: E402
from app.services import live  # noqa: E402
from app.services.notifier import TelegramNotifier  # noqa: E402


def main() -> None:
    setup_logging()
    settings = get_settings()
    store = build_store(settings)
    cfg_repo, sig_repo = ConfigRepository(store), SignalRepository(store)

    cfg = cfg_repo.seed_if_empty(live.default_config(settings))

    notifier = None
    if "--no-notify" not in sys.argv:
        notifier = TelegramNotifier.from_settings(settings)
        if notifier.enabled:
            try:
                notifier.send_start("Manual · CLI scripts/scan.py")
            except Exception as exc:  # noqa: BLE001
                print("Notifikasi mulai gagal:", exc)

    state = live.scan(cfg, offline="--offline" in sys.argv)
    state["source"] = "Manual · CLI scripts/scan.py"
    sig_repo.save(state, live.history_entry(state))

    if "--no-notify" not in sys.argv:
        if notifier.enabled:
            try:
                notifier.send_signal(state)
                print("Terkirim ke Telegram.")
            except Exception as exc:  # noqa: BLE001
                print("Telegram gagal:", exc)
        else:
            print("Telegram tidak dikonfigurasi (lewati).")

    b = state["benchmark"]
    vs = (" vs SMA%d %.0f" % (state["config"]["trend_filter"], b["sma200"])
          if state["config"].get("trend_filter") else " (tanpa filter tren)")
    print("As of %s | %s | %s %.0f%s -> %s"
          % (state["as_of"], state["mode"], b["name"], b["level"], vs, state["status"]))
    print("Target:", ", ".join("%s %d lot" % (t["ticker"], t["lots"]) for t in state["target"]) or "KAS")
    for r in state["ticket"]:
        print("  %-4s %-6s %5d lot @ Rp %s (%s)"
              % (r["action"], r["ticker"], r["lots"], "{:,.0f}".format(r["price"]), r["reason"]))
    store.close()


if __name__ == "__main__":
    main()

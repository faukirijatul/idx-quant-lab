"""Optional auto-scan: recompute the signal on weekdays and month-end days."""
from __future__ import annotations

import datetime as dt
from zoneinfo import ZoneInfo

from app.core.logging import get_logger
from app.services import live

log = get_logger("services.scheduler")
WIB = ZoneInfo("Asia/Jakarta")


def build_scheduler(settings, config_repo, signal_repo, notifier):
    """Start background cron jobs (WIB) that scan and notify.

    Runs Mon–Fri plus the last calendar day of every month when it falls on a
    weekend (so month-end rebalance always fires using the latest close even if
    the final day is a weekend or IDX holiday).
    """
    try:
        from apscheduler.schedulers.background import BackgroundScheduler
    except Exception as exc:  # noqa: BLE001
        log.warning("APScheduler unavailable: %s", exc)
        return None

    hhmm = f"{settings.auto_scan_hour:02d}:{settings.auto_scan_minute:02d} WIB"

    def job(label: str):
        try:
            source = f"Otomatis · {label} {hhmm}"
            if notifier.enabled:
                try:
                    notifier.send_start(source)
                except Exception as exc:  # noqa: BLE001 - never block the scan on notify
                    log.warning("start notification failed: %s", exc)
            cfg = config_repo.seed_if_empty(live.default_config(settings))
            state = live.scan(cfg, offline=False)
            state["source"] = source
            prev = signal_repo.latest()
            is_new = prev is None or prev.get("as_of") != state.get("as_of")
            signal_repo.save(state, live.history_entry(state))
            log.info("auto-scan as_of=%s status=%s rebal=%s new=%s",
                     state["as_of"], state["status"], state.get("rebalance_day"), is_new)
            if notifier.enabled:
                notifier.send_signal(state)
        except Exception as exc:  # noqa: BLE001
            log.warning("auto-scan failed: %s", exc)

    def weekday_job():
        job("jadwal harian")

    def month_end_weekend_job():
        # Weekdays at month-end are already covered by weekday_job.
        if dt.datetime.now(WIB).weekday() >= 5:
            job("rebalance akhir bulan")

    sched = BackgroundScheduler(timezone="Asia/Jakarta")
    sched.add_job(weekday_job, "cron", day_of_week="mon-fri",
                  hour=settings.auto_scan_hour, minute=settings.auto_scan_minute,
                  id="auto-scan", replace_existing=True)
    sched.add_job(month_end_weekend_job, "cron", day="last",
                  hour=settings.auto_scan_hour, minute=settings.auto_scan_minute,
                  id="auto-scan-month-end", replace_existing=True)
    sched.start()
    log.info("auto-scan scheduled %s (Mon-Fri + month-end)", hhmm)
    return sched

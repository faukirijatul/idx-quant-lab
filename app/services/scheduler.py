"""Optional monthly auto-scan: recompute the signal and broadcast on change."""
from __future__ import annotations

from app.core.logging import get_logger
from app.services import live

log = get_logger("services.scheduler")


def build_scheduler(settings, config_repo, signal_repo, notifier):
    """Start a background cron job (weekdays, WIB) that scans and notifies.

    Returns the started scheduler, or None if APScheduler is unavailable.
    """
    try:
        from apscheduler.schedulers.background import BackgroundScheduler
    except Exception as exc:  # noqa: BLE001
        log.warning("APScheduler unavailable: %s", exc)
        return None

    def job():
        try:
            if notifier.enabled:
                try:
                    notifier.send_start("Otomatis · jadwal harian 16:10 WIB")
                except Exception as exc:  # noqa: BLE001 - never block the scan on notify
                    log.warning("start notification failed: %s", exc)
            cfg = config_repo.seed_if_empty(live.default_config(settings))
            state = live.scan(cfg, offline=False)
            state["source"] = "Otomatis · jadwal harian 16:10 WIB"
            prev = signal_repo.latest()
            is_new = prev is None or prev.get("as_of") != state.get("as_of")
            signal_repo.save(state, live.history_entry(state))
            log.info("auto-scan as_of=%s status=%s new=%s",
                     state["as_of"], state["status"], is_new)
            if notifier.enabled:
                notifier.send_signal(state)
        except Exception as exc:  # noqa: BLE001
            log.warning("auto-scan failed: %s", exc)

    sched = BackgroundScheduler(timezone="Asia/Jakarta")
    sched.add_job(job, "cron", day_of_week="mon-fri",
                  hour=settings.auto_scan_hour, minute=settings.auto_scan_minute,
                  id="auto-scan", replace_existing=True)
    sched.start()
    log.info("auto-scan scheduled %02d:%02d WIB (Mon-Fri)",
             settings.auto_scan_hour, settings.auto_scan_minute)
    return sched

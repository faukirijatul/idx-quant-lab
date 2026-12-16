"""Live endpoints: state, scan, config and holdings."""
from __future__ import annotations

from fastapi import APIRouter, Depends

from app.api import deps
from app.core.config import Settings
from app.core.logging import get_logger
from app.db import ConfigRepository, SignalRepository
from app.models.schemas import ConfigUpdate, HoldingsUpdate, ScanRequest
from app.services import live
from app.services.notifier import TelegramNotifier

router = APIRouter(prefix="/api/live", tags=["live"])
log = get_logger("api.live")


def _config(repo: ConfigRepository, settings: Settings) -> dict:
    return repo.seed_if_empty(live.default_config(settings))


def _scan(cfg: dict) -> dict:
    """Offline scan when cached data exists; fall back to an online scan.

    The production image ships without the gitignored data cache (see
    .dockerignore), so a purely offline scan would 500 on a fresh VPS.
    """
    try:
        return live.scan(cfg, offline=True)
    except Exception as exc:  # noqa: BLE001 - missing/stale cache is recoverable online
        log.warning("offline scan failed (%s); retrying online", exc)
        return live.scan(cfg, offline=False)


@router.get("/state")
def get_state(config_repo: ConfigRepository = Depends(deps.get_config_repo),
              signal_repo: SignalRepository = Depends(deps.get_signal_repo),
              settings: Settings = Depends(deps.get_settings)) -> dict:
    state = signal_repo.latest()
    if state and "instructions" in state:
        return state
    cfg = _config(config_repo, settings)
    state = _scan(cfg)
    signal_repo.save(state, live.history_entry(state))
    return state


@router.get("/history")
def get_history(signal_repo: SignalRepository = Depends(deps.get_signal_repo)) -> list:
    return signal_repo.history()


@router.get("/config")
def get_config(config_repo: ConfigRepository = Depends(deps.get_config_repo),
               settings: Settings = Depends(deps.get_settings)) -> dict:
    return _config(config_repo, settings)


@router.post("/config")
def update_config(body: ConfigUpdate,
                  config_repo: ConfigRepository = Depends(deps.get_config_repo),
                  signal_repo: SignalRepository = Depends(deps.get_signal_repo),
                  settings: Settings = Depends(deps.get_settings)) -> dict:
    cfg = _config(config_repo, settings)
    cfg.update(body.model_dump(exclude_none=True))
    config_repo.save(cfg)
    state = _scan(cfg)
    signal_repo.save(state, live.history_entry(state))
    return state


@router.post("/holdings")
def update_holdings(body: HoldingsUpdate,
                    config_repo: ConfigRepository = Depends(deps.get_config_repo),
                    signal_repo: SignalRepository = Depends(deps.get_signal_repo),
                    settings: Settings = Depends(deps.get_settings)) -> dict:
    cfg = _config(config_repo, settings)
    cfg["holdings"] = {k: v.model_dump() for k, v in body.holdings.items()}
    config_repo.save(cfg)
    state = _scan(cfg)
    signal_repo.save(state, live.history_entry(state))
    return state


@router.post("/scan")
def run_scan(body: ScanRequest,
             config_repo: ConfigRepository = Depends(deps.get_config_repo),
             signal_repo: SignalRepository = Depends(deps.get_signal_repo),
             notifier: TelegramNotifier = Depends(deps.get_notifier),
             settings: Settings = Depends(deps.get_settings)) -> dict:
    cfg = _config(config_repo, settings)
    if body.notify and notifier.enabled:
        try:
            notifier.send_start("Manual · tombol Scan dashboard")
        except Exception as exc:  # noqa: BLE001 - never block the scan on notify
            log.warning("start notification failed: %s", exc)
    state = live.scan(cfg, offline=body.offline)
    state["source"] = "Manual · tombol Scan dashboard"
    signal_repo.save(state, live.history_entry(state))

    notified = False
    if body.notify and notifier.enabled:
        try:
            notifier.send_signal(state)
            notified = True
        except Exception as exc:  # noqa: BLE001 - never fail a scan on notify
            log.warning("telegram notify failed: %s", exc)
    state["notified"] = notified
    return state
